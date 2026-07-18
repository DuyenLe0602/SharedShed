"""
relay.py

This file controls the four relays for the four locker doors.

Each relay is connected to one solenoid lock.

The relays are active LOW:
    LOW  = relay ON
    HIGH = relay OFF
"""


# Import OutputDevice from the gpiozero library.
# OutputDevice is used to control GPIO output pins.
from gpiozero import OutputDevice


# Import sleep from Python's time library.
# sleep allows the program to wait for a certain number of seconds.
from time import sleep


# Import the relay pin numbers and unlock time
# from our LockerConfig.py file.
from LockerConfig import (
    LOCK_1_RELAY_PIN,
    LOCK_2_RELAY_PIN,
    LOCK_3_RELAY_PIN,
    LOCK_4_RELAY_PIN,
    UNLOCK_TIME
)



# CREATE RELAY OBJECTS
# Create the relay object for locker 1.
lock1Relay = OutputDevice(
    pin=LOCK_1_RELAY_PIN,

    # False means this relay is active LOW.
    # relay.on() will send a LOW signal.
    active_high=False,

    # False means the relay starts OFF.
    initial_value=False
)


# Create the relay object for locker 2.
lock2Relay = OutputDevice(
    pin=LOCK_2_RELAY_PIN,
    active_high=False,
    initial_value=False
)


# Create the relay object for locker 3.
lock3Relay = OutputDevice(
    pin=LOCK_3_RELAY_PIN,
    active_high=False,
    initial_value=False
)


# Create the relay object for locker 4.
lock4Relay = OutputDevice(
    pin=LOCK_4_RELAY_PIN,
    active_high=False,
    initial_value=False
)


# STORE THE RELAYS
# Store all four relay objects in a dictionary.
# A dictionary connects a key to a value.
# In this dictionary: the key is the locker number, the value is the relay object
lockerRelays = {
    1: lock1Relay,
    2: lock2Relay,
    3: lock3Relay,
    4: lock4Relay
}


# GET RELAY
# This function returns the relay belonging to a locker.
def getRelay(lockerNumber):

    # Check whether the locker number is valid.
    if lockerNumber not in lockerRelays:

        # Stop the function if the number is not 1, 2, 3, or 4.
        raise ValueError(
            "Invalid locker number. Enter 1, 2, 3, or 4."
        )

    # Return the relay object for the selected locker.
    return lockerRelays[lockerNumber]


# UNLOCK ONE LOCKER
# This function temporarily unlocks one locker.
# lockerNumber tells the function which locker to unlock.
# unlockTime uses the default value from LockerConfig.py.
# A different time can also be passed into the function.
def unlockLocker(lockerNumber, unlockTime=UNLOCK_TIME):

    # Make sure the unlock time is greater than zero.
    if unlockTime <= 0:
        raise ValueError(
            "Unlock time must be greater than zero."
        )

    # Get the relay connected to the selected locker.
    selectedRelay = getRelay(lockerNumber)

    # Print a message in the terminal.
    print("Unlocking locker", lockerNumber)

    # Use try and finally to make sure the relay turns off.
    try:

        # Turn on the selected relay.
        selectedRelay.on()

        # Keep the relay on for the specified number of seconds.
        sleep(unlockTime)

    finally:

        # Turn the relay off after the waiting time.
        selectedRelay.off()

    # Print a message after the relay has turned off.
    print("Locker", lockerNumber, "relay is OFF.")


# TURN ONE RELAY ON
# This function turns one relay on without a timer.
# for hardware testing.
def turnRelayOn(lockerNumber):

    # Get the relay for the selected locker.
    selectedRelay = getRelay(lockerNumber)

    # Turn the selected relay on.
    selectedRelay.on()

    # Print a confirmation message.
    print("Locker", lockerNumber, "relay is ON.")



# TURN ONE RELAY OFF
# This function turns one relay off.
def turnRelayOff(lockerNumber):

    # Get the relay for the selected locker.
    selectedRelay = getRelay(lockerNumber)

    # Turn the selected relay off.
    selectedRelay.off()

    # Print a confirmation message.
    print("Locker", lockerNumber, "relay is OFF.")


# TURN ALL RELAYS OFF
# This function turns off all four locker relays.
def turnAllRelaysOff():

    # Go through each locker number in the dictionary.
    for lockerNumber in lockerRelays:

        # Get the relay for the current locker number.
        selectedRelay = lockerRelays[lockerNumber]

        # Turn the current relay off.
        selectedRelay.off()

    # Print a confirmation message.
    print("All locker relays are OFF.")


# CLEAN UP RELAYS
# This function releases all relay GPIO pins.
# It should be called when the complete locker program stops.
def cleanupRelays():

    # Make sure every relay is off before releasing the pins.
    turnAllRelaysOff()

    # Go through all four relay objects.
    for lockerNumber in lockerRelays:

        # Get the current relay.
        selectedRelay = lockerRelays[lockerNumber]

        # Release the GPIO pin used by the current relay.
        selectedRelay.close()

    # Print a confirmation message.
    print("All relay GPIO pins have been released.")