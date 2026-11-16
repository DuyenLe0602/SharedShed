# DEP1 — Set and Display Deposit Amount

Implemented locally on `feature/deposits`, based on Stripe commit `63fe931`.
DEP2 (collection) and DEP3 (refunds) are not changed by this work.

## Acceptance criteria

- Listing owners can set and edit an optional USD deposit. Blank means no deposit
  (`null`); zero is accepted and retained as zero. The existing maximum is $100,000.
- Accept decimal amounts with at most two decimal places. Reject negatives,
  non-finite values, scientific/hex notation in text input, excess precision and
  amounts above the maximum. Pasted invalid input is reported rather than silently
  stripped into a different amount. Input such as `.50` or `1.` is accepted.
- Listing creation rules and the trusted edit callable enforce the numeric range
  and whole-cent precision. Owner authorization remains enforced server-side;
  direct client edits to listing prices are denied, including from owners.
- Listing details display two decimal places, `No deposit` for null, and
  `Not recorded` for missing historical data. Borrowing/lending cards use the
  reservation's agreed deposit snapshot, never a later listing amount.
- Reservations capture the listing deposit atomically with the date request.
  Later listing edits do not modify existing reservation documents or agreed
  deposit snapshots. Legacy presentation snapshots retain recorded deposits.
  Owners, borrowers and other clients cannot rewrite those historical values.

## Permanent verification

- `cd frontend && npm test`: 65 passed, including 29 amount/form/listing-display
  cases and two additional borrowing/lending snapshot-display regressions.
- Full Firestore/Storage emulator integration suite: 156 passed, including 13 DEP1
  checks for publishing and actual photo uploads, exact/invalid amounts, owner
  permissions, persisted edits, historical reservation states, forged snapshots,
  and concurrent editing/request creation. Tests use the demo project only.
- Frontend and Functions TypeScript checks pass with `tsc --noEmit`.
- Functions lint and explicit lint of all modified frontend files pass.
- Repository-wide `npm run lint` still reports a pre-existing
  `react-hooks/set-state-in-effect` error in `frontend/app/admin/deposits.tsx:19`.
  That DEP3 admin screen is unchanged. No lint rule was disabled.

The usual integration emulator ports were already occupied. Validation used a
separate temporary Firebase configuration with unused loopback ports, the worktree's
rules, project `demo-sharedshed-deferred`, and Node.js 22.23.4. The existing manual
emulator session was not stopped or used as a test target. The equivalent command
when the configured test ports are free is `cd frontend && npm run test:integration`.

Older handoff/privacy tests were updated to seed already-paid emulator fixtures
required by the Stripe branch's existing payment rules. This does not simulate a
successful Checkout/webhook or validate DEP2/DEP3. The reservation-card test loader
also now accounts for that branch's existing Stripe-service import.

## Remaining boundaries

These are local changes. Updated Firestore rules and the `manageListing` callable
will require a separately approved release before their stricter validation is
active against production. No production data was changed or migrated; existing
historical amounts were not rounded, replaced or deleted.

This worktree remains on Expo SDK 57. Testing with the installed SDK 58 Expo Go
requires the separate SDK upgrade to be reconciled later. Checkout and refund
source, Function exports, payment state transitions, passcodes, schedules and
hardware integration are unchanged. Collection/refund security and recovery gaps
identified in the initial review belong to DEP2/DEP3 and remain outstanding.
