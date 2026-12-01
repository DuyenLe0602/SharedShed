# Test SharedShed with local Firebase emulators

The local stack runs Auth, Firestore, Storage, and Functions in the isolated
`demo-sharedshed-terms` project. Nothing is deployed and no hosted data is copied.
The name remains in the shared emulator configuration; the stack runs the full
application, not only Terms.

## Prerequisites

- Node.js 22 (22.13 or later within that major version), npm, Java 21+, and Firebase CLI.
- Locked dependencies installed in both `frontend/` and `functions/`.
- An Expo Go installation compatible with SDK 58 for phone testing.

From the repository root:

```sh
npm ci --prefix frontend
npm ci --prefix functions
```

The launchers were developed for macOS. They stage a temporary Functions build,
create a directory symlink, and spawn Firebase/Expo executables. Windows launcher
compatibility has not been verified in this documentation update; command lookup
and symlink permissions may need attention. Personal machine paths are not required.

## Browser only

Open two terminals at the repository root. Terminal 1:

```sh
cd frontend
npm run emulators
```

Wait for `LOCAL FIXTURES READY — demo-sharedshed-terms`. Terminal 2:

```sh
cd frontend
npm run start:emulator -- --web
```

Use the Expo URL printed in terminal 2. The Emulator UI is
http://127.0.0.1:14000. The emulator launcher refuses occupied ports. Stop your
previous local session before starting another; do not stop unrelated processes.

## Browser and Expo Go on a phone

Use the same trusted Wi-Fi for the computer and phone. Find the computer's LAN
IPv4 address (`ipconfig` on Windows; Wi-Fi network settings on macOS).
Replace `192.168.1.42` below with that address.

Terminal 1, from the repository root:

```sh
cd frontend
npm run setup:emulator -- --host 192.168.1.42
npm run emulators -- --lan --host 192.168.1.42
```

Setup writes `EXPO_PUBLIC_FIREBASE_MODE=emulator` and the selected host into
ignored `frontend/.env.local`, preserving unrelated settings. Rerun setup if
the computer's address changes. Some script messages still refer to a Mac;
the host must be an IPv4 address assigned to the computer running the emulators.

After fixtures are ready, terminal 2:

```sh
cd frontend
npm run start:emulator -- --lan --port 18081 --emulator-host 192.168.1.42
```

Fully close the previous Expo Go session and scan the new QR code. Allow local
network access if prompted. Do not use `localhost` as the phone's emulator host:
that points to the phone itself.

A Metro tunnel does not tunnel Firebase ports. The phone must reach the computer
directly; guest Wi-Fi isolation, VPN routing, or firewall settings can prevent this.
The readiness hub can be checked at `http://192.168.1.42:14400/emulators`.
The Emulator UI remains local to the computer.

## Confirm the environment

The app must show the yellow banner:

`LOCAL EMULATORS · demo-sharedshed-terms · <selected host>`

The console must log `[Firebase] LOCAL EMULATORS: demo-sharedshed-terms`.
Missing services block readiness; the app does not fall back to the hosted project.

Ports are defined in `frontend/lib/firebase-emulator-config.json`:

| Service | Port |
| --- | --- |
| Auth | 18098 |
| Firestore | 18187 |
| Storage | 19299 |
| Functions | 15003 |
| Readiness hub | 14400 |
| Emulator UI | 14000 |
| Eventarc | 19300 |
| Tasks | 19499 |
| Logging | 14500 |
| Firestore WebSocket | 19150 |

Unauthenticated readiness probes intentionally receive HTTP 403 from Firestore
and Storage and HTTP 401 from Functions. Those probe errors are expected;
authenticated application permission errors still need investigation.

## Fixtures and manual walkthrough

| Role | Email | Password |
| --- | --- | --- |
| Lender | lender@sharedshed.test | SharedShedLocal123! |
| Borrower | borrower@sharedshed.test | SharedShedLocal123! |

These are synthetic local accounts. Fixtures include standard, large, and
oversized listings, example photos, an enabled v2 workflow gate, and four lockers:
`locker_1` large; `locker_2`–`locker_4` standard.

1. Sign in as lender and accept current Terms if required. Publish a listing with
   photos and explicit locker fit.
2. Use a separate browser profile/incognito session or phone as borrower.
   Tabs in one browser profile share authentication.
3. Request dates and approve as lender. Standard items use Locker 2, 3, or 4;
   large items use Locker 1. Oversized items use in-person pickup.
4. Save the lender's before-handoff condition report. Complete the lender
   drop-off, borrower pickup, borrower before-return report, return drop-off,
   and lender retrieval confirmations.
