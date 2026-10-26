# Smart Locker controlled cutover and reversible test-data reconciliation

This is a review runbook, not authorization to execute it. No production writes,
deployments, scheduler changes, or cleanup were performed during implementation.
Project: `sharedshed-a21bd`; region: `us-central1`; Node.js runtime: 22.

## Source review before replacement

The previous read-only audit downloaded the actual deployed source archives for
all seven locker functions. Assignment commits before code creation; return
allocation has the same gap; pickup/return/retrieval have separate reads and
batches without uniform concurrency receipts. The deployed drop-off adds a
`pickupWorkflows` record but its expiry processor is not deployed. The active
`issueDueInitialPasscodes` uses calendar dates and can replace rolling codes.

The replacement preserves the six public callable names/roles and normal status
sequence, but moves their state changes to shared transactions. New behavior is
size restriction, safe recovery, deterministic notifications and cancelled pickup
retrieval support. The scheduler identity is retained, its conflicting algorithm
is replaced, and the unfinished extra processor is not exported. Archived source
fingerprints are recorded below for review; old implementations are not copied
back as executable duplicate writers.

## Deployment approval checklist and order

1. Re-read live inventory, workflow/code metadata and function/job versions. Capture
   the currently deployed source artifacts, rules, scheduler schedule/retries, IAM,
   runtime settings and secure affected-record backups. Verify app client versions.
2. Confirm fit policy, physical dimensions, canonical-to-relay mapping, and approved
   inventory metadata changes. Keep new allocations disabled during cutover.
3. Deploy reviewed additive Firestore rules/indexes and backward-compatible
   `manageListing` fit validation. Storage rules/images do not change. Coordinate
   client availability: old Smart Locker request payloads lack required snapshots.
4. In an approved maintenance window prevent competing old lifecycle actions.
   The old functions do not honor the new rollout gate: a missing gate alone cannot
   quiesce them. Replace the existing scheduler writer and deploy the six lifecycle
   callables plus recovery while the new gate remains disabled. Stop on any failed
   step; do not enable a mixed deployment. Retain valid access/history for recovery.
5. Build current source using the existing Firebase predeploy hook. Deploy only
   explicitly named functions, preserve region/runtime and inspect generated deploy
   targets. Never use a blanket function deployment or accept function deletion.
6. Release compatible frontend; verify real authentication, curated capacity errors,
   existing reservation cards, reviews/ratings, notifications and Listing Management.
7. Apply only separately approved inventory/adoption changes. Set the rollout gate
   only after all handlers, scheduler and clients are compatible. Use isolated,
   explicitly approved test transactions for full lifecycle verification.
8. Monitor setup failure reasons, duplicate-active-code checks, stale workflows,
   notifications, job latency/backlog and physical handoffs.

Function targets for the reviewed coordinated change:
`assignLockerAndCreateDropoffPasscode`, `completeLenderDropoff`,
`completeBorrowerPickup`, `startBorrowerReturn`, `completeBorrowerReturn`,
`completeLenderRetrieval`, `recoverLockerAccess`, `issueDueInitialPasscodes`.
`manageListing` needs only the backward-compatible fit validation deployment.
There is no new Storage rule deployment or broad IAM/billing change.

Do not enable this branch's backend by simply deploying assignment alone. Do not
silently disable/delete the existing job or deploy the old undeployed expiry
processor next to it. The existing `functions` npm deploy script remains narrowly
scoped to `manageListing`; it is not the coordinated locker deployment command.

## Separate test-data cleanup plan

User identifies the four currently linked transactions as development/test data.
That does not establish physical emptiness or authorize a reset.

Prepare a dry-run manifest for each canonical locker containing:
- exact reservation, locker, code and workflow references and document update times;
- physical inspection/owner confirmation, current handoff stage, item location;
- proposed cancellation/recovery action, access invalidations, and after-state;
- secure before-images and an operation ID; exclude credentials from Git/logs.

After explicit approval and physical inspection:
1. Quiesce all relevant writers, including any old scheduler/handlers. Re-read and
   compare every manifest version. Abort if an association, status or version moved.
2. If an item is present, complete controlled retrieval first. If it is checked out,
   preserve borrowing/return obligations. Never clear these based on dates alone.
3. For confirmed empty disposable transactions, use a scoped transaction to safely
   cancel/resolve them, invalidate outstanding access, close workflow obligations,
   and clear only their own matching locker associations. Preserve all documents,
   agreed terms, listing history, photos, reviews and notifications.
4. Keep listing availability ranges consistent with the specific resolution;
   remove only the relevant test reservation's block, never other reservations.
5. Apply the separately reviewed locker size/dimension metadata without overwriting
   occupancy fields. Verify both sides of each association and retain an audit log.

Rollback is conditional. Restore only fields changed by this operation after
checking there has been no subsequent assignment or physical event. Never overwrite
new user activity. Never reactivate used/expired/cancelled codes; issue fresh access
through an authorized recovery path. If state has progressed, reconcile it instead
of replaying a before-image. No automatic reset/cleanup script is included.

## Backend/rules rollback

Keep a known compatible release that reads v2 workflows. If problems arise, disable
new mutations under an approved maintenance procedure, preserve participant reads
and recovery obligations, inspect affected physical state, and redeploy compatible
handlers selectively. Do not restore the old calendar writer alongside v2 codes or
roll back the entire database. Do not deploy rules that reject already-created v2
records. No automatic production rollback is authorized.

## Audited deployed archive SHA-256 fingerprints

- `assignLockerAndCreateDropoffPasscode.zip`: `b8b62920e0b7d11c1ffe866fa24f3f67488df6ce2a65115a104932096e542eeb`
- `completeLenderDropoff.zip`: `b8b62920e0b7d11c1ffe866fa24f3f67488df6ce2a65115a104932096e542eeb`
- `completeBorrowerPickup.zip`: `12bd4ee31f7d28adfafaac1326c27b21917810916256e9870fbd9fed4b8f9761`
- `startBorrowerReturn.zip`: `12bd4ee31f7d28adfafaac1326c27b21917810916256e9870fbd9fed4b8f9761`
- `completeBorrowerReturn.zip`: `12bd4ee31f7d28adfafaac1326c27b21917810916256e9870fbd9fed4b8f9761`
- `completeLenderRetrieval.zip`: `12bd4ee31f7d28adfafaac1326c27b21917810916256e9870fbd9fed4b8f9761`
- `issueDueInitialPasscodes.zip`: `2983c6db1ee350d875830ab5822d5f6c52d2bfcb0a15138f7e243691a1c2541f`
