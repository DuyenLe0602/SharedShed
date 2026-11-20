
"""SharedShed smart locker - hardware and Firebase integration.

Includes:
    4x4 keypad
    20x4 I2C LCD
    Buzzer
    Four solenoid locks through relays
    Raspberry Pi Camera Module 3
    Local event and evidence logging
    Firebase Storage and Firestore evidence uploads

MODES:
    python main.py
        Run keypad, LCD, buzzer, camera and Firebase verification.
        Relays remain OFF until explicitly enabled for supervised testing.

    python main.py --test-relays
        Manually test lockers 1-4 sequentially.
        Each relay activates for one second.

Physical unlocking requires --enable-unlock and a working
CloudConnectivity.verify_lender_dropoff implementation.
Only use with supervised, verified test reservations.
"""

from __future__ import annotations

import argparse
import logging
import queue
import threading
from concurrent.futures import ThreadPoolExecutor
from time import monotonic, sleep

from keypad import initializeKeypad, getKey, cleanupKeypad
from lcd import displayMessage, cleanupLcd
from buzzer import (
    initializeBuzzer,
    shortBeep,
    updateBuzzer,
    cleanupBuzzer,
)
from relay import (
    initializeRelays,
    unlockLocker,
    updateRelays,
    turnAllRelaysOff,
    cleanupRelays,
)
from camera import CameraController
from eventLogger import EventLogger
from evidenceHandler import EvidenceHandler
from cloudConnectivity import CloudConnectivity


# ============================================================
# SYSTEM SETTINGS
# ============================================================

MAX_DIGITS = 6
INTERACTION_TIMEOUT = 30
KEYPAD_POLL_INTERVAL = 0.01
UPLOAD_INTERVAL = 10

RELAY_TEST_DURATION = 1.0
RELAY_TEST_PAUSE = 0.5

LOGGER = logging.getLogger("SharedShed")

stop_event = threading.Event()
capture_queue = queue.Queue(maxsize=16)

camera = CameraController()
event_logger = EventLogger()
evidence_handler = EvidenceHandler()
cloud = CloudConnectivity(evidence_handler)


# ============================================================
# CAMERA WORKER
# ============================================================

def camera_worker():
    """Capture images without blocking the keypad."""

    camera_ready = False

    try:
        try:
            camera_ready = bool(camera.start())

            if camera_ready:
                LOGGER.info("Camera initialized")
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
                image_path = None

                if camera_ready:
                    try:
                        image_path = camera.capture_image(
                            event_type="keypad_activity",
                            locker_id=None,
                        )

                    except Exception:
                        LOGGER.exception("Camera capture failed")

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
                LOGGER.exception("Evidence preparation failed")

            finally:
                capture_queue.task_done()

    finally:
        camera.stop()
        LOGGER.info("Camera worker stopped")


# ============================================================
# FIREBASE WORKER
# ============================================================

def upload_pending():
    """Upload evidence and acknowledge successful transfers."""

    pending = evidence_handler.get_pending_evidence()

    if not pending:
        return

    cloud.connect()
    result = cloud.sync_pending_evidence()

    remaining_ids = {
        package["evidence_id"]
        for package in evidence_handler.get_pending_evidence()
    }

    uploaded_events = {
        event["event_id"]
        for event in event_logger.read_events()
        if event.get("uploaded")
    }

    for package in pending:

        evidence_id = package["evidence_id"]
        event_id = package.get("event_id")

        if (
            evidence_id not in remaining_ids
            and event_id
            and event_id not in uploaded_events
        ):
            event_logger.mark_uploaded(
                event_id,
                f"lockerEvidence/{evidence_id}",
            )

            uploaded_events.add(event_id)

    LOGGER.info(
        "Firebase sync: uploaded=%s failed=%s",
        result["uploaded"],
        result["failed"],
    )

    for error in result["errors"]:
        LOGGER.warning(
            "Evidence upload failed: %s",
            error.get("evidence_id"),
        )


def firebase_worker():
    """Retry pending evidence uploads periodically."""

    while not stop_event.is_set():

        try:
            upload_pending()

        except Exception:
            LOGGER.exception(
                "Firebase unavailable; evidence retained"
            )

        stop_event.wait(UPLOAD_INTERVAL)

    LOGGER.info("Firebase worker stopped")


