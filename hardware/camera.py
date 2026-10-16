"""Local camera evidence capture for the SharedShed smart locker.

Camera captures can run in a worker thread so the main loop remains responsive.
Firebase uploads and upload acknowledgements belong to evidenceHandler.py.
"""
from __future__ import annotations

import logging
import re
import threading
from concurrent.futures import Future, ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
from uuid import uuid4

from LockerConfig import CAMERA_ENABLED, CAMERA_STORAGE_PATH, CAMERA_RETENTION_DAYS

LOGGER = logging.getLogger(__name__)
_SAFE_LABEL = re.compile(r"[^A-Za-z0-9_-]+")


class CameraController:
    """Own the Pi camera and create timestamped local JPEG evidence."""

    def __init__(self):
        self.enabled = bool(CAMERA_ENABLED)
        base = Path(CAMERA_STORAGE_PATH).expanduser()
        self.storage_path = base if base.is_absolute() else Path(__file__).resolve().parent / base
        self.retention_days = int(CAMERA_RETENTION_DAYS)
        if self.retention_days < 0:
            raise ValueError("CAMERA_RETENTION_DAYS must not be negative")
        self._camera = None
        self._lock = threading.RLock()
        self._executor = None

    @staticmethod
    def _label(value, fallback):
        if value is None:
            return fallback
        label = _SAFE_LABEL.sub("_", str(value)).strip("_")[:48]
        return label or fallback

    def start(self):
        """Start CSI camera. Return False when camera is disabled."""
        with self._lock:
            if not self.enabled:
                LOGGER.info("Camera disabled in LockerConfig")
                return False
            if self._camera is not None:
                return True
            try:
                from picamera2 import Picamera2
            except ImportError as exc:
                raise RuntimeError(
                    "Picamera2 unavailable; install python3-picamera2 on Raspberry Pi OS"
                ) from exc

            camera = Picamera2()
            try:
                self.storage_path.mkdir(parents=True, exist_ok=True)
                config = camera.create_still_configuration(main={"size": (1920, 1080)})
                camera.configure(config)
                camera.start()
            except Exception:
                camera.close()
                raise
            self._camera = camera
            LOGGER.info("Camera started")
            return True

    def capture_image(self, event_type="keypad_activity", locker_id=None, event_id=None):
        """Capture JPEG synchronously and return absolute file path, or None if disabled.

        Never use a passcode or personal information as a label or event ID.
        For nonblocking operation, use capture_image_async() instead.
        """
        with self._lock:
            if not self.enabled:
                return None
            if self._camera is None:
                raise RuntimeError("Camera not started; call start() first")
            timestamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S_%fZ")
            event = self._label(event_type, "event")
            locker = self._label(locker_id, "unknown")
            identifier = self._label(event_id, uuid4().hex[:12])
            filename = f"{timestamp}_locker-{locker}_{event}_{identifier}_{uuid4().hex[:8]}.jpg"
            destination = self.storage_path / filename
            try:
                self.storage_path.mkdir(parents=True, exist_ok=True)
                self._camera.capture_file(str(destination))
            except Exception:
                destination.unlink(missing_ok=True)
                LOGGER.exception("Camera capture failed")
                raise
            LOGGER.info("Evidence image saved: %s", destination)
            return str(destination.resolve())   