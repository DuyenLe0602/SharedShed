"""
lcd.py

This file controls the physical 20x4 I2C LCD for the
SharedShed locker system.

The other modules can use the functions in this file
without needing to know the LCD hardware details.
"""


from time import sleep

from RPLCD.i2c import CharLCD


# LCD HARDWARE CONFIGURATION

# Create one LCD controller object.
# This object is used by all functions in this file
# to communicate with the physical LCD.
lcd = CharLCD(

    # The small black board attached to the back of the LCD uses a PCF8574 I2C expander chip.
    # This chip converts the Raspberry Pi I2C signals into the signals required by the LCD.
    i2c_expander="PCF8574",

    # The LCD I2C address is 0x27. This address was detected by running:i2cdetect -y 1
    address=0x27,

    # Raspberry Pi GPIO 2 and GPIO 3 use I2C bus 1.
    port=1,

    # The LCD can display 20 characters on each row.
    cols=20,

    # The LCD has 4 rows. The current locker messages mainly use the first 2 rows.
    rows=4,

    # A00 is the standard character set used by many HD44780-compatible LCD screens.
    charmap="A00",

    # Disable automatic line wrapping. The program manually chooses the row and column where each message should be displayed.
    auto_linebreaks=False
)


def displayMessage(line1="", line2="", duration=0):
    """
    Display two lines of text on the LCD.

    line1: Text shown on the first row.
    line2: Text shown on the second row.
    duration: Number of seconds to keep the message displayed.
              Use 0 if the message should stay until replaced.
    """

    # Clear the previous LCD message before displaying
    # the new message.
    lcd.clear()

    # Convert the input values into strings.
    # Limit each line to 20 characters because the LCD
    # only has 20 columns.
    line1 = str(line1)[:20]
    line2 = str(line2)[:20]

    # Move the cursor to row 0, column 0.
    # Row 0 is the first visible row on the LCD.
    lcd.cursor_pos = (0, 0)

    # Display the first line.
    lcd.write_string(line1)

    # Move the cursor to row 1, column 0.
    # Row 1 is the second visible row on the LCD.
    lcd.cursor_pos = (1, 0)

    # Display the second line.
    lcd.write_string(line2)

    # Keep the message displayed for the requested duration.
    # If duration is 0, the message stays until another
    # function replaces or clears it.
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
        "Enter passcode"
    )


def showEnteredCode(enteredCode):
    """
    Display the passcode entry progress.

    The actual numbers are hidden for security.
    One asterisk is displayed for each entered digit.

    LCD:
        Enter passcode
        ****
    """

    # Create one asterisk for every entered digit.
    maskedCode = "*" * len(enteredCode)

    displayMessage(
        "Enter passcode",
        maskedCode
    )


def showAccessGranted(lockerNumber):
    """
    Display the locker number after a valid passcode.
    """

    displayMessage(
        "Access granted",
        f"Open locker {lockerNumber}",
        2
    )


def showMasterAccess(lockerNumber):
    """
    Display a message when the master code opens a locker.
    """

    displayMessage(
        "Master access",
        f"Open locker {lockerNumber}",
        2
    )


def showAccessDenied():
    """
    Display an error after an invalid passcode.
    """

    displayMessage(
        "Access denied",
        "Try again",
        2
    )


def showLockerLocked(lockerNumber):
    """
    Display confirmation that the locker is locked.
    """

    displayMessage(
        f"Locker {lockerNumber}",
        "Locked",
        2
    )


def cleanupLcd():
    """
    Clear and close the LCD before the program exits.
    """

    # Remove all text from the screen.
    lcd.clear()

    # Close the connection to the LCD.
    # clear=True makes sure the display is blank when
    # the application stops.
    lcd.close(clear=True)
