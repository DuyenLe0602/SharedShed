# Size-aware Smart Locker lifecycle

This guide describes the implementation in the repository. It does not establish
which Functions, rules, or inventory configuration are currently deployed.
Listing Management, image retention, agreed transaction terms, reviews, and
ratings are described separately in the feature guides.

## Eligibility and inventory

Listings add optional `lockerFit`: `standard`, `large`, or `oversized`. New forms
require a choice. `lockerOnly` keeps its existing meaning; oversized items must
have `lockerOnly == false` and can only use in-person pickup. Legacy missing fit
is unknown, not standard. New Smart Locker requests save `lockerFitSnapshot` and
rules require it to match the listing read by the reservation transaction.

Canonical IDs and preliminary W/H/D in inches:

| ID | Class | W | H | D |
| --- | --- | --- | --- | --- |
| locker_1 | large | 13.3 | 39.3 | 18 |
| locker_2 | standard | 13.3 | 15.7 | 18 |
| locker_3 | standard | 13.3 | 15.4 | 18 |
| locker_4 | standard | 13.3 | 15.4 | 18 |

Use the smallest standard compartment for the standard fit declaration. Verify
internal dimensions, door clearance, packaging, and accessories with hardware.
Dimensions are informational, not automatic item measurements.

New allocations require a canonical ID, matching `sizeClass`,
`configurationVersion: 2`, `status: available`, `currentReservationId: null`, and
`currentUserUid: null`. Standard never falls back to large. Missing/inconsistent
configuration is distinguished from genuinely exhausted compatible capacity.
Neither the callables nor scheduler seed or repair inventory.

The optional inventory fields `dimensionsInches` and `dimensionsVerified` record
physical verification. Existing assigned lockers may omit new configuration fields;
recovery still requires the exact reservation, state, user, canonical identity, and
any known fit to match. Inconsistencies never trigger automatic reassignment.

## Backend contract

The six existing callable names and response fields are retained. They now share
`locker-lifecycle.ts` transactions, plus `recoverLockerAccess` for explicit recovery
and owner fit confirmation. All require Firebase Auth, role authorization, and the
correct reservation stage. Physical handoffs require explicit authorized app
confirmation. The Raspberry Pi validates passcodes directly against Firestore and
controls relays locally; these callables do not remotely actuate the locks.

The reservation UI requires a lender before-handoff condition report before
showing the initial drop-off controls, and a borrower before-return report before
starting the return. See [condition logs and disputes](condition-logs-and-disputes.md).

`lockerConfiguration/current` is backend-only. Missing, disabled, or non-v2
configuration blocks locker mutations; the scheduler no-ops. Activation requires
`{ enabled: true, policyVersion: 2 }` after the entire controlled cutover. A client
cannot enable this gate. It is not a production migration script.

`lockerWorkflows/{reservationId}` is backend-only and stores version 2, current
stage, locker ID, active code ID, generation, next action time, pickup deadlines,
renewal count, and completion receipts. A code ID must not be placed in public
reservation recovery metadata. Explicit legacy fit confirmation is stored here and
as `reservation.lockerFitConfirmed`; it never rewrites `lockerFitSnapshot`.

Approval remains separate from locker readiness. Setup atomically assigns the
locker, creates access, and links the workflow/reservation. A capacity or service
failure leaves approval intact for retry. Return allocation uses the immutable fit,
not today's listing. No compatible return capacity leaves the item checked out.

Completion transactions consume access, create any next-stage access, and update
all matching records together. Completion receipts handle lost responses without
modifying a locker subsequently assigned to someone else. A repeated drop-off or
return confirmation cannot report valid next-stage access after that access expired.

Only explicit pickup/retrieval confirmation releases a matched locker. Expiration,
return dates, retry actions, and configuration changes never release one.

## Rolling deadlines and recovery

Every newly issued stage starts immediately with a rolling 24-hour deadline.
Reusing a valid code preserves its expiry. A fresh numeric code is never reused
from an existing document, including expired/used/cancelled history.

