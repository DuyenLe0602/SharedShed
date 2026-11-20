"""
lcd.py

Controls the SharedShed 20x4 I2C LCD.

The public functions in this file are used by the main locker program
to display system messages without exposing the LCD library details.
"""

from time import sleep

from RPLCD.i2c import CharLCD


# Create one shared LCD object.
lcd = CharLCD(
    i2c_expander="PCF8574",
    address=0x27,
    port=1,
    cols=20,
    rows=4,
    charmap="A00",
    auto_linebreaks=False,
)


def displayMessage(line1="", line2="", duration=0, *, line3="", line4=""):
    """Display up to four lines on the 20x4 LCD."""
    lcd.clear()

    lines = [line1, line2, line3, line4]

    for row, message in enumerate(lines):
        lcd.cursor_pos = (row, 0)
        lcd.write_string(str(message)[:20])

    if duration > 0:
        sleep(duration)


def clearDisplay():
    """
    Clear all text from the LCD.
    """

    lcd.clear()


def showWelcomeMessage():
    """
    Display the default welcome message.
    """

    displayMessage(
        "SharedShed",
        "Enter passcode",
    )


def showEnteredCode(enteredCode):
    """
    Display the passcode entry progress.

    The actual numbers are hidden for security.
    One asterisk is displayed for each entered digit.
    """

    maskedCode = "*" * len(enteredCode)

    displayMessage(
        "Enter passcode",
        maskedCode,
    )


def showAccessGranted(lockerNumber):
    """
    Display the locker number after a valid passcode.
    """

    displayMessage(
        "Access granted",
        f"Open locker {lockerNumber}",
        2,
    )


def showMasterAccess(lockerNumber):
    """
    Display a message when the master code opens a locker.
    """

    displayMessage(
        "Master access",
        f"Open locker {lockerNumber}",
        2,
    )


def showAccessDenied():
    """
    Display an error after an invalid passcode.
    """

    displayMessage(
        "Access denied",
        "Try again",
        2,
    )


def showLockerLocked(lockerNumber):
    """
    Display confirmation that the locker is locked.
    """

    displayMessage(
        f"Locker {lockerNumber}",
        "Locked",
        2,
    )


def cleanupLcd():
    """
    Clear and close the LCD before the program exits.
    """

    lcd.clear()
    lcd.close(clear=True)
