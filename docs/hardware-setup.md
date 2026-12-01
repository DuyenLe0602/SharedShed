# Raspberry Pi setup

The controller in `hardware/main.py` connects the keypad, 20x4 LCD, buzzer, four
locker relays, camera, and Firebase evidence synchronization. Run it on the wired
Raspberry Pi; importing device modules can initialize hardware immediately.

## Dependencies and configuration

Use Python 3.10 or later for the source syntax. The imported external packages are
`gpiozero`, `RPLCD`, `picamera2`, and `firebase-admin`. Install them using the Pi's
supported OS/Python environment; Picamera2 depends on the Raspberry Pi camera
stack. No pinned Python requirements file or automated Pi installer is included.
Enable I2C and verify the camera and GPIO permissions on the actual device.

Check `hardware/LockerConfig.py` against the physical wiring before running:

| Device | Configuration |
| --- | --- |
| Keypad rows | GPIO 12, 16, 20, 21 |
| Keypad columns | GPIO 5, 6, 13, 19 |
| Locker relays 1–4 | GPIO 27, 22, 23, 24 |
| Buzzer | GPIO 17 |
| LCD | 20x4, I2C bus 1, address `0x27`, configured in `lcd.py` |
| Camera | CSI camera; `CAMERA_ENABLED` controls use |

The current relay implementation uses `active_high=True`, despite an older
active-LOW module comment. Verify that polarity against the relay board before
energizing locks. The controller limits normal unlock duration to five seconds.
The configured master-code constant is not used by the main controller's access
flow; do not assume it provides a recovery mechanism.

## Firebase connection

The Pi uses Firebase Admin SDK credentials, not the frontend user's login.
Store the credential file outside the repository and configure these environment
variables in the Pi's shell or service environment:

```sh
export SHAREDSHED_FIREBASE_CREDENTIALS=/secure/path/service-account.json
export SHAREDSHED_FIREBASE_STORAGE_BUCKET=your-project-bucket
```

Replace both values with the project's actual configuration. The credential must
have access to the intended Firestore database and Storage bucket. Keep credentials
out of Git and submission ZIPs. Frontend emulator settings do not configure the Pi.

## Startup modes

From the repository root on the Pi:

```sh
cd hardware
python3 main.py
```

This starts keypad, display, camera/evidence activity, and cloud verification,
but does not enable normal physical unlocking. It is not an offline mode:
verification and evidence handling can write to the configured Firebase project.

For supervised operation with verified wiring and test reservations:

```sh
python3 main.py --enable-unlock
```

For a separate sequential relay test:

```sh
python3 main.py --test-relays
```

The relay test energizes lockers 1–4 for one second each without a passcode.
It does not require `--enable-unlock`. Stop the controller with Ctrl+C to run cleanup.

## Access and handoff behavior

Enter a six-digit code; `*` removes a digit and `#` submits it. Verification checks
Firestore records for the code, reservation, locker, participant, stage, and expiry.
A successful authorization updates unlock-attempt metadata. It does not mark the
code used or advance the reservation; users still confirm handoffs in the app.

The controller supports lender drop-off, borrower pickup, borrower return, and
normal lender retrieval. The backend also supports retrieval after pickup
cancellation, but the Pi currently requires `ready_for_retrieval` for a retrieval
code. Do not assume the cancelled-reservation recovery path works on hardware.
See the [locker lifecycle](smart-locker-lifecycle.md).

## Evidence and local files

Run from `hardware/` consistently: camera and evidence directories are resolved
from the working directory. Local artifacts include:

- `cameraCaptures/` — captured JPEG images
- `evidenceQueue/` — pending/uploaded evidence manifests
- `eventLogs/locker_events.jsonl` — local event journal

Uploads store image files under `lockerEvidence/` in Storage and metadata in the
Firestore `lockerEvidence` collection. Failed transfers stay queued for retry.
Do not remove pending evidence as routine repository cleanup.

Keypad camera evidence is separate from the user-created before-handoff and
before-return condition reports. It does not prove a door opened or an item was
transferred. Verify GPIO operation, camera capture, cloud access, and the complete
handoff flow on the physical setup; software tests alone do not establish these.
