# Listing management

Owners can open **Profile → Manage Listings**, including listings currently
removed from availability. The same controls appear on their item detail screen.

- **Edit Listing** reuses the publish form for details, price, photos, pickup
  requirements, and owner-blocked dates. Reservation date blocks cannot be
  removed or overwritten by this form. New blocked dates cannot overlap requests
  or unresolved transactions. Editing does not change listing visibility.
- **Remove from Availability / Make Available** changes `available` ↔ `paused`.
  Legacy hidden statuses can also be made available. This never changes a
  reservation, payment, locker assignment, passcode, or reservation date block.
  Paused listings disappear from browsing and public profile listing results;
  existing transactions remain accessible in Reservations.
- **Delete Listing** first checks eligibility, then displays an explicit
  confirmation, then checks eligibility again transactionally. It creates a
  permanent `deleted` tombstone rather than removing the Firestore document.
  Deleted listings cannot be edited, restored, or requested again.

Pending requests must be declined in Reservations before deletion. Approved,
borrowed, pickup, return, retrieval, unknown, and unresolved financial states block
deletion. Cancelled/completed history is retained, but any lingering locker
reference or active access code still blocks deletion. Unmatched date blocks and
unverifiable locker assignments require manual review. No locker is reset or
released by listing management. Owners are offered removal from availability
while resolving these transactions.

## Transaction terms and authorization

Requests for listings marked by the deployed backend with
`reservationSnapshotVersion: 1` include immutable `listingSnapshot` details plus
the existing price and deposit snapshots. Unmarked legacy listings retain the
`7fa2114` request payload so current rules continue accepting requests during
rollout. Owner approval/decline also retains that working payload; updated rules
identify the changed date block without requiring a new marker field.
Before editing a legacy listing, the backend saves missing details in private `reservationListingSnapshots/{reservationId}` documents in the
same transaction as the edit. Reservation cards use request-time snapshots when
present. Legacy reference records are explicitly labelled as information saved before a later edit, not as
proof of original agreed descriptive terms. Live listing fallback is similarly
labelled; financial terms always come from the reservation itself. Reservation
documents themselves remain unchanged by owner management. Legacy price/deposit snapshots take precedence over current listing
prices; historical descriptive details can only be recovered from the listing
state available before its first managed edit.

Snapshot records can only be read by reservation participants and written by the
trusted backend. To stay within the transaction write budget, edits requiring
more than 400 new legacy snapshot documents fail safely with a support message;
no partial edit or partial snapshot commit is allowed.

`manageListing` authenticates owners, validates all fields, and checks an optimistic
`managementVersion`. A stale edit must be reopened rather than overwriting a
newer edit or visibility change. Backend mutations and new reservations both
read/write the listing, so concurrent requests retry against its latest state.
Firestore rules also require availability before and after a request, its matching
date block, accurate pricing, and unmodified listing snapshot details.

Direct client owner edits, visibility changes, and deletions are denied. The only
remaining client owner listing write is the exact date-block transition associated
with approving/declining a pending reservation. It is validated against the matching
reservation's transition in the same transaction, including for paused listings.

## Photos and failures

Editing adds photos under unique filenames in `listings/<owner>/<listing>/`.
Existing gallery URLs can be retained; new URLs must belong to that listing in
the configured bucket. Published listing photos cannot be overwritten or deleted
by clients. Uploading into a deleted listing is denied.

All prior and uploaded photos are retained, including removed gallery photos and
photos uploaded before a save failure. This deliberately prioritizes historical
references and ambiguous network outcomes over reclaiming Storage. Unused uploads
may therefore remain; any future reclamation requires a separate, reviewed
reference check. Failed publication uploads remain removable while no listing
document exists. No image cleanup job, scheduler, expiry sweep, or old stash
automation is included.

Validation/Storage failures keep the listing unchanged. Firestore failures roll
back listing updates and historical snapshots together. A network timeout after
commit may have succeeded: reload the listing before retrying. Version checks
prevent a stale retry from overwriting committed changes. UI messages are selected
from recognized error codes/reasons rather than displaying backend traces.

