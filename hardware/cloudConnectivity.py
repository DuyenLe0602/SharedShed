"""SharedShed cloud connectivity: upload queued locker evidence to Firebase.

Requires firebase-admin and a restricted Firebase service account on the Pi.
This module does NOT verify passcodes, authorize unlocks, or control GPIO.
Do not commit credentials to Git. Only deploy on a trusted Pi.
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any

from evidenceHandler import EvidenceHandler


class CloudConnectivity:
    """Synchronize local evidence to Firebase Storage and Firestore."""

    def __init__(self, evidence_handler: EvidenceHandler | None = None) -> None:
        self.evidence_handler = evidence_handler or EvidenceHandler()
        self._app = None
        self._db = None
        self._bucket = None

    def connect(self) -> None:
        """Initialize Firebase; credentials are loaded from environment variables."""
        try:
            import firebase_admin
            from firebase_admin import credentials, firestore, storage
        except ImportError as exc:
            raise RuntimeError("Install firebase-admin in your Raspberry Pi Python environment") from exc

        credential_path = os.environ.get("SHAREDSHED_FIREBASE_CREDENTIALS")
        bucket_name = os.environ.get("SHAREDSHED_FIREBASE_STORAGE_BUCKET")
        if not credential_path or not bucket_name:
            raise RuntimeError(
                "Set SHAREDSHED_FIREBASE_CREDENTIALS and "
                "SHAREDSHED_FIREBASE_STORAGE_BUCKET before connecting"
            )
        path = Path(credential_path).expanduser().resolve()
        if not path.is_file():
            raise FileNotFoundError(f"Firebase credential file not found: {path}")
        # Named app avoids interfering with other Firebase components in the process.
        try:
            self._app = firebase_admin.get_app("sharedshed-locker")
        except ValueError:
            self._app = firebase_admin.initialize_app(
                credentials.Certificate(str(path)),
                {"storageBucket": bucket_name},
                name="sharedshed-locker",
            )
        self._db = firestore.client(app=self._app)
        self._bucket = storage.bucket(app=self._app)

    def upload_evidence(self, package: dict[str, Any]) -> str:
        """Upload one package and return its Firestore document path.

        Uses stable evidence IDs so retries overwrite the same cloud objects.
        Marks nothing locally; caller acknowledges only after this returns.
        """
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

        # The actual collection name and security model must be approved by the team.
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
        """Try each pending item once; keep failed items for a later retry."""
        if self._db is None:
            raise RuntimeError("Call connect() first")
        results: dict[str, Any] = {"uploaded": 0, "failed": 0, "errors": []}
        for package in self.evidence_handler.get_pending_evidence():
            evidence_id = package.get("evidence_id", "unknown")
            try:
                cloud_reference = self.upload_evidence(package)
                self.evidence_handler.mark_uploaded(evidence_id, cloud_reference)
                results["uploaded"] += 1
            except Exception as exc:
                results["failed"] += 1
                results["errors"].append({"evidence_id": evidence_id, "error": str(exc)})
        return results