# ============================================================
# RELAY TEST
# ============================================================

def test_all_relays():
    """Test all four locker relays sequentially."""

    LOGGER.info("Starting four-locker hardware test")

    relays_initialized = False

    try:
        initializeRelays()
        relays_initialized = True

        turnAllRelaysOff()

        for locker_number in range(1, 5):

            LOGGER.info(
                "Testing Locker %s",
                locker_number,
            )

            print(
                f"\nLocker {locker_number}: "
                "activating for 1 second"
            )

            started = unlockLocker(
                locker_number,
                unlockTime=RELAY_TEST_DURATION,
            )

            if not started:
                raise RuntimeError(
                    f"Locker {locker_number} already active"
                )

            end_time = (
                monotonic()
                + RELAY_TEST_DURATION
                + 0.15
            )

            while monotonic() < end_time:
                updateRelays()
                sleep(0.01)

            updateRelays()
            turnAllRelaysOff()

            print(
                f"Locker {locker_number}: test complete"
            )

            sleep(RELAY_TEST_PAUSE)

        LOGGER.info("All four relay tests completed")

    except KeyboardInterrupt:
        LOGGER.warning("Relay test interrupted")

    finally:
        if relays_initialized:
            cleanupRelays()

        LOGGER.info("Relays released")


# ============================================================
# MAIN SYSTEM
# ============================================================

