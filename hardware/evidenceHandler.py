"""Persistent local evidence queue for the SharedShed smart locker.

Firebase uploads belong to CloudConnectivity. Never put passcodes or secrets
in event metadata. Keep pending images until cloud upload is acknowledged.
"""
from __future__ import annotations

import json
import os
import re
import tempfile
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from LockerConfig import CAMERA_STORAGE_PATH

_ID = re.compile(r"^[0-9a-f]{32}$")
_BASE = Path(__file__).resolve().parent


class EvidenceHandler:
    """Create durable evidence manifests and track upload acknowledgments."""

    def __init__(self, storage_path: str = "evidenceQueue") -> None:
        directory = Path(storage_path).expanduser()
        self.storage_dir = (directory if directory.is_absolute() else _BASE / directory).resolve()
        camera = Path(CAMERA_STORAGE_PATH).expanduser()
        self.camera_dir = (camera if camera.is_absolute() else _BASE / camera).resolve()
        self._lock = threading.RLock()
        self.storage_dir.mkdir(parents=True, exist_ok=True)

    @staticmethod
    def _utc_now() -> str:
        return datetime.now(timezone.utc).isoformat(timespec="seconds")

    @staticmethod
    def _write_json_atomic(destination: Path, data: Dict[str, Any]) -> None:
        fd, temporary = tempfile.mkstemp(prefix=".evidence-", suffix=".tmp", dir=destination.parent)
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as output:
                json.dump(data, output, indent=2, ensure_ascii=False, allow_nan=False)
                output.flush()
                os.fsync(output.fileno())
            os.replace(temporary, destination)
        finally:
            if os.path.exists(temporary):
                os.unlink(temporary)

    def prepare_evidence(
        self,
        event_type: str,
        locker_id: Optional[int] = None,
        reservation_id: Optional[str] = None,
        image_path: Optional[str] = None,
        event_id: Optional[str] = None,
        details: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """Save a pending package and return it. Call after image capture completes."""
        if not isinstance(event_type, str) or not event_type.strip():
            raise ValueError("event_type must be a nonempty string")
        if locker_id is not None and (type(locker_id) is not int or locker_id not in (1, 2, 3, 4)):
            raise ValueError("locker_id must be 1, 2, 3, 4, or None")
        if details is not None and not isinstance(details, dict):
            raise TypeError("details must be a dictionary or None")
        if event_id is not None:
            event_id = str(uuid.UUID(event_id))
        if reservation_id is not None and not isinstance(reservation_id, str):
            raise TypeError("reservation_id must be a string or None")

        verified_image = None
        if image_path is not None:
            candidate = Path(image_path).expanduser().resolve()
            if not candidate.is_relative_to(self.camera_dir):
                raise ValueError("Image must be inside CAMERA_STORAGE_PATH")
            if not candidate.is_file():
                raise FileNotFoundError(f"Evidence image does not exist: {candidate}")
            if candidate.suffix.lower() not in (".jpg", ".jpeg"):
                raise ValueError("Evidence image must be JPEG")
            verified_image = str(candidate)

        evidence_id = uuid.uuid4().hex
        package = {
            "evidence_id": evidence_id,
            "event_id": event_id,
            "event_type": event_type.strip(),
            "locker_id": locker_id,
            "reservation_id": reservation_id,
            "image_path": verified_image,
            "details": details or {},
            "created_at": self._utc_now(),
            "upload_status": "pending",
            "uploaded_at": None,
            "cloud_reference": None,