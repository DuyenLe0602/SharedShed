"""Append-only local event journal for the SharedShed smart locker.

Never put passcodes, secrets, or personal data into event details.
An event is created once; later image attachments and upload acknowledgments
are journaled as updates with the same event_id.
"""
from __future__ import annotations

import json
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

DEFAULT_LOG_PATH = Path(__file__).resolve().parent / "eventLogs" / "locker_events.jsonl"


class EventLogger:
    def __init__(self, log_path: Optional[str] = None):
        self.log_path = Path(log_path) if log_path else DEFAULT_LOG_PATH
        self._lock = threading.RLock()
        self.log_path.parent.mkdir(parents=True, exist_ok=True)

    def _append(self, record: dict) -> None:
        line = json.dumps(record, ensure_ascii=False, allow_nan=False) + "\n"
        with self._lock:
            with self.log_path.open("a", encoding="utf-8") as output:
                output.write(line)
                output.flush()

    def log_event(
        self,
        event_type: str,
        locker_id: Optional[int] = None,
        image_path: Optional[str] = None,
        reservation_id: Optional[str] = None,
        details: Optional[dict] = None,
        event_id: Optional[str] = None,
    ) -> dict:
        """Create a new event and return its record."""
        if not isinstance(event_type, str) or not event_type.strip():
            raise ValueError("event_type must be a non-empty string")
        if locker_id is not None and (type(locker_id) is not int or locker_id not in range(1, 5)):
            raise ValueError("locker_id must be 1, 2, 3, 4, or None")
        if details is not None and not isinstance(details, dict):
            raise TypeError("details must be a dictionary or None")
        if event_id is not None:
            event_id = str(uuid.UUID(event_id))
        else:
            event_id = str(uuid.uuid4())
        record = {
            "record_type": "event",
            "event_id": event_id,
            "timestamp_utc": datetime.now(timezone.utc).isoformat(),
            "event_type": event_type.strip(),
            "locker_id": locker_id,
            "reservation_id": reservation_id,
            "image_path": str(image_path) if image_path is not None else None,
            "details": details or {},
        }
        self._append(record)
        return record

    def attach_image(self, event_id: str, image_path: str) -> dict:
        """Journal an image association after an asynchronous camera capture."""
        if not image_path:
            raise ValueError("image_path must not be empty")
        record = {
            "record_type": "image_attached",
            "event_id": str(uuid.UUID(event_id)),
            "timestamp_utc": datetime.now(timezone.utc).isoformat(),
            "image_path": str(image_path),
        }
        self._append(record)
        return record

    def mark_uploaded(self, event_id: str, remote_reference: Optional[str] = None) -> dict:
        """Record successful cloud upload; call only after remote confirmation."""
        record = {
            "record_type": "uploaded",
            "event_id": str(uuid.UUID(event_id)),
            "timestamp_utc": datetime.now(timezone.utc).isoformat(),
            "remote_reference": remote_reference,
        }
        self._append(record)
        return record

    def read_events(self) -> list[dict]:
        """Return current event state by replaying the append-only journal."""
        if not self.log_path.exists():
            return []
        with self._lock:
            with self.log_path.open("r", encoding="utf-8") as source:
                lines = [json.loads(line) for line in source if line.strip()]
        events = {}
        for record in lines:
            event_id = record.get("event_id")
            kind = record.get("record_type", "event")
            if kind == "event":
                events[event_id] = {**record, "uploaded": False}
            elif kind == "image_attached" and event_id in events:
                events[event_id]["image_path"] = record["image_path"]
            elif kind == "uploaded" and event_id in events:
                events[event_id]["uploaded"] = True
                events[event_id]["remote_reference"] = record.get("remote_reference")
        return list(events.values())

    def pending_events(self) -> list[dict]:
        """Events not yet acknowledged as uploaded."""
        return [event for event in self.read_events() if not event["uploaded"]]