def run_system(enable_unlock=False):
    """Run keypad, LCD, buzzer, camera and Firebase integration."""

    entered = ""
    interaction_active = False
    last_key_time = monotonic()

    keypad_initialized = False
    buzzer_initialized = False
    relays_initialized = False

    camera_thread = None
    firebase_thread = None

    verification_executor = ThreadPoolExecutor(
        max_workers=1
    )

    pending_verification = None

    stop_event.clear()

    try:
        # ----------------------------------------------------
        # HARDWARE INITIALIZATION
        # ----------------------------------------------------

        initializeRelays()
        relays_initialized = True

        turnAllRelaysOff()

        initializeKeypad()
        keypad_initialized = True

        initializeBuzzer()
        buzzer_initialized = True

        displayMessage(
            "SharedShed",
            "Enter passcode:",
            line3="* = Backspace",
            line4="# = Enter",
        )

        # ----------------------------------------------------
        # BACKGROUND WORKERS
        # ----------------------------------------------------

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

        LOGGER.info("SharedShed system started")
        LOGGER.info("Four relays initialized OFF")

        LOGGER.info(
            "Keypad unlocking %s",
            "ENABLED" if enable_unlock else "DISABLED",
        )

        # ----------------------------------------------------
        # MAIN CONTROL LOOP
        # ----------------------------------------------------

        while True:

            key = getKey()
            now = monotonic()

            # Update relay timers every loop.
            updateRelays()

            # ------------------------------------------------
            # FIREBASE AUTHORIZATION RESULT
            # ------------------------------------------------

            if (
                pending_verification is not None
                and pending_verification.done()
            ):

                completed = pending_verification
                pending_verification = None

                try:
                    locker_number, passcode_purpose = completed.result()

                    if locker_number not in (1, 2, 3, 4):
                        raise ValueError(
                            "Invalid locker number"
                        )

                    if not enable_unlock:

                        LOGGER.info(
                            "Authorized locker %s "
                            "(dry run; relay OFF)",
                            locker_number,
                        )

                        displayMessage(
                            "Code verified",
                            "Relay test OFF",
                        )

                    else:

                        unlocked = unlockLocker(
                            locker_number,
                            unlockTime=5,
                        )

                        if not unlocked:
                            raise RuntimeError(
                                "Locker already active"
                            )

                        event_logger.log_event(
                            event_type="locker_unlocked",
                            locker_id=locker_number,
                            details={
                                "purpose": passcode_purpose,
                                "confirmation_required": True,
                            },
                        )

                        displayMessage(
                            f"Locker {locker_number} open",
                            "Confirm in app",
                        )

                        LOGGER.info(
                            "Authorized unlock: locker %s",
                            locker_number,
                        )

                except ValueError:

                    LOGGER.warning("Passcode denied")

                    displayMessage(
                        "Access denied",
                        "Please try again",
                    )

                except Exception:

                    LOGGER.exception(
                        "Authorization or unlock failed"
                    )

                    displayMessage(
                        "Unable to unlock",
                        "Try again later",
                    )

            # ------------------------------------------------
            # INTERACTION TIMEOUT
            # ------------------------------------------------

            if (
                interaction_active
                and now - last_key_time > INTERACTION_TIMEOUT
            ):

                interaction_active = False
                entered = ""

                displayMessage(
                    "SharedShed",
                    "Enter passcode:",
                    line3="* = Backspace",
                    line4="# = Enter",
                )

            # ------------------------------------------------
            # KEYPAD INPUT
            # ------------------------------------------------

            if key is not None:

                last_key_time = now
                shortBeep()

                # --------------------------------------------
                # NUMBER INPUT
                # --------------------------------------------

                if key.isdigit():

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
                                "Keypad activity: "
                                "camera capture requested"
                            )

                        except queue.Full:
                            LOGGER.warning(
                                "Camera queue full"
                            )

                    if len(entered) < MAX_DIGITS:
                        entered += key

                    # Hide the actual passcode.
                    displayMessage(
                        "Enter passcode:",
                        "*" * len(entered),
                        line3="* = Backspace",
                        line4="# = Enter",
                    )

                # --------------------------------------------
                # BACKSPACE
                # --------------------------------------------

                elif key == "*":

                    entered = entered[:-1]

                    displayMessage(
                        "Enter passcode:",
                        "*" * len(entered),
                        line3="* = Backspace",
                        line4="# = Enter",
                    )

                # --------------------------------------------
                # SUBMIT
                # --------------------------------------------

                elif key == "#":

                    if pending_verification is not None:

                        displayMessage(
                            "Checking code...",
                            "Please wait",
                        )

                    elif (
                        interaction_active
                        and len(entered) == MAX_DIGITS
                    ):

                        submitted_code = entered

                        displayMessage(
                            "Checking code...",
                            "Please wait",
                        )

                        pending_verification = (
                            verification_executor.submit(
                                cloud.verify_passcode,
                                submitted_code,
                            )
                        )

                    else:

                        displayMessage(
                            "Invalid input",
                            "Enter 6 digits",
                        )

                    entered = ""
                    interaction_active = False

            updateBuzzer()
            sleep(KEYPAD_POLL_INTERVAL)

    except KeyboardInterrupt:
        LOGGER.info("Shutdown requested")

    finally:

        # Immediately deactivate every relay.
        if relays_initialized:
            try:
                turnAllRelaysOff()

            except Exception:
                LOGGER.exception(
                    "Failed to deactivate relays"
                )

        stop_event.set()

        # Finish any pending Firebase verification safely.
        verification_executor.shutdown(
            wait=True,
            cancel_futures=True,
        )

        if camera_thread is not None:

            camera_thread.join(timeout=15)

            if camera_thread.is_alive():
                LOGGER.warning(
                    "Camera worker still active"
                )

        if firebase_thread is not None:

            firebase_thread.join(timeout=15)

            if firebase_thread.is_alive():
                LOGGER.warning(
                    "Firebase worker still active; "
                    "check pending evidence"
                )

        if keypad_initialized:
            cleanupKeypad()

        if buzzer_initialized:
            cleanupBuzzer()

        if relays_initialized:
            cleanupRelays()

        cleanupLcd()

        LOGGER.info("SharedShed system stopped")


# ============================================================
# PROGRAM ENTRY POINT
# ============================================================

def main():

    parser = argparse.ArgumentParser(
        description="SharedShed smart locker integration"
    )

    parser.add_argument(
        "--enable-unlock",
        action="store_true",
        help=(
            "Permit authorized physical unlocks "
            "(supervised testing only)"
        ),
    )

    parser.add_argument(
        "--test-relays",
        action="store_true",
        help="Test lockers 1-4 sequentially",
    )

    args = parser.parse_args()

    if args.test_relays:
        test_all_relays()

    else:
        run_system(
            enable_unlock=args.enable_unlock
        )


if __name__ == "__main__":

    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(message)s",
    )

    main()
