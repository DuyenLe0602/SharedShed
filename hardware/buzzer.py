from time import sleep

from gpiozero import Buzzer

from LockerConfig import BUZZER_PIN


# Create the buzzer object.
buzzer = Buzzer(BUZZER_PIN)


def shortBeep():
    """
    Play one short beep.
    Used when a key is pressed.
    """

    buzzer.on()
    sleep(0.1)
    buzzer.off()


def longBeep():
    """
    Play one long beep.
    Used when access is granted.
    """

    buzzer.on()
    sleep(0.5)
    buzzer.off()


def errorBeep():
    """
    Play three short beeps.
    Used when an incorrect passcode is entered.
    """

    for _ in range(3):
        buzzer.on()
        sleep(0.15)

        buzzer.off()
        sleep(0.15)


def cleanupBuzzer():
    """
    Turn the buzzer off before exiting.
    """

    buzzer.off()
    buzzer.close()