5. Check unavailable capacity, expired/missing access recovery, and photo upload.
6. Follow the [condition log/dispute checklist](condition-logs-and-disputes.md)
   and [Terms checklist](terms-expo-go-testing.md) for those features.

Emulators simulate the backend, not the physical locker. App confirmations during
local tests do not establish that the Pi or locks work.

## Local data and source changes

The launcher exports data on clean Ctrl+C to
`frontend/.cache/local-firebase-data/demo-sharedshed-terms` and imports that
export next time. Wait for export completion. An abrupt termination may lose
changes since the last export.

The seeder preserves existing local accounts, acceptance, reservations, and locker
assignments. Restarting is not a database reset. No hosted data is modified.

Functions compile into an OS temporary directory, and current rules are copied
there. Restart the emulator launcher after changing Functions or rules.
Cloud Scheduler delivery is not simulated; expiry tests use controlled clocks.

## Automated verification

From `frontend/`, with manual emulator sessions stopped:

```sh
npm test
npx tsc --noEmit
npm run lint
npm run test:callables
npm run test:integration
npm run test:terms:rules
```

The callable runner uses the shared configured demo project. The separate
integration suite uses `demo-sharedshed-deferred`; the Terms runner uses its
own isolated test configuration. Do not change these to the hosted project.

The historical results below describe the October implementation, including its
old project name and environment. They are retained unchanged and are not results
for the current merged checkout.

### Verification completed locally — 2026-10-25

| Check | Result |
| --- | --- |
| Unit tests | 34 passed |
| Existing reviews/Listing Management/rules/lifecycle integration suite | 143 passed |
| Complete publishing and real callable HTTP suite | 9 passed |
| Permanent repository tests | **186 passed, 0 failed** (34 unit + 143 integration + 9 publishing/callable) |
| External audit checks, excluded from Git | **18 passed, 0 failed** |
| Combined final validation | **204 passed, 0 failed** |
| Frontend and Functions TypeScript/lint | Passed |
| Isolated Functions compilation | Passed; repository build outputs untouched |
| Emulator-mode and production-default web exports | Passed; temporary output directories |
| Headless Chrome | Local readiness, seeded login, photo publishing, outage blocking and recovery passed |
| Mac LAN address | All four service probes, synthetic login, authorized listing read and photo download passed |
| Stopped-emulator startup | Expo launcher refused to start, with an explicit no-fallback error |

The publishing suite uploads photos through the actual app service, persists all
three `lockerFit` choices, edits through `manageListing`, approves standard/large
reservations, verifies compatible lockers and immediate 24-hour codes, and checks
that retries/re-seeding preserve assignments. Browser Firebase traffic stayed on
local emulator ports. Expected health-probe denials and an existing nested-button
React web warning were observed; the unrelated listing-card UI was not changed.

The permanent integration tests include the final passcode read-security fix:
assigned-user ownership and reservation participation are both required. Cross-role
reads are denied, own renewed/recovery codes remain readable, and backend lifecycle
operations pass. Temporary external audit files are not part of the repository suites.

Physical iPhone/Expo Go testing is still required. These checks do not establish
production IAM, deployed-rule compatibility, index requirements, Cloud Scheduler
delivery or Raspberry Pi operation. No production rules, data, IAM or Functions
were changed. The original commits, stash/backup reference and all four previously
reviewed `functions/lib` files remained unchanged. Task-owned servers were stopped;
the pre-existing Expo server was left untouched.

Implementation scope: Firebase initialization/environment resolution and the root
readiness/banner component; shared emulator configuration; temporary-build and
fixture helpers; emulator/Expo launchers and package scripts; publishing/environment
regressions and the existing callable test project's configuration. The lifecycle
documentation links here. No production deployment configuration was changed.

## Return to hosted-project development

Stop Expo and the emulators. If setup was used, remove the two
`EXPO_PUBLIC_FIREBASE_MODE` and `EXPO_PUBLIC_FIREBASE_EMULATOR_HOST` entries
from `frontend/.env.local`, preserving unrelated settings. Also remove any
overrides in other local environment files.

If those variables were set in your terminal, clear them too.

PowerShell:

```powershell
Remove-Item Env:EXPO_PUBLIC_FIREBASE_MODE -ErrorAction SilentlyContinue
Remove-Item Env:EXPO_PUBLIC_FIREBASE_EMULATOR_HOST -ErrorAction SilentlyContinue
```

macOS/Linux shell:

```sh
unset EXPO_PUBLIC_FIREBASE_MODE EXPO_PUBLIC_FIREBASE_EMULATOR_HOST
```

From `frontend/`, restart with `npm start -- --clear` and fully reload the app.
With no overrides, the app selects `sharedshed-a21bd` and has no emulator banner.
Actions then use the hosted environment; local tests do not verify its deployed
rules, Functions, configuration, or data.
