# Condition logs and disputes

Condition reports record item state before handoff and return. Disputes let the
reservation participants submit evidence for administrator review. These features
support both in-person and Smart Locker reservations.

## Condition reports

| Stage | Author | When used |
| --- | --- | --- |
| `before_handoff` | Lender | Before lending the item or showing initial locker drop-off controls |
| `before_return` | Borrower | Before starting the return |

Each report includes a condition rating, notes, and one to five photos. Ratings
are `excellent`, `good`, `fair`, or `damaged`. The reservation card links to the
report screen. Saving a report does not itself confirm a handoff.

Reports are stored at `reservations/{reservationId}/conditionLogs/{stage}`.
Photos are stored under `condition-logs/{uid}/{reservationId}/{stage}/` in Firebase
Storage. The stage document is the report for that reservation/stage; Firestore
rules prohibit updating or deleting it after creation.

## Participant disputes

One dispute is allowed per reservation. A participant supplies a reason, a
description of 10–2000 characters, and up to five optional evidence photos.
Reasons include damage, an item not working, missing parts, non-receipt,
non-return, and other issues.

The service accepts `checked_out`, `ready_to_return`, `ready_for_retrieval`, and
`completed` reservations, plus Smart Locker reservations at `ready_for_pickup`.
The reservation screens control when they expose the dispute action; service
eligibility alone does not guarantee a button at every stage.

The record is stored at `disputes/{reservationId}`. The normal implemented flow is:

1. A participant creates the dispute with status `open`.
2. The other participant responds once, with optional evidence. The response
   moves the record to `under_review`.
3. An administrator records a resolution and notes, moving it to `resolved`.

Evidence images use `dispute-evidence/{reservationId}/{uid}/` in Storage.
The response field `responseEvidenceUrls` contains Storage paths despite its name.
The admin detail view retrieves the related condition reports for comparison.

## Administrator access

The Profile screen shows Administration for accounts with the Firebase Auth
custom claim `admin: true`. A profile field alone does not grant access.
The backend checks that claim for `listAdminDisputes`, `getAdminDispute`, and
`resolveAdminDispute`. An administrator cannot resolve their own reservation dispute.

`functions/scripts/set-admin.cjs` is an account-management utility. It uses
Application Default Credentials, targets `sharedshed-a21bd`, and preserves other
custom claims when granting the admin claim. For an authorized account administrator,
from the repository root after installing Functions dependencies:

```sh
node functions/scripts/set-admin.cjs USER_UID
```

Replace `USER_UID` with the intended Firebase Auth user. This command changes that
account; it is not a local test fixture command. Refresh the user's sign-in/token
after changing claims. Do not use the production-targeted utility to seed emulators.

The queue lists up to 50 disputes with status `under_review`. Resolutions are
`no_action`, `full_refund`, `partial_refund`, or `deposit_deduction`, with notes
of 10–2000 characters. These are recorded decisions only: the function does not
charge, refund, or transfer money, and does not process a deposit.

## Verification

Use the [local Firebase guide](local-firebase-emulators.md) for an isolated
environment. Administrator checks require a separately configured emulator admin
account; the standard lender/borrower fixtures do not establish admin access.

1. Approve a reservation and save the lender's condition report with photos.
2. Complete pickup and save the borrower's condition report before return.
3. Create an eligible dispute; verify the other participant can view and respond.
4. Use a separate admin account to inspect both reports and the evidence, then
   record a resolution. Confirm participants see the result.
5. Verify unrelated users cannot access protected records, repeat report/dispute
   creation is rejected, and a participant-admin cannot resolve their own dispute.

Check matching Firestore/Storage rules and the three admin callables in the target
environment. The existing Functions `npm run deploy` script targets only
`manageListing`, so it does not publish the dispute functions. The manual checklist
above describes checks to perform, not a claim that the merged version passed them.
