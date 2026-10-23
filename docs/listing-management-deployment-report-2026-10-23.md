# Listing Management controlled deployment — 2026-10-23

Project: `sharedshed-a21bd`. Branch: `fix/timesequence`, HEAD `1cc7a57`.
Deployed after explicit user approval in the requested order. Times below are
America/Chicago (CDT, UTC−05:00).

| Step | Completed | Deployed resource | Result |
| --- | --- | --- | --- |
| 1 | 00:07:27 | Firestore rules | Compiled and released successfully |
| 2 | 00:08:48 | Storage rules | Compiled and released successfully |
| 3 | 00:12:27 | `manageListing`, `us-central1` | Active, second generation, Node.js 22 |

Released Firestore ruleset:
`5c420821-563b-44bb-af72-ec22c7222993`.
Released Storage ruleset:
`cc5f25db-aef8-4c1e-9161-1be38c401114`.
Both were read back and matched the reviewed local files byte for byte.

The Functions TypeScript build passed, its compiled callable export was checked,
and the automatic predeploy build also passed. Only `functions:manageListing`
was selected. The seven original Functions remained active with their exact
predeployment update timestamps: locker assignment, lender drop-off, borrower
pickup, borrower return start/completion, lender retrieval, and the existing
passcode scheduler. No blanket Functions deployment was run.

## Verification performed without changing user records

- Both project IAM roles were confirmed on
  `service-401740285234@gcp-sa-firebasestorage.iam.gserviceaccount.com`:
  `roles/firebasestorage.serviceAgent` and
  `roles/firebaserules.firestoreServiceAgent`. The role grant was made by the
  user before deployment; no additional IAM grant was performed during review.
- The default bucket remains `sharedshed-a21bd.firebasestorage.app`.
- One existing listing image, profile image, and condition photo was read through
  its existing Firebase download URL; all returned successful HTTP 206 responses.
  These checks establish download availability, not authenticated upload behavior.
- `manageListing` is `ACTIVE` with runtime `nodejs22` in `us-central1`.
  Its Cloud Run service reports `CONDITION_SUCCEEDED`, with no reconciliation
  pending.
- A callable-format, unauthenticated `inspect` request returned the expected
  HTTP 401 / `UNAUTHENTICATED`. The handler rejects it before reading or writing
  listing data. No authenticated owner mutation was invoked in production.
- The final startup/runtime log sample contained eight entries, the expected
  401 request, and no server-error entries. No deployment command failed.

The deployment CLI warned that the installed `firebase-functions` SDK is older
than the latest version. This did not block deployment. No SDK upgrade or other
dependency change was included.

## Production data integrity

All 297 pre-existing documents were compared with Firestore's retained
historical versions from `2026-10-23T05:06:33.178Z`, before any deployment.
Canonicalized fields plus create/update metadata matched exactly:

| Collection | Documents checked |
| --- | ---: |
| Listings | 20 |
| Reservations | 78 |
| Reviews | 8 |
| Lockers | 4 |
| Passcodes | 28 |
| User profiles, including stored ratings | 17 |
| Notifications | 137 |
| Condition reports | 5 |

No documents were added, removed, or changed in the before/after inventory.
All 45 Storage objects retained identical name, generation, metageneration, and
size fingerprints; none were added, removed, or changed.

The first comparison hashed raw REST JSON and incorrectly flagged reordered
object fields. Verification paused while this was investigated. A read-only
historical comparison with sorted map keys confirmed matching document contents
and version metadata. No production repair or rollback was performed.

## Expo Go follow-up and verification scope

On 2026-10-23, the user reported completing Expo Go testing and confirmed that
Listing Management works as intended. This is user-reported validation; the
deployment automation did not perform authenticated mutations against existing
production listings or reservations.

The released source previously passed 26 unit tests, 120 emulator integration
tests, frontend TypeScript and lint, and Functions build. The integration suite
covered edits, availability changes, reservation restrictions, concurrent
requests, failures, legacy records, reviews/notifications, images, chat,
condition reports, and Smart Locker recovery. Released rule equality ties that
coverage to the deployed files. It does not establish authenticated live client
behavior or a complete production transaction.

To respect the instruction not to edit/delete existing production listings or
reservations, this deployment did not perform live edits, visibility changes,
deletions, new requests, reviews, notifications, uploads, or locker handoffs.
The following handoff checks are retained as regression guidance, using
designated test listings/accounts:

1. Edit details and add a photo, save, then reopen the listing to verify persisted
   data. Confirm original approved transaction terms remain unchanged.
2. Remove availability, verify public browsing excludes the listing and new
   borrowing is rejected, then make it available again. Existing transactions
   must remain visible in both reservation tabs.
3. Verify pending requests block deletion with the decline-request explanation;
   approved/active transactions must block deletion and offer availability
   removal. Test confirmed soft deletion only on a designated eligible listing.
4. Verify viewed-profile listings/reviews/ratings, review notifications, chat,
   condition reports/photos, profile uploads, and historical image access.
5. Verify Smart Locker behavior in a supervised test. The previously observed
   assignment HTTP 429s remain a separate issue; no locker reset, reassignment,
   scheduler change, or hardware test was attempted here.

The user's follow-up confirms the Listing Management functionality. Separate
hardware testing and resolution of the earlier locker 429s are not inferred from
that confirmation.

## Backups and rollback

Predeployment rules, release metadata, function inventory, protected document
fingerprints, image metadata fingerprints, command logs, and verification results
are saved locally outside Git:

`/private/tmp/sharedshed-controlled-deploy-kcg_205q/`

The predeployment ruleset IDs were
`4f5a7319-b839-436f-bdef-f7c9f4f501e3` (Firestore) and
`f62c62e1-4934-4770-a16f-bfb08340ca81` (Storage).
Keep the local evidence in a durable operator backup before temporary-directory
cleanup. Do not commit document inventories or logs to the repository.

No rollback was performed. Follow the [deployment runbook](listing-management-deployment.md)
and review current data compatibility before any rollback. Once users invoke
owner actions, keep the snapshot/tombstone-aware rules and cross-service IAM
grant. Removing only the new callable can contain owner mutations without
replacing unrelated Functions; it does not reverse earlier mutations.

Commits `7fa2114` and `1cc7a57`, the original stash, and its backup reference
remain intact. No Git commit, push, merge, branch reset, or unrelated source
change was performed during deployment. Generated Functions output remains
uncommitted; rebuilding reproduced the reviewed content.
