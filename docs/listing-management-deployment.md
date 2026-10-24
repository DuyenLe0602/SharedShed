# Listing management deployment runbook

Prepared on `fix/timesequence`, based on `1cc7a57` and its parent `7fa2114`.
The approved controlled deployment completed on 2026-10-23. See the
[deployment report](listing-management-deployment-report-2026-10-23.md) for the
released versions, verification, and user-reported Expo Go validation. Further
deployments or rollback require approval.
Existing production documents and Storage objects were not modified during
deployment verification. No push, merge, or commit was performed during deployment.

## Read-only production verification

Checked on 2026-10-23 UTC (2026-10-22 in Chicago):

- Project: `sharedshed-a21bd`; Cloud Billing reports `billingEnabled: true`.
- Seven Functions are `ACTIVE`, using Node.js 22 in `us-central1`:
  `assignLockerAndCreateDropoffPasscode`, `completeLenderDropoff`,
  `completeBorrowerPickup`, `startBorrowerReturn`, `completeBorrowerReturn`,
  `completeLenderRetrieval`, and `issueDueInitialPasscodes`.
- `manageListing` was not deployed at the initial audit. The compiled local entrypoint exports it
  as a second-generation callable, alongside the two unchanged locker callables.
- The verified default bucket is `sharedshed-a21bd.firebasestorage.app`, in
  `US-CENTRAL1`, matching the app configuration and backend default bucket.
- The current runtime service account has the project Editor role. No IAM
  permissions were changed during this review.
- The Storage service agent initially lacked
  `roles/firebaserules.firestoreServiceAgent`. The user added it before approving
  deployment. Both this role and `roles/firebasestorage.serviceAgent` were
  verified before and after deployment. The new Storage rules need the added
  role to read listing documents. Keep it while those cross-service rules are
  deployed; any future IAM change requires separate approval.

The last-24-hour HTTP log sample contained 17 successful scheduler requests.
Locker assignment had two earlier billing-related HTTP 500s (2026-10-22 at
23:32 and 23:39 UTC) and two later HTTP 429s (2026-10-23 at 02:40 and 04:13 UTC).
Those request logs do not establish the cause of the 429s. Active deployment
state and scheduler success do not certify a successful physical locker handoff.
Do not reset lockers, invoke production transaction handlers, or replace the
existing locker backend to investigate these as part of this rollout.

The data audit found 20 available listings and 78 reservations; no reservation
referenced a missing listing. All listings lack `managementVersion` (supported
as version 0). Seven legacy listings have `pickupMethod: in_person` without
`lockerOnly`; 30 reservations lack `lockerId`; all 78 lack embedded listing
snapshots. No migration is needed or included. Missing descriptive history uses
the labelled compatibility fallback; agreed financial terms remain reservation
snapshots. None of these records were written by this investigation.

## Changes required before deployment

`firebase.json` now runs `npm --prefix "$RESOURCE_DIR" run build` before any
Functions deployment. A build failure stops the deployment. The hook was run
locally, and the resulting `manageListing` callable export was inspected without
calling it. `functions/package.json` narrows `npm run deploy` to
`functions:manageListing`; the runbook still uses an explicit project selector.
`lib/` remains generated runtime output. No Git tracking policy was changed.

Comparing against the actual live rules found permissions absent from the Git
baseline. The prepared rules preserve:

- Participant-filtered conversation list queries; unfiltered and unrelated-user
  queries remain denied.
- Immutable reservation condition-report documents, with existing participant,
  stage, role, field, and reservation-state restrictions.
- Existing condition-photo Storage permissions, separate from listing photos.
- Legacy in-person listing policy and reservation updates without `lockerId`.

The listing management restrictions remain enforced: owner-only callable writes,
optimistic versions, atomic history snapshots and edits, availability checks for
requests, guarded tombstones, and retained published photos. Review, rating,
notification, and passcode rules from `7fa2114` remain intact. In particular,
participant-scoped passcode reads from that commit are retained; code creation
and updates remain backend-only. No listing action writes reservations, reviews,
notifications, lockers, or passcodes. The new callable can only create private
legacy listing references and update its owner's listing.

The local source does not contain every deployed Function. Never use a blanket
`firebase deploy`, `firebase deploy --only functions`, or `--force` for this
rollout. In particular, keep the existing scheduler and pickup/return/retrieval
handlers deployed and unchanged.

## Local verification

From the repository root:

```sh
npm --prefix functions run build
npm --prefix frontend test
npm --prefix frontend run test:integration
```

From `frontend`:

```sh
./node_modules/.bin/tsc --noEmit
CI=1 EXPO_NO_TELEMETRY=1 npm run lint
```

Integration fixtures are restricted to localhost Firestore/Storage emulators
and `demo-sharedshed-deferred`. Coverage includes reservation states, owner
authorization, races, stale versions, failures, historical details and prices,
Storage protection, reviews/notifications, and concurrent Smart Locker recovery.
Additional cases cover the live chat/condition-report permissions and legacy
listing/reservation shapes. No production handler invocation is used as a test.

