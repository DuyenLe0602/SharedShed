"""Nonblocking buzzer controller for the SharedShed locker.

Call initializeBuzzer() at startup, updateBuzzer() frequently in the main
loop, and cleanupBuzzer() during shutdown. Patterns replace any active pattern.
"""

from time import monotonic
from gpiozero import Buzzer
from LockerConfig import BUZZER_PIN

_buzzer = None
_pattern = ()
_step = 0
_deadline = 0.0


def initializeBuzzer():
    """Initialize the buzzer in the off state (safe to call repeatedly)."""
    global _buzzer
    if _buzzer is None:
        _buzzer = Buzzer(BUZZER_PIN, initial_value=False)


def _start_pattern(durations):
    """Start alternating ON/OFF durations, beginning with ON."""
    global _pattern, _step, _deadline
    if _buzzer is None:
        raise RuntimeError("Call initializeBuzzer() before playing sounds")
    _buzzer.off()
    _pattern = tuple(durations)
    _step = 0
    _deadline = monotonic() + _pattern[0]
    _buzzer.on()


def shortBeep():
    """Play a 0.1-second keypress beep without blocking."""
    _start_pattern((0.1,))


def longBeep():
    """Play a 0.5-second access-granted beep without blocking."""
    _start_pattern((0.5,))


def errorBeep():
    """Play three short error beeps without blocking."""
    _start_pattern((0.15, 0.15, 0.15, 0.15, 0.15))


def updateBuzzer():
    """Advance a scheduled beep pattern; call frequently from the main loop."""
    global _pattern, _step, _deadline
    if _buzzer is None or not _pattern:
        return
    now = monotonic()
    while _pattern and now >= _deadline:
        _step += 1
        if _step >= len(_pattern):
            _buzzer.off()
            _pattern = ()
            return
        _deadline += _pattern[_step]
        if _step % 2 == 0:
            _buzzer.on()
        else:
            _buzzer.off()


def cleanupBuzzer():
    """Stop any sound and release the GPIO pin."""
    global _buzzer, _pattern, _step, _deadline
    _pattern = ()
    _step = 0
    _deadline = 0.0
    if _buzzer is not None:
        _buzzer.off()
        _buzzer.close()
        _buzzer = None
