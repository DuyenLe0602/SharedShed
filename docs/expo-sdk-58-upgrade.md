# Expo SDK 58 upgrade validation

Prepared 2026-11-13 on `feature/expo-sdk-58`, based on `origin/main` at
`d1910a5` (PR #17 merged). No Firebase deployment was performed.

## Scope

- Upgraded frontend dependencies and the frontend lockfile using Expo's SDK alignment.
- Updated the five tab icons to accept string colors from the broader SDK 58 Router color type.
- Separated listing and review buttons to prevent invalid nested HTML buttons and
  the resulting development overlay on web. The primary card action opens the
  listing; the separate reviews action still opens the owner profile.
- Retained the existing static web output, route structure, Firebase environment selection,
  Smart Locker workflow, listing management, and reviews implementation.
- Read the existing `fix/expo-sdk-upgrade` worktree without changing its files. Its
  uncommitted backend/rules work was not imported. Sixteen changed-file checksums
  were preserved and verified unchanged.
- No Functions, Firestore rules, hardware, production records, or other worktree files changed.

## Dependencies and migration review

| Package | Previous | Installed |
| --- | --- | --- |
| Expo | 57.0.25 | 58.0.25 |
| Expo Router | 57.0.23 | 58.0.31 |
| React / React DOM | 19.2.3 | 19.3.0 |
| React Native | 0.86.3 | 0.88.1 |
| Reanimated / Worklets | 4.5.1 / 0.10.1 | 4.7.1 / 0.13.0 |

Other Expo modules, gesture handler, screens, safe-area-context, React types, and
ESLint's Expo configuration were aligned using `expo install --fix`.
The unchanged Firebase `^12.16.0` range now resolves to 12.19.0 in the new lockfile.
The first alignment hit an npm peer-resolution conflict against the SDK 57 tree;
a clean install of the aligned manifest resolved it without forced peer overrides.

Reviewed the [official upgrade instructions](https://docs.expo.dev/workflow/upgrading-expo-sdk-walkthrough/),
[SDK 58 changelog](https://expo.dev/changelog/sdk-58), and
[Router migration guide](https://docs.expo.dev/router/migrate/sdk-57-to-58/).

All five tabs already declare their screens. The app uses complete hrefs, with
imperative navigation in callbacks/effects. No removed Router React Navigation
exports, custom navigation-state integrations, deprecated server flags, API routes,
root HTML navigation hooks, or static Head metadata need migration. Explicit
`web.output: "static"` remains unchanged, rather than adopting the new server default.
Async web route loading is exercised by the signed-in browser check. Native stack
headers are hidden. The emulator diagnostic screen still uses React Native's
SafeAreaView; notched Safari spacing requires its own web/device check.

## Validation

- `npm install`: completed with aligned dependencies.
- `npx expo install --fix`: completed.
- `npx expo-doctor`: 20/20 checks passed.
- `npx tsc --noEmit --incremental false`: passed.
- `npm run lint`: passed.
- `npm test`: 35 passed, including a new real React Native Web markup regression.
  That regression also rejects the original main-branch card markup when supplied
  in memory; no baseline source file was modified for the negative check.
- `node --test tests/pickup-assignment-client.test.cjs`: 9 passed.
- Headless Chrome web smoke: passed login, reviews/profile navigation, large-fit
  listing details, all five tabs, back navigation, persisted login after reload, and
  logout. No browser runtime exceptions or non-local network requests occurred.
  The logout notification diagnostic described below remains.
- Local static web export: passed.
- Local iOS Hermes bundle export: passed (not a signed native binary).
- Physical iPhone Expo Go smoke test: the app owner confirmed the SDK 58 app
  works as expected on their device.
- Isolated Firebase integration tests: 144 passed across reviews, listing management,
  locker lifecycle, and callable HTTP validation. Functions were compiled from
  unchanged TypeScript with the pinned Functions dependencies under Node 22.23.4.

Existing emulator ports were occupied. Validation used fresh random ports, a new
`demo-sdk58-*` project, and temporary emulator configuration in this worktree only.
The original configuration bytes are restored after each run. Browser network
access is restricted to localhost; no production endpoints are used. Minimal
security-test documents are cleared from this disposable database before seeding
browser fixtures. Existing emulator sessions and data are not used or stopped.
Local validation tooling, generated bundles, screenshots, and logs are ignored
under `frontend/.cache/sdk58-validation/`.

## Remaining checks and advisories

Frontend `npm audit` reports 12 advisories (8 moderate, 4 high, none critical),
including minimatch through Expo/tooling and grpc-js through Firebase. Some suggested
fixes downgrade Expo to SDK 52 or Firebase to v9; these were not applied. Tooling
also emits an ESLint 9 deprecation notice. During logout, the unchanged
notifications listener can log `permission-denied` before unmounting. The browser
returns to login successfully; this sign-out diagnostic is recorded separately
from functional navigation results. It did not occur during signed-in navigation.
A follow-up should bind that listener to authentication changes. The unchanged Functions dependency tree
reports 13 advisories (1 low, 9 moderate, 2 high, 1 critical); backend dependency
remediation is outside this frontend upgrade. No forced audit fixes were used.

## Physical iPhone testing

The app owner has completed the physical iPhone Expo Go smoke test successfully.
The steps below remain available for reproducing local testing.

Update to [Expo Go 58.x](https://apps.apple.com/us/app/expo-go/id982107779)
(the current App Store release is 58.0.5 and requires iOS 16.4+). SDK 57 bundles
need their matching development build once the device uses the SDK 58 Expo Go.
Keep the phone and Mac on the same Wi-Fi and allow local-network access.
Use Node 22.13+ for the combined emulator stack (22.23.4 was validated); SDK 58
also supports Node 24.3+ for frontend tooling. The system Node is 24.11.1.

For local-only Firebase testing, first coordinate ownership of the configured
emulator ports: they were already in use during this review. Do not restart another
worktree's emulators. Once a dedicated set is available and configured in this
worktree's `frontend/lib/firebase-emulator-config.json`, use two terminals from
this worktree's `frontend` directory:

```sh
npm run emulators -- --lan --host <MAC_LAN_IP>
npm run start:emulator -- --go --lan --port 8093 --emulator-host <MAC_LAN_IP>
```

The existing scripts seed synthetic local accounts and print their local-only
sign-in details. Scan the Expo QR code with the iPhone camera. The visible local
emulator banner must name the expected demo project. An invalid emulator binding
fails closed. Plain `npm start` retains the app's existing production Firebase
binding; it was not used for interactive testing in this upgrade.

Check login/logout, tab/back navigation, listing photos and editing, reviews, and
a complete local Smart Locker reservation/passcode lifecycle on the phone. Web
and JS bundle checks cannot prove native gestures, camera permissions, keyboard,
notch spacing, or physical hardware behavior.

Full Xcode is not installed on this Mac (only Command Line Tools), so no native
binary was built or signed. A custom development build remains an alternative
if native modules outside Expo Go are added later; that requires installing
expo-dev-client and arranging Xcode/device signing or an EAS build separately.
No cloud build was started.
