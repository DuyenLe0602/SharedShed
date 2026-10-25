# Test SharedShed with local Firebase emulators

Production is still the default. These commands explicitly select an isolated
`demo-sharedshed-local` Firebase app and connect Auth, Firestore, Storage and
Functions to local emulators. Nothing is deployed. No production data is copied.

## Prerequisites

- VS Code terminals in this repository; existing frontend/functions dependencies installed.
- Java 21+ and Firebase CLI (already available in the development environment).
- Node.js 22 for the Functions emulator. The `npm exec` command below runs the
  launcher under Node 22 without changing repository dependencies.
- An Expo Go version compatible with the repository's installed Expo SDK. This
  change does not upgrade or downgrade Expo or native dependencies.

Stop old emulator/Metro sessions before starting these commands. All local services
must be available; the launcher and app refuse readiness if any required service
is missing. They never fall back to production. Invalid mode/host configuration or
an in-place Firebase environment switch requires correction and a full app reload.

## Browser only, on your Mac

Terminal 1:

```sh
cd /Users/sileanaguardado/Desktop/SharedShed/frontend
npm exec --yes --package=node@22 -- npm run emulators
```

Wait for `LOCAL FIXTURES READY — demo-sharedshed-local`.

Terminal 2:

```sh
cd /Users/sileanaguardado/Desktop/SharedShed/frontend
npm run start:emulator -- --web
```

Use the Expo web URL printed in terminal 2. The Emulator UI is
http://127.0.0.1:4000. Do not run ordinary `npm start` for this test: that keeps the
production default unless explicit environment variables were supplied externally.
If Metro port 8081 is already occupied, accept another port or add `--port 8083`
to the Expo command. Use the new emulator-mode server's URL/QR code.

## Browser and Expo Go on your iPhone

Use the same trusted Wi-Fi on both devices. Find the Mac's Wi-Fi IPv4 address in
System Settings → Wi-Fi → Details → TCP/IP. `ipconfig getifaddr en0` is a convenient
terminal alternative when Wi-Fi uses `en0`.

Replace `192.168.1.42` below with that address in BOTH terminals. Do not use
`localhost`, `127.0.0.1`, `0.0.0.0`, a URL, or a port as the iPhone's host.

Terminal 1:

```sh
cd /Users/sileanaguardado/Desktop/SharedShed/frontend
npm exec --yes --package=node@22 -- npm run emulators -- --lan --host 192.168.1.42
```

Wait for `LOCAL FIXTURES READY`. Terminal 2:

```sh
cd /Users/sileanaguardado/Desktop/SharedShed/frontend
npm run start:emulator -- --emulator-host 192.168.1.42 --lan
```

Scan the QR code with the iPhone and open Expo Go. Press `w` in terminal 2 to open
the web app too. For web-only startup on this LAN setup, add `--web`.

Allow Expo Go local-network access on the iPhone and incoming local connections
for Node/Java on the Mac if prompted. Guest Wi-Fi isolation/VPN routing can prevent
reachability. A Metro tunnel does not tunnel Firebase emulator ports. The iPhone
must reach the Mac directly. The Emulator UI stays Mac-only at localhost:4000.
LAN mode exposes only the test services on your LAN; do not port-forward them.

## Confirm the environment before testing

The app must display a persistent yellow banner:

`LOCAL EMULATORS · demo-sharedshed-local · <selected host>`

The console must log `[Firebase] LOCAL EMULATORS: demo-sharedshed-local`.
If any service is missing, the app displays a connection error and blocks the
profile/auth/application screens until the connection is restored. A later outage
is detected by periodic checks; SDKs remain attached to the emulators throughout.
Firestore may queue local offline work, but nothing is redirected to production.

Browser DevTools network requests should use the selected local host:

| Service | Port |
| --- | --- |
| Auth | 9098 |
| Firestore | 8187 |
| Storage | 9299 |
| Functions | 5003 |
| Readiness hub | 4400 |
| Emulator UI, Mac only | 4000 |

