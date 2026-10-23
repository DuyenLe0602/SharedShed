# Smart Locker setup and recovery

Approval saves the lender's decision and the listing's blocked dates. It does
not mean the item is ready for pickup. Locker setup runs afterward; if it fails,
approval remains saved and the lender sees an incomplete setup state with a
**Retry locker setup** action. Borrowers are told to wait for confirmed drop-off.
Retries do not approve again or send duplicate approval notifications.

## Local implementation

- `assignLockerAndCreateDropoffPasscode` requires an approved Smart Locker
  reservation owned by the caller. It commits locker assignment, passcode creation,
  and the reservation link in one Firestore transaction.
- Recovery keeps an existing assignment only when its locker is still reserved
  for this reservation. An occupied, missing, or mismatched assignment requires
  manual investigation; setup never releases or substitutes it.
- A new assignment requires `status == available` and an explicitly null
  `currentReservationId`. No eligible locker returns `resource-exhausted`.
- Reservation reads/writes serialize concurrent calls. Existing valid codes retain
  their expiration. Explicit lender recovery replaces expired codes with one new
  code, valid immediately for 24 hours, and retires legacy duplicates.
- `completeLenderDropoff` atomically consumes the lender code, creates/reuses one
  borrower pickup code, and marks the reservation ready for pickup and locker
  occupied. Repeated confirmation never extends borrower access. Expired borrower
  pickup recovery/cancellation remains a separate feature.
- The client hides expired/future codes, removes displayed codes at expiration,
  and reconnects the passcode listener after successful recovery.
- Users receive curated messages. Unknown infrastructure failures become a service
  availability message; raw backend messages and document contents are not shown.

## Verification

From `frontend`: `npm test`, `npx tsc --noEmit`, and
`npm run test:integration`. Integration tests require Java, Firebase CLI, and the
locked dependencies installed in `frontend` and `functions`. The emulator command
uses `demo-sharedshed-deferred`, never the production project. From `functions`,
run `npm run build` to compile the callable entrypoints and transaction helper.

The emulator suite covers reviews/ratings/notifications, viewed-profile listings,
same-day approval, partial approval failure, concurrent setup/recovery/drop-off,
expired and duplicate codes, competing reservations, occupied/mismatched lockers,
authorization, and rollback after staged writes fail.

## Production work requiring approval

These local changes do not repair the observed production HTTP 500 response or
disabled billing. Billing and backend health must be addressed separately.
Do not reset reservation status or mark occupied/reserved lockers available to
work around setup errors. Check each locker and reservation against physical
inventory before any production reconciliation.

The deployed `issueDueInitialPasscodes` function was previously listed as ACTIVE;
it has not been removed or changed. Its current deployed source and Scheduler job
could not be verified because of production API/billing restrictions. Historical
commit `3121f91` shows these dependencies:

- Every 15 minutes it reads approved and ready-for-pickup Smart Locker reservations.
- It claims available lockers, updates reservation links/timestamps, and creates,
  expires, or cancels lender drop-off and borrower pickup codes.
- It uses Chicago calendar-date windows, including a fixed end-of-pickup-day
  expiration. That differs from this branch's rolling 24-hour codes; the historical
  implementation can replace or cancel those codes.

Before deployment, verify the live scheduler implementation and agree on one
timing policy. Retaining that historical writer alongside these callables can
invalidate the retry/expiration guarantees. Changing or disabling it requires
explicit approval after reviewing its consumers and existing reservations.

Deploy only the reviewed callable changes after approval. Avoid a blanket function
deployment: other pickup/return/retrieval handlers exist in production but are not
defined by this branch's locker setup/drop-off source. No function deletion is authorized.
Validate the deployed flow after backend recovery and any approved reconciliation.