Borrower pickup has a fixed 48-hour maximum from first issuance. At hour 24, one
replacement expires at the original hour 48 deadline and notifies the borrower.
A delayed worker gives only the remaining time. At/after hour 48 it skips renewal,
cancels borrowing, keeps the locker occupied, creates lender retrieval access, and
notifies both parties. The reservation exposes
`lockerRecoveryState: lender_retrieval_required`. Retrieval clears the obligation,
releases the matching locker, and leaves the borrowing status cancelled. It does
not unlock completed-transaction reviews. Only after this retrieval does the backend
remove that cancelled reservation's listing date block, preserving other bookings.

Other stage expirations retire access and flag review, without releasing anything.
Authorized explicit recovery creates access for the same association. It does not
claim an item was deposited/collected. No fees, calendar scheduling, or automatic
cancellation of a borrowed/overdue item are introduced.

`issueDueInitialPasscodes` retains the deployed function/job identity, changes to a
five-minute due-work processor, and never applies Chicago calendar-date deadlines.
It processes at most 100 due workflows per tick; delayed/duplicate calls serialize
with manual operations. There is no second expiry scheduler export.

Notifications use deterministic event IDs and are written in the same transaction
as their transition. Existing notification subscriptions/read updates still work;
new locker notification types can only be created by the backend. Logging contains
operation, reservation ID and safe error codes/reasons, never passcodes/tokens.

## Legacy handling and limits

- Existing reads and historical listing fallbacks remain available.
- Owner confirmation is required before a new allocation for an unsized legacy
  reservation. A listing edit does not retroactively establish agreed fit.
- Existing consistent lender/return/retrieval associations can recover access
  without moving a physical item.
- Pickup deadlines can be adopted only from one unambiguous, exact rolling
  24-hour legacy code. Calendar-window codes, multiple historical pickup codes,
  or an existing unadopted `pickupWorkflows` record require manual review.
- Legacy reservations without a v2 workflow are not silently enrolled by cron.
  A reviewed reconciliation/adoption step is required before claiming comprehensive
  expiration coverage for existing production transactions.
- New Smart Locker request payloads require fit snapshots. Older clients may need
  updating; old listing edit payloads preserve an existing fit value.
- Listing deletion remains blocked by occupied/reserved associations and active
  access, including cancelled borrowing with unresolved lender retrieval.

## Local verification

Install the already-locked frontend/functions dependencies. Use Node.js 22 for the
Functions transport test (the deployment engine remains Node 22).

- `cd frontend && npm test`
- `cd frontend && npx tsc --noEmit && npm run lint`
- `cd functions && npx tsc --noEmit && npm run lint`
- `cd frontend && npm run test:integration`
- `cd frontend && npm run test:callables`

The integration suite runs real source helpers/callable wrappers against local
Firestore/Storage. The callable suite additionally compiles to an isolated temporary
source directory and starts local Auth/Functions/Firestore/Storage, exercising real
HTTP authentication, concurrency, errors, and the complete four-handoff flow.
The integration suite uses `demo-sharedshed-deferred`; the callable/publishing suite
uses the project in `frontend/lib/firebase-emulator-config.json` (currently
`demo-sharedshed-terms`), never the production project. See
[local emulator instructions](local-firebase-emulators.md) for browser and Expo Go testing.
The isolated build
does not overwrite repository-generated files under `functions/lib`.
Run ordinary `npm run build` only when intentionally refreshing repository artifacts;
Firebase's existing predeploy build remains unchanged.

## Raspberry Pi integration

`hardware/main.py` connects keypad entry, Firebase passcode verification, timed
relay control, camera capture, and queued evidence uploads. Verification checks
the passcode, reservation, locker, assigned participant, stage, validity window,
and unlock-attempt limits. It does not consume the code or confirm the handoff.

The verifier supports the four normal stages. Its lender-retrieval check expects
`ready_for_retrieval`; it does not currently accept the backend's cancelled-pickup
retrieval state. That recovery path needs separate hardware verification and
alignment before assuming a recovery code can physically open the locker.

Physical unlocking requires `--enable-unlock`; relay testing is a separate mode.
There is no door-sensor confirmation in this controller. See
[Raspberry Pi setup](hardware-setup.md) for configuration and operating details.