Firestore/Functions request paths use `demo-sharedshed-local`; uploaded image URLs
use the local host and `demo-sharedshed-local.appspot.com` bucket. New test records
appear in the Emulator UI, not the production console. Do not use real accounts.

Readiness checks intentionally send unauthenticated probes that must receive
HTTP 403 (Firestore and Storage) and HTTP 401 (Functions). These specific probe
requests can appear as errors in DevTools/emulator logs. They do not publish
listings or change reservations. A permission error on an authenticated listing
write is a separate failure and should still be investigated.

The configuration is selected by the child Expo process using:
`EXPO_PUBLIC_FIREBASE_MODE=emulator` and
`EXPO_PUBLIC_FIREBASE_EMULATOR_HOST=<host>`. No `.env` file is created or modified.
Production Auth sessions and emulator Auth sessions use different API keys/projects.

## Fixtures and manual walkthrough

| Role | Email | Password |
| --- | --- | --- |
| Lender | lender@sharedshed.test | SharedShedLocal123! |
| Borrower | borrower@sharedshed.test | SharedShedLocal123! |

These are synthetic emulator-only accounts with completed profiles and reserved
usernames. Fixtures include a standard drill, large ladder, oversized bench,
local example photos, the enabled local v2 workflow gate and four lockers:
`locker_1` large; `locker_2`–`locker_4` standard. Sizes remain preliminary.

1. Sign in as lender and publish a listing with a photo and explicit locker fit.
   Confirm the new document and `lockerFit` in the Emulator UI.
2. Edit its details/photo and confirm persistence. Old photos remain retained.
3. Use a separate browser profile/incognito session or the iPhone as borrower.
   Browser tabs in the same profile share Firebase Auth sessions.
4. Request a standard item, then approve as lender. It must use Locker 2, 3 or 4
   and show immediate lender drop-off access. Large items use Locker 1 only.
5. Confirm lender drop-off, borrower pickup, borrower return and lender retrieval.
   Verify the corresponding access/states. Oversized items offer in-person only.
6. Exercise unavailable-capacity and retry behavior using additional local requests.

The seeder only creates missing fixture records. It does not overwrite existing
local reservations or occupied/reserved lockers. Emulator data is ephemeral: stopping
and restarting this launcher starts fresh local data. This never resets the existing
production lockers. The launcher compiles Functions and snapshots current rules into
an OS temporary directory, leaving tracked/generated `functions/lib` files intact.
Restart the emulator launcher after changing Functions or rules. No automatic
production migration, data import/export, or cleanup is performed.

Scheduled Cloud Scheduler delivery is not simulated by the emulator. Expiry,
renewal and cancellation policy are exercised by automated tests with controlled
clocks; ordinary manual handoffs and callables are available in the running stack.

## Automated verification

Run these sequentially, with manual emulator sessions stopped first:

```sh
cd /Users/sileanaguardado/Desktop/SharedShed/frontend
npm test
npx tsc --noEmit
npm run lint
npm exec --yes --package=node@22 -- npm run test:callables
npm exec --yes --package=node@22 -- npm run test:integration
```

`test:callables` uses the actual app Firebase initialization, real local Auth tokens,
the complete `createListing` service including photo upload and `lockerFit`, photo
editing via `manageListing`, and reservation approval/compatible assignment/code
creation. It also retains the full callable HTTP lifecycle test. Builds are isolated
in temporary directories. Tests do not depend on manually seeded production data.

`test:integration` retains the previous separate demo-project rules/lifecycle suites.
Unit tests cover default production selection, invalid/mixed configuration, all four
SDK bindings, native host selection, readiness failures and stale environment guards.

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

## Return to normal production-default development

Stop Expo and the emulators with Ctrl+C. Close the emulator web page / reload Expo
Go fully. If you manually set environment variables in your shell, clear them:

```sh
unset EXPO_PUBLIC_FIREBASE_MODE EXPO_PUBLIC_FIREBASE_EMULATOR_HOST
npm start -- --clear
```

Ordinary production mode has no emulator banner. The emulator launcher itself does
not change the parent shell environment, Git state, billing, IAM, deployed rules or
Functions. Do not use production to test the undeployed Smart Locker schema.
