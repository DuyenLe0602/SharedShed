"""4x4 matrix keypad controller for SharedShed (BCM GPIO numbering).

Call initializeKeypad() once at startup, getKey() regularly from the main
loop, and cleanupKeypad() during shutdown. getKey() emits one event per
press/release cycle; it never blocks waiting for input.
"""

from time import monotonic, sleep
from gpiozero import DigitalInputDevice, OutputDevice
from LockerConfig import KEYPAD_ROW_PINS, KEYPAD_COLUMN_PINS

keypadLayout = [
    ["1", "2", "3", "A"],
    ["4", "5", "6", "B"],
    ["7", "8", "9", "C"],
    ["*", "0", "#", "D"],
]

_DEBOUNCE_SECONDS = 0.035
_SETTLE_SECONDS = 0.0005
keypadRows = []
keypadColumns = []
_stable_key = None
_candidate_key = None
_candidate_since = 0.0


def initializeKeypad():
    """Initialize GPIO pins, leaving all rows inactive (HIGH)."""
    global keypadRows, keypadColumns, _stable_key, _candidate_key, _candidate_since
    if keypadRows and keypadColumns:
        return
    try:
        keypadRows = [OutputDevice(pin, active_high=False, initial_value=False)
                      for pin in KEYPAD_ROW_PINS]
        keypadColumns = [DigitalInputDevice(pin, pull_up=True, active_state=False)
                         for pin in KEYPAD_COLUMN_PINS]
    except Exception:
        cleanupKeypad()
        raise
    _stable_key = None
    _candidate_key = None
    _candidate_since = monotonic()


def scanKeypad():
    """Return a single currently pressed key, or None if none/ambiguous."""
    if not keypadRows or not keypadColumns:
        raise RuntimeError("Call initializeKeypad() before scanning")
    pressed = []
    for row_index, row in enumerate(keypadRows):
        row.on()  # active LOW
        try:
            sleep(_SETTLE_SECONDS)
            for col_index, column in enumerate(keypadColumns):
                if column.is_active:
                    pressed.append(keypadLayout[row_index][col_index])
        finally:
            row.off()
    return pressed[0] if len(pressed) == 1 else None


def getKey():
    """Nonblocking debounced key event; returns one key per press, else None.

    Call repeatedly (ideally every 5-15 ms) even when no key is pressed.
    """
    global _candidate_key, _candidate_since, _stable_key
    raw_key = scanKeypad()
    now = monotonic()
    if raw_key != _candidate_key:
        _candidate_key = raw_key
        _candidate_since = now
        return None
    if now - _candidate_since < _DEBOUNCE_SECONDS:
        return None
    if _candidate_key != _stable_key:
        _stable_key = _candidate_key
        if _stable_key is not None:
            return _stable_key
    return None


def waitForKey():
    """Blocking compatibility helper; do not use in the main event loop."""
    while True:
        key = getKey()
        if key is not None:
            return key
        sleep(0.01)


def cleanupKeypad():
    """Release GPIO devices; safe to call more than once."""
    global keypadRows, keypadColumns, _stable_key, _candidate_key
    for device in keypadRows + keypadColumns:
        device.close()
    keypadRows = []
    keypadColumns = []
    _stable_key = None
    _candidate_key = None
