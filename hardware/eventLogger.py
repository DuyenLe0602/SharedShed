"""Local JSON Lines event logging for the SharedShed smart locker.

Does not store passcodes, authenticate users, control hardware, or upload data.
The Evidence/Data Handler can read the records and upload them to the cloud.
"""

from __future__ import annotations

import json
import logging
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

LOGGER = logging.getLogger(__name__)
DEFAULT_LOG_PATH = Path(__file__).resolve().parent / "eventLogs" / "locker_events.jsonl"


class EventLogger:
    """Append one JSON record per locker event, safely within one process."""

    def __init__(self, log_path: Optional[str] = None):
        self.log_path = Path(log_path) if log_path else DEFAULT_LOG_PATH
        self._lock = threading.Lock()
        self.log_path.parent.mkdir(parents=True, exist_ok=True)

    def log_event(
        self,
        event_type: str,
        locker_id: Optional[int] = None,
        image_path: Optional[str] = None,
        reservation_id: Optional[str] = None,
        details: Optional[dict] = None,
    ) -> dict:
        """Save an event and return its record.

        Event types should describe an action without including entered codes.
        Caller must not include passcodes, secrets, or personal data in details.
        """
        if not isinstance(event_type, str) or not event_type.strip():
            raise ValueError("event_type must be a non-empty string")
        if locker_id is not None and (type(locker_id) is not int or locker_id not in range(1, 5)):
            raise ValueError("locker_id must be 1, 2, 3, 4, or None")
        if details is not None and not isinstance(details, dict):
            raise TypeError("details must be a dictionary or None")

        record = {
            "event_id": str(uuid.uuid4()),
            "timestamp_utc": datetime.now(timezone.utc).isoformat(),
            "event_type": event_type.strip(),
            "locker_id": locker_id,
            "reservation_id": reservation_id,
            "image_path": str(image_path) if image_path is not None else None,
            "details": details or {},
        }
        line = json.dumps(record, ensure_ascii=False, allow_nan=False) + "\n"
        with self._lock:
            with self.log_path.open("a", encoding="utf-8") as output:
                output.write(line)
                output.flush()
        return record

    def read_events(self) -> list[dict]:
        """Read local event records. Intended for diagnostics and later integration."""
        if not self.log_path.exists():
            return []
        with self._lock:
            with self.log_path.open("r", encoding="utf-8") as source:
                return [json.loads(line) for line in source if line.strip()]
