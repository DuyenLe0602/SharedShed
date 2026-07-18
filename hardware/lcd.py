from time import sleep


def displayMessage(line1="", line2="", duration=0):
    """
    Display two lines of text on the LCD.
    line1: Text shown on the first row.
    line2: Text shown on the second row.
    duration: Number of seconds to keep the message displayed. Use 0 if the message should stay until replaced.
    """

    print("LCD Line 1:", line1)
    print("LCD Line 2:", line2)

    if duration > 0:
        sleep(duration)


def clearDisplay():
    """
    Clear all text from the LCD.
    """

    print("LCD cleared")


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
    Clear the LCD before the program exits.
    """

    clearDisplay()