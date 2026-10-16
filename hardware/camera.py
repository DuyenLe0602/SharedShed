
"""Camera controller for the SharedShed smart locker.

Captures local image evidence. Uploading evidence to Firebase is the
responsibility of the Cloud Connectivity Subsystem, not this module.

Images waiting for upload must be protected from retention cleanup.
"""

from __future__ import annotations

import logging
import re
import threading
from datetime import datetime, timedelta, timezone
from pathlib import Path
from uuid import uuid4

from LockerConfig import (
    CAMERA_ENABLED,
    CAMERA_STORAGE_PATH,
    CAMERA_RETENTION_DAYS,
)

LOGGER = logging.getLogger(__name__)

_SAFE_LABEL = re.compile(r"[^A-Za-z0-9_-]+")


class CameraController:
    """Owns the Pi camera and stores timestamped JPEG evidence."""

    def __init__(self):
        self.enabled = bool(CAMERA_ENABLED)

        self.storage_path = (
            Path(CAMERA_STORAGE_PATH).expanduser().resolve()
        )

        self.retention_days = int(CAMERA_RETENTION_DAYS)

        if self.retention_days < 0:
            raise ValueError(
                "CAMERA_RETENTION_DAYS must not be negative"
            )

        self._camera = None
        self._lock = threading.RLock()

    @staticmethod
    def _label(value, fallback):
        """Generate a filename-safe label."""
        if value is None:
            return fallback

        label = _SAFE_LABEL.sub(
            "_", str(value)
        ).strip("_")[:48]

        return label or fallback

    def start(self):
        """Initialize and start the CSI camera.

        Returns False if the camera is disabled.
        Safe to call repeatedly.
        """
        with self._lock:
            if not self.enabled:
                LOGGER.info(
                    "Camera disabled in LockerConfig"
                )
                return False

            if self._camera is not None:
                return True

            try:
                from picamera2 import Picamera2
            except ImportError as exc:
                raise RuntimeError(
                    "Picamera2 is unavailable; install "
                    "python3-picamera2 on Raspberry Pi OS"
                ) from exc

            camera = Picamera2()

            try:
                config = camera.create_still_configuration(
                    main={"size": (1920, 1080)}
                )

                camera.configure(config)
                camera.start()

            except Exception:
                camera.close()
                raise

            self._camera = camera

            self.storage_path.mkdir(
                parents=True,
                exist_ok=True
            )

            LOGGER.info("Camera started")

            return True

    def capture_image(
        self,
        event_type="keypad_activity",
        locker_id=None
    ):
        """Capture a JPEG and return its absolute path.

        Returns None if the camera is disabled.

        The caller should associate the image with an
        event record through EvidenceHandler.

        Never include passcodes or sensitive user
        information in event labels.
        """
        with self._lock:
            if not self.enabled:
                return None

            if self._camera is None:
                raise RuntimeError(
                    "Camera is not started; call start() first"
                )

            self.storage_path.mkdir(
                parents=True,
                exist_ok=True
            )

            timestamp = datetime.now(
                timezone.utc
            ).strftime("%Y%m%dT%H%M%S_%fZ")

            event = self._label(
                event_type,
                "event"
            )

            locker = self._label(
                locker_id,
                "unknown"
            )

            filename = (
                f"{timestamp}_locker-{locker}_"
                f"{event}_{uuid4().hex[:8]}.jpg"
            )

            destination = self.storage_path / filename

            try:
                self._camera.capture_file(
                    str(destination)
                )

            except Exception:
                destination.unlink(missing_ok=True)

                LOGGER.exception(
                    "Camera capture failed"
                )

                raise

            LOGGER.info(
                "Evidence image saved: %s",
                destination
            )

            return str(destination.resolve())

    def cleanup_old_images(self, protected_paths=None):
        """Delete expired JPEGs without deleting pending evidence.

        protected_paths should come from:
            EvidenceHandler.get_protected_image_paths()

        If protected_paths is not supplied, cleanup is skipped
        to avoid accidentally deleting images awaiting upload.

        Only JPEG files older than CAMERA_RETENTION_DAYS
        are eligible for deletion.
        """
        if protected_paths is None:
            LOGGER.warning(
                "Skipping image cleanup: "
                "protected paths not provided"
            )
            return 0

        protected = {
            Path(path).expanduser().resolve()
            for path in protected_paths
        }

        with self._lock:
            if not self.storage_path.is_dir():
                return 0

            cutoff = (
                datetime.now(timezone.utc)
                - timedelta(days=self.retention_days)
            )

            removed = 0

            for file in self.storage_path.iterdir():
                if not file.is_file():
                    continue

                if file.suffix.lower() not in (
                    ".jpg",
                    ".jpeg"
                ):
                    continue

                if file.resolve() in protected:
                    continue

                try:
                    modified = datetime.fromtimestamp(
                        file.stat().st_mtime,
                        timezone.utc
                    )

                    if modified < cutoff:
                        file.unlink()
                        removed += 1

                except OSError:
                    LOGGER.exception(
                        "Unable to inspect or delete %s",
                        file
                    )

            return removed

    def stop(self):
        """Stop and release camera resources."""
        with self._lock:
            camera = self._camera
            self._camera = None

            if camera is not None:
                try:
                    camera.stop()
                finally:
                    camera.close()

                LOGGER.info("Camera stopped")

    def __enter__(self):
        self.start()
        return self

    def __exit__(self, exc_type, exc_value, traceback):
        self.stop()
        return False