Preparation results: Functions build and callable-export inspection passed;
frontend TypeScript and lint passed; unit tests passed 26/26; the final emulator
suite passed 120/120. An earlier emulator run hit a transaction-lock timeout in
the existing concurrent locker-setup test; the full unchanged rerun passed.
The locker implementation and concurrency assertions were not relaxed. Local
checks ran on Node.js 24.11.1; deployment remains configured for Node.js 22.
The deployed callable now runs on Node.js 22; startup and its authentication
boundary were verified there. On 2026-10-23, the user confirmed Listing Management
works as intended in Expo Go; see the deployment report for verification scope.

## Deployment order — only after approval

Before deployment, preserve the reviewed source and refresh the read-only live
function/rule inventory to check for changes since this audit. Keep the live
rule snapshots in a durable operator backup location. The snapshots currently
reside outside Git at:

`/private/tmp/sharedshed-controlled-deploy-kcg_205q/`

That folder includes `firestore-before.rules`, `storage-before.rules`, their
release metadata, `functions-before.json`, and `rollback.firebase.json`.
The baseline releases were:

- Firestore: `4f5a7319-b839-436f-bdef-f7c9f4f501e3`
- Storage: `f62c62e1-4934-4770-a16f-bfb08340ca81`

Run each command from the repository root and stop if any stage fails:

```sh
firebase deploy --project sharedshed-a21bd --config firebase.json --only firestore:rules
firebase deploy --project sharedshed-a21bd --config firebase.json --only storage
firebase deploy --project sharedshed-a21bd --config firebase.json --only functions:manageListing
```

Deploying rules first makes historical reads and snapshot-bearing requests
compatible before owner actions can change listing data. Wait for rules to
propagate and verify their active releases before enabling the callable. The
Storage stage may prompt to grant the cross-service role described above; no
billing change is needed. The final stage automatically builds TypeScript and
deploys only `manageListing` in the default `us-central1` region. It must not
update or delete any of the seven existing Functions.

Read-only checks afterward:

```sh
firebase functions:list --project sharedshed-a21bd
firebase functions:log --project sharedshed-a21bd --only manageListing
```

Verify all seven original Functions remain active with unchanged update times,
the new callable is active, the correct rules are released, and Storage has the
cross-service permission. A successful deployment is not a completed product
test. Separately authorize a controlled Expo test with designated test listings
and accounts: edit/reload to confirm persistence, pause/request rejection,
restore/request creation, pending/active deletion denial, and a no-transaction
soft deletion. Check both reservation tabs, profile reviews/listings, chat,
condition reports, notifications, and a supervised locker handoff. Do not use
existing users' physical transactions as fixtures.

## Rollback — only after approval

The safest containment after activation is to remove only the new callable,
leaving the compatible security rules and all historical data in place:

```sh
firebase functions:delete manageListing --region us-central1 --project sharedshed-a21bd
```

`manageListing` was absent before this rollout, so this returns its availability
to the baseline. Allow in-flight calls to finish, then inspect their outcomes.
Owner actions will report service unavailability; existing reservations and
locker Functions continue using their existing paths. Do not run another
Functions deployment until the rollback decision is resolved: the source still
exports the callable and would recreate it if selected again.

If deployment stopped before enabling the callable and read-only inspection
confirms **no listing management writes or new snapshot-bearing requests**, the
exact earlier rules can also be restored with:

```sh
firebase deploy --project sharedshed-a21bd --config /private/tmp/sharedshed-controlled-deploy-kcg_205q/rollback.firebase.json --only firestore:rules
firebase deploy --project sharedshed-a21bd --config /private/tmp/sharedshed-controlled-deploy-kcg_205q/rollback.firebase.json --only storage
```

After owner mutations or new snapshot-bearing requests, do **not** blindly
restore the older rules or `7fa2114` rules. They lack historical snapshot access
and the new request field; their more permissive listing/photo writes also fail
to protect new tombstones and retained history. Keep the compatible rules and
fix forward, or review a separate rollback ruleset that preserves those data
shapes and protections. Do not delete snapshots, reverse edits/tombstones,
remove photos, restore reservation records, or release lockers automatically.
Code/rules rollback does not undo completed data mutations. Any data repair
requires a separate, record-specific plan and approval.

Keep the Storage cross-service IAM role while the deployed Storage rules use
Firestore lookups. Removing it would break affected uploads. Only consider
revoking that added binding after a separately approved, compatible Storage
rules rollback has propagated. Preserve the original Storage service-agent role.

## Remaining limits

- The cross-service Storage role and the new-function deployment are verified.
  The user has confirmed Listing Management works as intended in Expo Go.
- The recent locker 429s require separate review before claiming Smart Locker
  production health. No scheduler or hardware behavior was altered here.
- Published and abandoned listing uploads are retained intentionally. There is
  no cleanup scheduler or Storage reclamation job in this release.
- Large legacy edits needing more than 400 new historical references fail
  safely; unresolved dates, financial states, or locker references block deletion.

References: [Firebase predeploy hooks](https://firebase.google.com/docs/cli#predeploy_and_postdeploy_hooks),
[selective Functions deployments](https://firebase.google.com/docs/functions/manage-functions#deploy_functions),
and [Storage rules using Firestore](https://firebase.google.com/docs/storage/security/rules-conditions#enhance_with_cloud_firestore).
