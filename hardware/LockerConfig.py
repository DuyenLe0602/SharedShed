"""
LockerConfig.py

This file stores all hardware configuration values for the
SharedShed locker system.

Every hardware module imports values from this file.
"""


# LCD CONFIGURATION
# I2C pins for the LCD
LCD_SDA_PIN = 2
LCD_SCL_PIN = 3


# KEYPAD CONFIGURATION
# Keypad row GPIO pins
KEYPAD_ROW_1_PIN = 12
KEYPAD_ROW_2_PIN = 16
KEYPAD_ROW_3_PIN = 20
KEYPAD_ROW_4_PIN = 21

KEYPAD_ROW_PINS = [
    KEYPAD_ROW_1_PIN,
    KEYPAD_ROW_2_PIN,
    KEYPAD_ROW_3_PIN,
    KEYPAD_ROW_4_PIN
]


# Keypad column GPIO pins
KEYPAD_COLUMN_1_PIN = 5
KEYPAD_COLUMN_2_PIN = 6
KEYPAD_COLUMN_3_PIN = 13
KEYPAD_COLUMN_4_PIN = 19

KEYPAD_COLUMN_PINS = [
    KEYPAD_COLUMN_1_PIN,
    KEYPAD_COLUMN_2_PIN,
    KEYPAD_COLUMN_3_PIN,
    KEYPAD_COLUMN_4_PIN
]


# RELAY CONFIGURATION
LOCK_1_RELAY_PIN = 27
LOCK_2_RELAY_PIN = 22
LOCK_3_RELAY_PIN = 23
LOCK_4_RELAY_PIN = 24


# BUZZER CONFIGURATION
BUZZER_PIN = 17


# CAMERA CONFIGURATION
# The Raspberry Pi camera connects through the CSI camera port.
CAMERA_ENABLED = True

# Folder used to temporarily store camera captures.
CAMERA_STORAGE_PATH = "cameraCaptures"

# Number of days camera files should be kept.
CAMERA_RETENTION_DAYS = 7


# SYSTEM SETTINGS
# Master code can open any locker.
MASTER_CODE = "987654"

# Time in seconds that the relay remains energized.
UNLOCK_TIME = 5
