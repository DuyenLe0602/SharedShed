
"""SharedShed smart locker - hardware and Firebase integration test.

Connects:
    Keypad -> LCD -> Buzzer
    Keypad activity -> Camera -> EventLogger
    Camera evidence -> EvidenceHandler -> Firebase

TEST MODE ONLY:
    No passcode verification.
    No relay control.
    No locker unlocking.
    Do not enter real passcodes during testing.
"""

from __future__ import annotations

import logging
import queue
import threading
from time import monotonic, sleep

from keypad import initializeKeypad, getKey, cleanupKeypad
from lcd import displayMessage, cleanupLcd
from buzzer import (
    initializeBuzzer,
    shortBeep,
    updateBuzzer,
    cleanupBuzzer,
)
from camera import CameraController
from eventLogger import EventLogger
from evidenceHandler import EvidenceHandler
from cloudConnectivity import CloudConnectivity


# SYSTEM SETTINGS

MAX_DIGITS = 6
INTERACTION_TIMEOUT = 30
KEYPAD_POLL_INTERVAL = 0.01
UPLOAD_INTERVAL = 10

LOGGER = logging.getLogger("SharedShed")

stop_event = threading.Event()
capture_queue = queue.Queue(maxsize=16)

camera = CameraController()
event_logger = EventLogger()
evidence_handler = EvidenceHandler()
cloud = CloudConnectivity(evidence_handler)


# CAMERA WORKER

def camera_worker():
    """Capture camera evidence outside the keypad loop."""
    camera_ready = False

    try:
        try:
            camera_ready = bool(camera.start())

            if camera_ready:
                LOGGER.info("Camera initialized successfully")
            else:
                LOGGER.warning("Camera disabled")

        except Exception:
            LOGGER.exception("Camera initialization failed")

        while not stop_event.is_set() or not capture_queue.empty():
            try:
                event = capture_queue.get(timeout=0.5)
            except queue.Empty:
                continue

            try:
                if not camera_ready:
                    LOGGER.warning(
                        "Camera unavailable for event %s",
                        event["event_id"],
                    )
                    continue

                image_path = camera.capture_image(
                    event_type="keypad_activity",
                    locker_id=None,
                )

                package = evidence_handler.prepare_evidence(
                    event_type="keypad_activity",
                    locker_id=None,
                    event_id=event["event_id"],
                    image_path=image_path,
                    details={
                        "source": "keypad",
                        "test_mode": True,
                    },
                )

                if image_path:
                    event_logger.attach_image(
                        event["event_id"],
                        image_path,
                    )

                LOGGER.info(
                    "Evidence queued: %s",
                    package["evidence_id"],
                )

            except Exception:
                LOGGER.exception("Camera evidence capture failed")

            finally:
                capture_queue.task_done()

    finally:
        camera.stop()
        LOGGER.info("Camera worker stopped")


# FIREBASE WORKER

def upload_pending():
    """Upload pending evidence and journal confirmed uploads."""
    pending = evidence_handler.get_pending_evidence()

    if not pending:
        return

    cloud.connect()
    result = cloud.sync_pending_evidence()

    remaining_ids = {
        package["evidence_id"]
        for package in evidence_handler.get_pending_evidence()
    }

    for package in pending:
        evidence_id = package["evidence_id"]
        event_id = package.get("event_id")

        if evidence_id not in remaining_ids and event_id:
            event_logger.mark_uploaded(
                event_id,
                f"lockerEvidence/{evidence_id}",
            )

    LOGGER.info(
        "Firebase sync: uploaded=%s failed=%s",
        result["uploaded"],
        result["failed"],
    )

    for error in result["errors"]:
        LOGGER.warning(
            "Upload failed for evidence %s",
            error["evidence_id"],
        )


def firebase_worker():
    """Retry pending uploads periodically without blocking the keypad."""
    while not stop_event.is_set():
        try:
            upload_pending()

        except Exception:
            LOGGER.exception(
                "Firebase unavailable; pending evidence retained"
            )

        stop_event.wait(UPLOAD_INTERVAL)

    LOGGER.info("Firebase worker stopped")


# MAIN LOCKER TEST

def main():
    entered = ""
    interaction_active = False
    last_key_time = monotonic()

    keypad_initialized = False
    buzzer_initialized = False
    camera_thread = None
    firebase_thread = None

    try:
        initializeKeypad()
        keypad_initialized = True

        initializeBuzzer()
        buzzer_initialized = True

        displayMessage(
            "SharedShed",
            "Enter test digits",
        )

        camera_thread = threading.Thread(
            target=camera_worker,
            name="camera-worker",
            daemon=True,
        )

        firebase_thread = threading.Thread(
            target=firebase_worker,
            name="firebase-worker",
            daemon=True,
        )

        camera_thread.start()
        firebase_thread.start()

        LOGGER.info("SharedShed integration test started")
        LOGGER.info("No locker unlocking is enabled")

        while True:
            key = getKey()
            now = monotonic()

            # Reset an inactive interaction.
            if (
                interaction_active
                and now - last_key_time > INTERACTION_TIMEOUT
            ):
                interaction_active = False
                entered = ""

                displayMessage(
                    "SharedShed",
                    "Enter test digits",
                )

            if key is not None:
                last_key_time = now
                shortBeep()

                if key.isdigit():

                    # First digit starts a new interaction.
                    if not interaction_active:
                        interaction_active = True
                        entered = ""

                        event = event_logger.log_event(
                            event_type="keypad_activity",
                            details={
                                "source": "keypad",
                                "test_mode": True,
                            },
                        )

                        try:
                            capture_queue.put_nowait(event)
                            LOGGER.info(
                                "Keypad activity detected; "
                                "camera capture requested"
                            )

                        except queue.Full:
                            LOGGER.warning(
                                "Camera queue full; capture skipped"
                            )

                    if len(entered) < MAX_DIGITS:
                        entered += key

                    displayMessage(
                        "Enter test digits:",
                        entered,
                    )

                elif key == "*":

                    # Delete the last digit.
                    entered = entered[:-1]

                    displayMessage(
                        "Enter test digits:",
                        entered,
                    )

                elif key == "#":

                    # Finish the test interaction.
                    # No passcode verification or unlock.
                    if interaction_active:
                        LOGGER.info(
                            "Test interaction completed"
                        )

                        displayMessage(
                            "Input received",
                            "TEST MODE ONLY",
                        )

                    else:
                        displayMessage(
                            "SharedShed",
                            "Enter test digits",
                        )

                    entered = ""
                    interaction_active = False

            # Keep buzzer timing nonblocking.
            updateBuzzer()
            sleep(KEYPAD_POLL_INTERVAL)

    except KeyboardInterrupt:
        LOGGER.info("Shutdown requested")

    finally:
        stop_event.set()

        if camera_thread is not None:
            camera_thread.join(timeout=10)

            if camera_thread.is_alive():
                LOGGER.warning(
                    "Camera worker still finishing; "
                    "check pending evidence after shutdown"
                )

        if firebase_thread is not None:
            firebase_thread.join(timeout=10)

            if firebase_thread.is_alive():
                LOGGER.warning(
                    "Firebase worker still finishing; "
                    "pending evidence will need retry"
                )

        if keypad_initialized:
            cleanupKeypad()

        if buzzer_initialized:
            cleanupBuzzer()

        cleanupLcd()

        LOGGER.info("SharedShed integration test stopped")


if __name__ == "__main__":
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(message)s",
    )

    main()