## Verification and activation

From `frontend`, run `npm test`, `npm run test:integration`, `npx tsc --noEmit`,
and `npm run lint`. From `functions`, run `npm run build`. Integration uses only
the local Firestore/Storage emulators and `demo-sharedshed-deferred`; no production
fixtures or records are written. Tests exercise actual callable/service code and
security rules, including the existing reviews and Smart Locker regression suite.

See [the deployment runbook](listing-management-deployment.md) for the current
readiness findings, deployment commands, prerequisites, and rollback procedure.

The reviewed rules and `manageListing` were deployed with approval on 2026-10-23.
The user subsequently confirmed Listing Management works as intended in Expo Go.
See the [deployment report](listing-management-deployment-report-2026-10-23.md)
for released versions, verification evidence, and the user testing follow-up.

For future approved rollouts, deploy **only** `manageListing` and the reviewed
Firestore/Storage rules. Deploy the rules before enabling the callable: successful owner mutations mark
listings as snapshot-capable. Requests for those marked listings require the new
snapshot-aware rules. Unmarked legacy requests keep working before deployment. Verify the default Storage bucket and authorize
the Storage rules' Firestore access when prompted by Firebase. No new composite
index or billing change is introduced by this code. Existing backend health and
billing prerequisites still apply.

The local app Firebase configuration has not been redirected to production or to
emulators by this work. Automated tests configure their own isolated demo clients.
For interactive emulator testing, use an explicitly configured development client
against the demo project rather than production accounts/data.

No data migration is included. Existing
deployed pickup/return/retrieval handlers and the old passcode scheduler must not
be removed by a blanket Functions deployment. See [Smart Locker recovery](smart-locker-recovery.md).

## Compatibility regression investigation

Comparison against `7fa2114` identified two introduced failures:

1. Both reservation cards changed from `useListing` to a snapshot hook that
   treated a denied optional `reservationListingSnapshots` read as a fatal error.
   Both cards then returned an error-only view, hiding all otherwise-readable
   reservation data. The replacement subscription treats history as optional,
   exposes a clear compatibility notice, and keeps the full reservation UI even
   if neither item source is available. Missing titles/photos are placeholders;
   missing financial snapshots are “Not recorded”, never inferred from prices now.
2. The new owner actions call `manageListing`, but its absent deployment returned
   a callable `not-found`. The client incorrectly reported a missing listing
   document. Document retrieval and form prepopulation are separate Firestore
   reads. The backend now tags a genuinely missing document with
   `reason: listing_missing`; an untagged callable 404 reports management service
   unavailability. An incomplete/mismatched acknowledgement cannot report success.
   Save preflights the service/document/version before uploading any new photos.

A read-only production audit during investigation found 20 available listings,
78 reservations without embedded snapshots, no missing referenced listing, and
no mismatched listing ID fields. Seventeen listings were referenced by multiple
reservations; that is normal booking history, not an identity collision. None of
these listing records had `managementVersion`, which is supported as version 0.
The deployed function inventory did not include `manageListing`; active Firestore
rules lacked both snapshot fields and the historical snapshot collection rule.
No production documents or rules were changed by the audit.

Listing read services now always use the Firestore document ID after spreading
cached fields; a stale or missing cached `listingId` cannot redirect an owner
operation. `useListing` also scopes state to its requested ID, clears stale errors,
and catches subscription setup failures. These are defensive fixes; actual live
ID mismatches were not observed.

Automated compatibility coverage includes real card rendering under failures,
old/new/malformed snapshots, separate bookings of one listing, canonical IDs,
missing deployment versus missing document, persisted saves, and an emulator run
with the exact `7fa2114` security rules. The baseline-rules test changes rules only
on localhost in the demo project and restores the current rules afterward.

Deployment and user-reported Expo Go validation are complete. Future regression
checks should verify Borrowing/Lending compatibility and owner mutations in an
emulator before any approved deployment. A request racing a price change can be
rejected by rules before SDK retry: the client asks the user to reload and confirm
the current terms instead of automatically accepting a changed price.
