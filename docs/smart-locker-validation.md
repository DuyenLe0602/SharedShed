# Smart Locker implementation validation — 2026-10-25

Final local software validation on `fix/timesequence`, based on `dc35094`.
Validation did not deploy Firebase, change production data/configuration, or modify hardware.

This report includes the final lifecycle, emulator and passcode security results.
Local emulator setup and browser/Expo Go instructions are
documented in [local Firebase emulators](local-firebase-emulators.md).

## Final verification

| Check | Result |
| --- | --- |
| Frontend service/UI unit regressions (`npm test`) | 34 passed, 0 failed |
| Firestore/Storage demo-emulator integration | 143 passed, 0 failed |
| Publishing/callable HTTP tests with Auth/Functions/Firestore/Storage emulators | 9 passed, 0 failed; Node 22.23.4 |
| Permanent repository tests | **186 passed, 0 failed** |
| External audit checks (temporary files, excluded from Git) | **18 passed, 0 failed** |
| Combined final validation | **204 passed, 0 failed** |
| Frontend TypeScript (`tsc --noEmit`) | Passed |
| Functions TypeScript build (`npm run build -- --outDir <temporary path>`) | Passed |
| Frontend lint (`npm run lint`) | Passed |
| Functions lint (`npm run lint`) | Passed |
| Expo web export | Passed, output outside repository |
| Git whitespace/diff check | Passed |
| Protected generated artifacts and Git references | Unchanged, SHA-256/reference comparison |

The integration suite covers the existing reviews, ratings, profile listings,
notifications, Listing Management and reservation compatibility tests plus size
allocation, immutable snapshots, fit edits/request races, role/rule enforcement,
concurrent setup/return/completion, expired access, one pickup renewal, final
cancellation with lender recovery, malformed deadlines, code collisions, scheduler
execution/gating, staged-write/notification failures and retained physical state.

The publishing/callable tests verify built callable discovery, real emulator-issued Firebase
Auth tokens, unauthorized rejection, concurrent retries, size-specific HTTP 429,
the full drop-off/pickup/return/retrieval flow, final access consumption and retry.
They do not simulate a Raspberry Pi or production Cloud Scheduler delivery.

Permanent security regressions verify that passcode reads require both the assigned
user UID and reservation participation. Lenders cannot read borrower codes or vice
versa; each user can read their own renewed/recovery codes, client writes remain
denied, and backend lifecycle operations still pass. The 18 external audit checks
are separate from the 186 tests retained in the repository.

Early development runs found an expired-next-code retry regression (fixed with
receipt validation), fixture isolation issues after restricting canonical IDs, and
UI/test harness imports. An initial isolated callable harness used an invalid
absolute Functions source path; relative temporary project paths corrected it.
The final checks above have no failures. No dependencies were upgraded.

## Changed implementation files

46 reviewed source, UI, security, test/tooling and documentation files follow.

