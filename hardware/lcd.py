"""LCD display controller for the SharedShed four-locker system.

Call initializeLcd() at startup, updateDisplay() regularly in the main loop,
and cleanupLcd() at shutdown. Display functions never sleep.
"""

from time import monotonic
from RPLCD.i2c import CharLCD

_lcd = None
_message_deadline = None


def initializeLcd():
    """Initialize the physical LCD once. Return True when ready."""
    global _lcd
    if _lcd is not None:
        return True
    _lcd = CharLCD(
        i2c_expander="PCF8574",
        address=0x27,
        port=1,
        cols=20,
        rows=4,
        charmap="A00",
        auto_linebreaks=False,
    )
    _lcd.clear()
    return True


def _require_lcd():
    if _lcd is None:
        raise RuntimeError("LCD is not initialized. Call initializeLcd() first.")
    return _lcd


def displayMessage(line1="", line2="", duration=0):
    """Display two lines without blocking.

    duration > 0 schedules a clear after that many seconds, provided the
    main controller calls updateDisplay() regularly. duration=0 persists.
    """
    global _message_deadline
    device = _require_lcd()
    if duration < 0:
        raise ValueError("duration cannot be negative")
    device.clear()
    device.cursor_pos = (0, 0)
    device.write_string(str(line1)[:20])
    device.cursor_pos = (1, 0)
    device.write_string(str(line2)[:20])
    _message_deadline = monotonic() + duration if duration > 0 else None


def updateDisplay():
    """Clear an expired timed message; call regularly from the main loop."""
    global _message_deadline
    if _lcd is not None and _message_deadline is not None:
        if monotonic() >= _message_deadline:
            _lcd.clear()
            _message_deadline = None


def clearDisplay():
    global _message_deadline
    _require_lcd().clear()
    _message_deadline = None


def showWelcomeMessage():
    displayMessage("SharedShed", "Enter passcode")


def showEnteredCode(enteredCode):
    displayMessage("Enter passcode", "*" * len(str(enteredCode)))


def showAccessGranted(lockerNumber):
    displayMessage("Access granted", f"Open locker {lockerNumber}", 2)


def showMasterAccess(lockerNumber):
    displayMessage("Master access", f"Open locker {lockerNumber}", 2)


def showAccessDenied():
    displayMessage("Access denied", "Try again", 2)


def showLockerLocked(lockerNumber):
    displayMessage(f"Locker {lockerNumber}", "Locked", 2)


def cleanupLcd():
    """Close the LCD safely, including after partial startup failures."""
    global _lcd, _message_deadline
    if _lcd is not None:
        try:
            _lcd.close(clear=True)
        finally:
            _lcd = None
            _message_deadline = None
