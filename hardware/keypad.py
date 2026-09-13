from time import sleep

from gpiozero import DigitalInputDevice, OutputDevice

from LockerConfig import KEYPAD_ROW_PINS, KEYPAD_COLUMN_PINS


# The physical arrangement of the buttons on the 4x4 keypad.
keypadLayout = [
    ["1", "2", "3", "A"],
    ["4", "5", "6", "B"],
    ["7", "8", "9", "C"],
    ["*", "0", "#", "D"]
]


# Create one output object for each keypad row.
# active_high=False => row.on()  sends LOW and row.off() sends HIGH
# The rows normally stay HIGH. During scanning, one row is temporarily changed to LOW.
keypadRows = [
    OutputDevice(
        pin,
        active_high=False,
        initial_value=False
    )
    for pin in KEYPAD_ROW_PINS
]


# Create one input object for each keypad column.
# pull_up=True keeps each column HIGH when no button is pressed.
# active_state=False means the input becomes active when it reads LOW.
keypadColumns = [
    DigitalInputDevice(
        pin,
        pull_up=True,
        active_state=False
    )
    for pin in KEYPAD_COLUMN_PINS
]


def scanKeypad():
    """
    Scan the keypad once.

    Returns the pressed key as a string.
    Returns None when no key is pressed.
    """

    # Check one row at a time.
    for rowIndex, row in enumerate(keypadRows):

        # Send LOW to the current row.
        row.on()

        # Give the electrical signal a moment to settle.
        sleep(0.01)

        # Check every column while this row is LOW.
        for columnIndex, column in enumerate(keypadColumns):

            if column.is_active:
                pressedKey = keypadLayout[rowIndex][columnIndex]

                # Return the row to its normal HIGH state.
                row.off()

                return pressedKey

        # No key was found in this row.
        # Return it to HIGH before checking the next row.
        row.off()

    return None


def waitForKey():
    """
    Wait until the user presses and releases one key.

    Returns the selected key as a string.
    """

    while True:
        pressedKey = scanKeypad()

        if pressedKey is not None:

            # Wait until the user releases the button.
            # This prevents one press from being counted many times.
            while scanKeypad() is not None:
                sleep(0.01)

            return pressedKey


def cleanupKeypad():
    """
    Close all GPIO keypad devices.
    """

    for row in keypadRows:
        row.close()

    for column in keypadColumns:
        column.close()