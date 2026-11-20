"""SharedShed Firebase evidence synchronization and lender drop-off authorization.

Requires firebase-admin and service-account credentials stored only on the Pi.
A verified lender code remains active until the lender confirms drop-off in-app.
The method authorizes access; it does NOT control GPIO or prove physical opening.
"""

from __future__ import annotations

import os
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from evidenceHandler import EvidenceHandler


class CloudConnectivity:
    """Upload evidence, and authorize lender drop-off against Firestore."""

    def __init__(self, evidence_handler: EvidenceHandler | None = None) -> None:
        self.evidence_handler = evidence_handler or EvidenceHandler()
        self._app = None
        self._db = None
        self._bucket = None
        self._connection_lock = threading.RLock()

    def connect(self) -> None:
        """Initialize Firebase from Pi-only environment variables, once."""
        with self._connection_lock:
            if self._db is not None and self._bucket is not None:
                return

            try:
                import firebase_admin
                from firebase_admin import credentials, firestore, storage
            except ImportError as exc:
                raise RuntimeError("Install firebase-admin on the Raspberry Pi") from exc

            credential_path = os.environ.get("SHAREDSHED_FIREBASE_CREDENTIALS")
            bucket_name = os.environ.get("SHAREDSHED_FIREBASE_STORAGE_BUCKET")
            if not credential_path or not bucket_name:
                raise RuntimeError(
                    "Set SHAREDSHED_FIREBASE_CREDENTIALS and "
                    "SHAREDSHED_FIREBASE_STORAGE_BUCKET"
                )

            path = Path(credential_path).expanduser().resolve()
            if not path.is_file():
                raise FileNotFoundError(f"Firebase credential file not found: {path}")

            try:
                app = firebase_admin.get_app("sharedshed-locker")
            except ValueError:
                app = firebase_admin.initialize_app(
                    credentials.Certificate(str(path)),
                    {"storageBucket": bucket_name},
                    name="sharedshed-locker",
                )

            self._app = app
            self._db = firestore.client(app=app)
            self._bucket = storage.bucket(app=app)

    def upload_evidence(self, package: dict[str, Any]) -> str:
        """Upload an evidence package; return its Firestore document path."""
        if self._db is None or self._bucket is None:
            raise RuntimeError("Call connect() first")

        evidence_id = package.get("evidence_id")
        if not isinstance(evidence_id, str) or len(evidence_id) != 32 or any(
            char not in "0123456789abcdef" for char in evidence_id
        ):
            raise ValueError("Invalid evidence_id")

        image_path = package.get("image_path")
        storage_path = None
        if image_path:
            image = Path(image_path).resolve()
            camera_root = self.evidence_handler.camera_dir
            if not image.is_relative_to(camera_root) or not image.is_file():
                raise ValueError("Evidence image missing or outside camera directory")
            storage_path = f"lockerEvidence/{evidence_id}/{image.name}"
            blob = self._bucket.blob(storage_path)
            blob.upload_from_filename(str(image), content_type="image/jpeg")

        document = self._db.collection("lockerEvidence").document(evidence_id)
        document.set({
            "evidenceId": evidence_id,
            "eventId": package.get("event_id"),
            "eventType": package.get("event_type"),
            "lockerId": package.get("locker_id"),
            "reservationId": package.get("reservation_id"),
            "createdAtUtc": package.get("created_at"),
            "details": package.get("details") or {},
            "storagePath": storage_path,
            "uploadStatus": "uploaded",
        })
        return document.path

    def sync_pending_evidence(self) -> dict[str, Any]:
        """Attempt each queued upload once; leave failures queued for retry."""
        if self._db is None:
            raise RuntimeError("Call connect() first")
        results: dict[str, Any] = {"uploaded": 0, "failed": 0, "errors": []}
        for package in self.evidence_handler.get_pending_evidence():
            evidence_id = package.get("evidence_id", "unknown")
            try:
                remote_ref = self.upload_evidence(package)
                self.evidence_handler.mark_uploaded(evidence_id, remote_ref)
                results["uploaded"] += 1
            except Exception as exc:
                results["failed"] += 1
                results["errors"].append({"evidence_id": evidence_id, "error": str(exc)})
        return results

    def verify_passcode(self, code: str) -> int:
        """Authorize access for all four normal Smart Locker stages."""
        if not isinstance(code, str) or len(code) != 6 or not code.isascii() or not code.isdigit():
            raise ValueError("Access denied")

        self.connect()
        if self._db is None:
            raise RuntimeError("Firestore is unavailable")

        from firebase_admin import firestore

        db = self._db
        passcode_ref = db.collection("passcodes").document(code)
        transaction = db.transaction()

        stage_rules = {
            "lender_dropoff": ("approved", "reserved", "ownerUid"),
            "borrower_pickup": ("ready_for_pickup", "occupied", "borrowerUid"),
            "borrower_return": ("ready_to_return", "reserved", "borrowerUid"),
            "lender_retrieval": ("ready_for_retrieval", "occupied", "ownerUid"),
        }

        locker_numbers = {
            "locker_1": 1,
            "locker_2": 2,
            "locker_3": 3,
            "locker_4": 4,
        }

        @firestore.transactional
        def authorize(txn):
            passcode_snapshot = passcode_ref.get(transaction=txn)
            if not passcode_snapshot.exists:
                raise ValueError("Access denied")

            passcode = passcode_snapshot.to_dict() or {}
            purpose = passcode.get("purpose")

            if (
                passcode.get("code") != code
                or passcode.get("passcodeId") != code
                or passcode.get("status") != "active"
                or purpose not in stage_rules
                or passcode.get("usedAt") is not None
            ):
                raise ValueError("Access denied")

            reservation_id = passcode.get("reservationId")
            locker_id = passcode.get("lockerId")
            user_uid = passcode.get("userUid")

            if (
                not isinstance(reservation_id, str)
                or not reservation_id
                or locker_id not in locker_numbers
                or not isinstance(user_uid, str)
                or not user_uid
            ):
                raise ValueError("Access denied")

            reservation_ref = db.collection("reservations").document(reservation_id)
            locker_ref = db.collection("lockers").document(locker_id)

            reservation_snapshot = reservation_ref.get(transaction=txn)
            locker_snapshot = locker_ref.get(transaction=txn)

            if not reservation_snapshot.exists or not locker_snapshot.exists:
                raise ValueError("Access denied")

            reservation = reservation_snapshot.to_dict() or {}
            locker = locker_snapshot.to_dict() or {}

            expected_reservation, expected_locker, user_field = stage_rules[purpose]

            if (
                reservation.get("status") != expected_reservation
                or reservation.get("pickupMethod") != "smart_locker"
                or reservation.get("lockerId") != locker_id
                or reservation.get(user_field) != user_uid
                or locker.get("currentReservationId") != reservation_id
                or locker.get("currentUserUid") != user_uid
                or locker.get("status") != expected_locker
            ):
                raise ValueError("Access denied")

            valid_from = passcode.get("validFrom")
            expires_at = passcode.get("expiresAt")
            now = datetime.now(timezone.utc)

            if (
                not isinstance(valid_from, datetime)
                or not isinstance(expires_at, datetime)
                or valid_from.tzinfo is None
                or expires_at.tzinfo is None
                or not valid_from <= now < expires_at
            ):
                raise ValueError("Access denied")

            last_unlock = passcode.get("lastUnlockAt")
            if last_unlock is not None:
                if not isinstance(last_unlock, datetime) or last_unlock.tzinfo is None:
                    raise ValueError("Access denied")
                if (now - last_unlock).total_seconds() < 10:
                    raise ValueError("Please wait before trying again")

            attempts = passcode.get("unlockAttempts", 0)
            if type(attempts) is not int or not 0 <= attempts < 10:
                raise ValueError("Access denied")

            txn.update(passcode_ref, {
                "lastUnlockAt": now,
                "unlockAttempts": attempts + 1,
            })

            return locker_numbers[locker_id], purpose

        return authorize(transaction)