| Status | File |
| --- | --- |
| New | [docs/local-firebase-emulators.md](../docs/local-firebase-emulators.md) |
| New | [docs/smart-locker-cutover.md](../docs/smart-locker-cutover.md) |
| New | [docs/smart-locker-lifecycle.md](../docs/smart-locker-lifecycle.md) |
| Modified | [docs/smart-locker-recovery.md](../docs/smart-locker-recovery.md) |
| New | [docs/smart-locker-validation.md](../docs/smart-locker-validation.md) |
| Modified | [firestore.rules](../firestore.rules) |
| Modified | [frontend/app/_layout.tsx](../frontend/app/_layout.tsx) |
| Modified | [frontend/app/item/[id].tsx](../frontend/app/item/[id].tsx) |
| Modified | [frontend/app/notifications.tsx](../frontend/app/notifications.tsx) |
| New | [frontend/components/FirebaseEnvironmentGate.tsx](../frontend/components/FirebaseEnvironmentGate.tsx) |
| Modified | [frontend/components/listings/ListingForm.tsx](../frontend/components/listings/ListingForm.tsx) |
| Modified | [frontend/components/reservations/BorrowingReservationCard.tsx](../frontend/components/reservations/BorrowingReservationCard.tsx) |
| Modified | [frontend/components/reservations/IncomingReservationCard.tsx](../frontend/components/reservations/IncomingReservationCard.tsx) |
| New | [frontend/components/reservations/LockerRecoveryActions.tsx](../frontend/components/reservations/LockerRecoveryActions.tsx) |
| New | [frontend/lib/firebase-emulator-config.json](../frontend/lib/firebase-emulator-config.json) |
| New | [frontend/lib/firebase-environment.ts](../frontend/lib/firebase-environment.ts) |
| Modified | [frontend/lib/firebase.ts](../frontend/lib/firebase.ts) |
| Modified | [frontend/package.json](../frontend/package.json) |
| New | [frontend/scripts/lib/local-firebase.cjs](../frontend/scripts/lib/local-firebase.cjs) |
| New | [frontend/scripts/lib/seed-local-firebase.cjs](../frontend/scripts/lib/seed-local-firebase.cjs) |
| New | [frontend/scripts/start-emulator-expo.cjs](../frontend/scripts/start-emulator-expo.cjs) |
| New | [frontend/scripts/start-local-firebase.cjs](../frontend/scripts/start-local-firebase.cjs) |
| New | [frontend/scripts/test-locker-callables.cjs](../frontend/scripts/test-locker-callables.cjs) |
| Modified | [frontend/services/listing-service.ts](../frontend/services/listing-service.ts) |
| Modified | [frontend/services/reservation-service.ts](../frontend/services/reservation-service.ts) |
| New | [frontend/tests/firebase-environment.test.cjs](../frontend/tests/firebase-environment.test.cjs) |
| New | [frontend/tests/helpers/locker-backend.cjs](../frontend/tests/helpers/locker-backend.cjs) |
| New | [frontend/tests/listing-fit.test.cjs](../frontend/tests/listing-fit.test.cjs) |
| Modified | [frontend/tests/listing-management.test.cjs](../frontend/tests/listing-management.test.cjs) |
| New | [frontend/tests/listing-publishing.test.cjs](../frontend/tests/listing-publishing.test.cjs) |
| New | [frontend/tests/locker-callables.test.cjs](../frontend/tests/locker-callables.test.cjs) |
| New | [frontend/tests/locker-lifecycle.test.cjs](../frontend/tests/locker-lifecycle.test.cjs) |
| Modified | [frontend/tests/locker-passcodes.test.cjs](../frontend/tests/locker-passcodes.test.cjs) |
| Modified | [frontend/tests/reservation-compatibility.test.cjs](../frontend/tests/reservation-compatibility.test.cjs) |
| Modified | [frontend/tests/reviews.test.cjs](../frontend/tests/reviews.test.cjs) |
| Modified | [frontend/types/listing.ts](../frontend/types/listing.ts) |
| Modified | [frontend/types/locker.ts](../frontend/types/locker.ts) |
| Modified | [frontend/types/notifications.ts](../frontend/types/notifications.ts) |
| Modified | [frontend/types/reservation.ts](../frontend/types/reservation.ts) |
| New | [functions/eslint.config.cjs](../functions/eslint.config.cjs) |
| Modified | [functions/package.json](../functions/package.json) |
| Modified | [functions/src/index.ts](../functions/src/index.ts) |
| Modified | [functions/src/listing-management.ts](../functions/src/listing-management.ts) |
| New | [functions/src/locker-config.ts](../functions/src/locker-config.ts) |
| New | [functions/src/locker-lifecycle.ts](../functions/src/locker-lifecycle.ts) |
| Modified | [functions/src/locker-setup.ts](../functions/src/locker-setup.ts) |

## Preserved pre-existing work

These four files were already dirty/untracked before this task. Their bytes remain
identical to the start-of-task manifest; all builds used temporary output directories:

- `functions/lib/index.js`
- `functions/lib/index.js.map`
- `functions/lib/listing-management.js`
- `functions/lib/listing-management.js.map`

Commits `7fa2114`, `1cc7a57`, `dc35094` are preserved. The original
`stash@{0}` and `refs/backups/sharedshed-stash-20261022` still point to the same
original stash commit. The four generated files are excluded from the approved
source commit and remain unchanged in the working tree.

## Remaining approval and verification boundaries

- This source is not active in production. Deployment, inventory metadata, rollout
  configuration and reconciliation require separate approval.
- Live reserved/occupied test records were not reset. Physical inspection must
  precede the reversible procedure in `smart-locker-cutover.md`.
- Ambiguous legacy calendar deadlines, unadopted `pickupWorkflows` records and
  unverifiable associations remain blocked for review; no original terms are
  invented and no legacy transactions are silently batch-enrolled by cron.
- Approximate dimensions/door clearances and device-to-relay mapping still require
  hardware verification. Raspberry Pi validation/evidence repairs remain separate.
- The user reported all 10 manual emulator checks passed, including publishing,
  editing, compatible assignment and passcode generation. Automated checks do not
  establish physical iPhone or production scheduler/notification behavior.
  Notifications here use the existing in-app
  Firestore system; this does not add FCM push delivery.
- The backend defaults off until all lifecycle handlers, scheduler, compatible
  clients and inventory are ready. The old deployed scheduler must not run beside
  the replacement rolling-window writer.

No substantial architecture change from the approved plan was needed. Cancelled
pickup retrieval additionally clears only its own listing date block after physical
retrieval confirmation, while preserving other bookings and cancellation history.
