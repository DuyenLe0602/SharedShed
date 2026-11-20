"""Timed control of four active-LOW SharedShed locker relays.

Call initializeRelays() once at startup and updateRelays() frequently
from the main loop. All unlock operations are nonblocking.

IMPORTANT: This is not a hardware watchdog. Wire solenoids via the relay
normally-open (NO) contacts so a de-energized relay removes lock power.
"""

from time import monotonic
from gpiozero import OutputDevice

from LockerConfig import (
    LOCK_1_RELAY_PIN,
    LOCK_2_RELAY_PIN,
    LOCK_3_RELAY_PIN,
    LOCK_4_RELAY_PIN,
    UNLOCK_TIME,
)

RELAY_PINS = {
    1: LOCK_1_RELAY_PIN,
    2: LOCK_2_RELAY_PIN,
    3: LOCK_3_RELAY_PIN,
    4: LOCK_4_RELAY_PIN,
}

# Prevent accidental indefinite solenoid activation.
MAX_UNLOCK_TIME = UNLOCK_TIME

lockerRelays = {}
_unlock_deadlines = {}


def initializeRelays():
    """Initialize all relay outputs OFF; clean up partial initialization on error."""
    if lockerRelays:
        return
    try:
        for locker_number, pin in RELAY_PINS.items():
            lockerRelays[locker_number] = OutputDevice(
                pin=pin, active_high=True, initial_value=False
            )
    except Exception:
        cleanupRelays()
        raise


def getRelay(lockerNumber):
    """Return the relay for locker 1–4 after initialization."""
    if lockerNumber not in RELAY_PINS:
        raise ValueError("Invalid locker number. Enter 1, 2, 3, or 4.")
    if lockerNumber not in lockerRelays:
        raise RuntimeError("Relays are not initialized. Call initializeRelays().")
    return lockerRelays[lockerNumber]


def unlockLocker(lockerNumber, unlockTime=UNLOCK_TIME):
    """Start a timed unlock without waiting. Returns False if already active."""
    if not 0 < unlockTime <= MAX_UNLOCK_TIME:
        raise ValueError(f"Unlock time must be between 0 and {MAX_UNLOCK_TIME} seconds.")
    relay = getRelay(lockerNumber)
    updateRelays()
    if lockerNumber in _unlock_deadlines:
        return False
    relay.on()
    _unlock_deadlines[lockerNumber] = monotonic() + unlockTime
    print(f"Unlocking locker {lockerNumber} for {unlockTime} seconds")
    return True


def updateRelays():
    """Switch off relays whose unlock times have elapsed; call often."""
    now = monotonic()
    for locker_number, deadline in list(_unlock_deadlines.items()):
        if now >= deadline:
            try:
                getRelay(locker_number).off()
            finally:
                _unlock_deadlines.pop(locker_number, None)
            print(f"Locker {locker_number} relay is OFF.")


def turnRelayOn(lockerNumber):
    """Start a bounded activation for testing; never leave relay on indefinitely."""
    return unlockLocker(lockerNumber)


def turnRelayOff(lockerNumber):
    """Immediately turn off one relay and cancel its deadline."""
    relay = getRelay(lockerNumber)
    try:
        relay.off()
    finally:
        _unlock_deadlines.pop(lockerNumber, None)
    print(f"Locker {lockerNumber} relay is OFF.")


def turnAllRelaysOff():
    """Turn off every initialized relay and cancel all timers."""
    for locker_number, relay in lockerRelays.items():
        relay.off()
    _unlock_deadlines.clear()
    print("All locker relays are OFF.")


def cleanupRelays():
    """Switch all relays off and release GPIO resources."""
    try:
        turnAllRelaysOff()
    finally:
        for relay in lockerRelays.values():
            relay.close()
        lockerRelays.clear()
        _unlock_deadlines.clear()
