"""SharedShed smart locker: local evidence preparation and upload tracking.

This module does not access Firebase. The Cloud Connectivity Subsystem uploads
pending packages, then calls mark_uploaded() only after confirmed success.

Image files remain in CAMERA_STORAGE_PATH and must not be deleted until upload
is confirmed. The camera's retention cleanup must respect that requirement.
"""

from __future__ import annotations

import json
import os
import tempfile
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from LockerConfig import CAMERA_STORAGE_PATH


class EvidenceHandler:
    """Persist local evidence manifests for eventual cloud synchronization."""

    def __init__(self, storage_path: str = "evidenceQueue") -> None:
        self.storage_dir = Path(storage_path).resolve()
        self.storage_dir.mkdir(parents=True, exist_ok=True)
        self.camera_dir = Path(CAMERA_STORAGE_PATH).resolve()

    @staticmethod
    def _utc_now() -> str:
        return datetime.now(timezone.utc).isoformat(timespec="seconds")

    @staticmethod
    def _write_json_atomic(destination: Path, data: Dict[str, Any]) -> None:
        fd, temporary = tempfile.mkstemp(prefix=".evidence-", suffix=".tmp", dir=destination.parent)
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as output:
                json.dump(data, output, indent=2, ensure_ascii=False)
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
        """Create a persistent pending evidence package; return its manifest.

        Pass the event ID returned by the event logger to associate the records.
        Never include passcodes, passwords, or other secrets in details.
        """
        if not isinstance(event_type, str) or not event_type.strip():
            raise ValueError("event_type must be a nonempty string")
        if locker_id is not None and (type(locker_id) is not int or locker_id not in range(1, 5)):
            raise ValueError("locker_id must be between 1 and 4")
        if details is not None and not isinstance(details, dict):
            raise TypeError("details must be a dictionary")

        verified_image = None
        if image_path is not None:
            candidate = Path(image_path).resolve()
            if not candidate.is_file():
                raise FileNotFoundError(f"Evidence image does not exist: {candidate}")
            # Restrict image references to the camera's configured storage directory.
            if not candidate.is_relative_to(self.camera_dir):
                raise ValueError("Image must be inside CAMERA_STORAGE_PATH")
            verified_image = str(candidate)

        evidence_id = uuid.uuid4().hex
        package = {
            "evidence_id": evidence_id,
            "event_id": event_id,
            "event_type": event_type,
            "locker_id": locker_id,
            "reservation_id": reservation_id,
            "image_path": verified_image,
            "details": details or {},
            "created_at": self._utc_now(),
            "upload_status": "pending",
            "uploaded_at": None,
            "cloud_reference": None,
        }
        self._write_json_atomic(self.storage_dir / f"{evidence_id}.json", package)
        return package

    def get_pending_evidence(self) -> List[Dict[str, Any]]:
        """Read pending packages; skip malformed files without deleting them."""
        pending = []
        for path in sorted(self.storage_dir.glob("*.json")):
            try:
                with path.open("r", encoding="utf-8") as file:
                    package = json.load(file)
                if package.get("upload_status") == "pending":
                    pending.append(package)
            except (OSError, ValueError, AttributeError):
                continue
        return pending

    def mark_uploaded(self, evidence_id: str, cloud_reference: str) -> Dict[str, Any]:
        """Call only after the cloud service confirms successful upload."""
        if not isinstance(evidence_id, str) or not evidence_id or any(c not in "0123456789abcdef" for c in evidence_id) or len(evidence_id) != 32:
            raise ValueError("Invalid evidence_id")
        if not isinstance(cloud_reference, str) or not cloud_reference.strip():
            raise ValueError("cloud_reference is required")
        path = self.storage_dir / f"{evidence_id}.json"
        with path.open("r", encoding="utf-8") as file:
            package = json.load(file)
        if package.get("evidence_id") != evidence_id:
            raise ValueError("Evidence ID mismatch")
        package["upload_status"] = "uploaded"
        package["uploaded_at"] = self._utc_now()
        package["cloud_reference"] = cloud_reference
        self._write_json_atomic(path, package)
        return package

    def get_protected_image_paths(self) -> set[str]:
        """Images referenced by pending uploads must be exempt from cleanup."""
        return {
            package["image_path"]
            for package in self.get_pending_evidence()
            if package.get("image_path")
        }
