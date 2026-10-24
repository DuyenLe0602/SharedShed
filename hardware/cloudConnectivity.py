"""Firebase evidence synchronization for the SharedShed smart locker.

This module uploads evidence only. It does not authenticate passcodes or
authorize unlocking. Keep service-account credentials off source control.
"""
from __future__ import annotations

import logging
import os
import re
import threading
from concurrent.futures import Future, ThreadPoolExecutor
from pathlib import Path
from typing import Any

from evidenceHandler import EvidenceHandler

LOGGER = logging.getLogger(__name__)
_EVIDENCE_ID = re.compile(r"^[0-9a-f]{32}$")


class CloudConnectivity:
    """Synchronize local evidence to Firebase Storage and Firestore."""

    def __init__(self, evidence_handler: EvidenceHandler | None = None) -> None:
        self.evidence_handler = evidence_handler or EvidenceHandler()
        self._app = None
        self._db = None
        self._bucket = None
        self._lock = threading.RLock()
        self._executor: ThreadPoolExecutor | None = None
        self._sync_future: Future | None = None

    def connect(self) -> None:
        """Connect using a service account specified by environment variables."""
        with self._lock:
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
            db = firestore.client(app=app)
            bucket = storage.bucket(app=app)
            self._app, self._db, self._bucket = app, db, bucket

    @staticmethod
    def _validate_package(package: dict[str, Any]) -> str:
        if not isinstance(package, dict):
            raise TypeError("Evidence package must be a dictionary")
        evidence_id = package.get("evidence_id")
        if not isinstance(evidence_id, str) or not _EVIDENCE_ID.fullmatch(evidence_id):
            raise ValueError("Invalid evidence_id")
        event_type = package.get("event_type")
        if not isinstance(event_type, str) or not event_type.strip():
            raise ValueError("event_type is required")
        locker_id = package.get("locker_id")
        if locker_id is not None and (type(locker_id) is not int or locker_id not in (1, 2, 3, 4)):
            raise ValueError("Invalid locker_id")
        if not isinstance(package.get("details", {}), dict):
            raise ValueError("details must be a dictionary")
        if not isinstance(package.get("created_at"), str) or not package["created_at"]:
            raise ValueError("created_at is required")
        return evidence_id

    def upload_evidence(self, package: dict[str, Any]) -> str:
        """Upload image (if present) and metadata; return Firestore document path.

        This method is synchronous: call from a worker, not the GPIO loop.
        """
        if self._db is None or self._bucket is None:
            raise RuntimeError("Call connect() first")
        evidence_id = self._validate_package(package)
        storage_path = None
        image_path = package.get("image_path")