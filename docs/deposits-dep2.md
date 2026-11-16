# DEP2 — Collect Security Deposit (local release candidate)

Worktree: `SharedShed-deposits`; branch: `feature/deposits`; base: `63fe931`.
No Firebase deployment, production data/configuration change, live Stripe request,
commit or push is part of this work. DEP3 refund functions and their HTTP helper
remain unchanged. A refundable deposit is a captured charge, not a card authorization hold.

## Current acceptance status

**Core collection, signed webhook reconciliation and the receipt link passed local
verification. Receipt email delivery remains unverified.** The existing Stripe
Sandbox payment captured **$53.01 USD**: **$3.00 rental + $50.01 refundable deposit**.
Its original signed Checkout completion event was forwarded once to the recovered
local Functions endpoint and returned HTTP 200. Firebase records show
`paymentStatus: paid`, `depositStatus: held`, the original attempt/Stripe
associations, exactly one payment confirmation and one private receipt record.
The two earlier history entries remain intact.

The saved `paymentReceipts/{attemptId}.receiptUrl` returned HTTP 200 and displayed
$53.01. It matches the expanded PaymentIntent's Charge receipt URL; a direct
lookup of that same Charge returns a different usable receipt-link token. Receipt
validation checks payment identifiers, captured amount, currency, status and link
usability rather than character-for-character URL equality across retrieval paths.

Stripe CLI and Sandbox credentials/return URL are configured privately. Secret
values, receipt URLs, real payment identifiers, recovery helpers and backups stay
outside the commit. No new payment or webhook replay was performed during the
pre-commit fix. The recovered 22-document environment is preserved, its temporary
listener is stopped, and its Functions Stripe network guard remains closed.
**No production Firebase deployment or production data/configuration change has
occurred. DEP3 has not been started by this work.**

Automated tests use a fake Stripe gateway or disabled Stripe credentials and
isolated Firebase emulators. The actual Sandbox verification above is separate
evidence; receipt email delivery has not been attempted. The configured test
recipient uses a reserved `.test` address, so manual sending to an inbox the tester
controls is still needed for email acceptance.

## Collection behavior and data contract

- USD cents are parsed exactly from immutable `ratePerDaySnapshot` and
  `depositSnapshot`, with inclusive calendar-day pricing. Null explicitly means
  no deposit; missing, non-finite or excess-precision snapshots fail closed.
  Unsupported Stripe totals are rejected rather than changed. Daily price/deposit
  maximums remain $10,000/$100,000; supported totals are 50–99,999,999 cents.
- Client reservations must start `pending` with `paymentStatus: not_required`.
  Financial fields and all financial history are backend-owned. Reservation
  status and payment status remain separate.
- Borrower-only Checkout preserves existing approval prerequisites. It cannot
  approve a reservation, bypass Phase 1, assign a locker or alter agreed terms.
  Rental and deposit are separate line items in one card payment. Capture is
  automatic; adaptive currency pricing, automatic taxes and promotional codes are
  disabled so the immutable USD total cannot change in Checkout. API reads/writes are pinned to `2025-06-30.basil`.
- Each attempt is saved before Stripe is called. Its UUID idempotency key,
  request parameters, expiry, email, pricing and metadata remain stable across
  concurrent calls, lost responses and database failures. Stripe API calls occur
  outside retrying Firestore transactions.
- After a create/replayed create, the backend retrieves the current Session:
  cached creation responses do not establish current payability. Browser back/
  cancel reuses the same open Session. A locally elapsed timer never authorizes
  replacement. Only a Stripe-confirmed expired Session can have a successor.
- An unknown create at least 23 hours old is held for reconciliation; it is never
  replayed beyond Stripe's documented >=24-hour idempotency retention. A legacy
  unknown lock with no Session ID is also held. Known legacy Session IDs can be
  adopted and verified without creating another Session. Do not clear these
  holds, remove attempt pointers or reset payment fields to force another charge.
- Raw signed snapshot webhook events are verified with a five-minute signature
  tolerance. The backend also retrieves Session and PaymentIntent/Charge from
  Stripe and checks test mode, project/reservation/attempt metadata, currency,
  captured amount and immutable expected total. Client success URLs cannot mark
  payment successful. Temporary failures return HTTP 500 for redelivery.
- Event IDs are deduplicated; one confirmation history entry exists per attempt.
  Older expiration/failure events cannot downgrade newer or paid attempts, and a
  delayed open response cannot clear processing/review holds. Verification
  mismatches create a visible review item and cannot grant pickup access.
- Successful verification writes `paymentStatus: paid`, `depositStatus: held`
  (or `not_required` for zero deposit), integer amounts, Session/PaymentIntent/
  Charge references, verification version and timestamp. `ownerEarningsCents`
  records rental accounting only; this feature does not pay out to owners.
- New `expireCheckoutOnReservationCancellation` closes an open Session after a
  reservation becomes cancelled/declined, with durable trigger retries. It does
  not refund. A payment that wins a cancellation race is recorded with
  `paymentReviewRequired: true`, cannot authorize pickup, and needs DEP3/manual
  financial resolution. Unknown/unrecoverable attempts remain blocked for review.
- Smart Locker pickup and borrower pickup-code recovery require backend-owned
  paid state, a PaymentIntent reference and no payment-review hold. PIN reads
  enforce the same proof and assigned-participant privacy. The scheduler can
  renew/cancel unpaid pickup internally without returning a PIN. Borrower
  recovery after the final deadline cannot return the lender's retrieval PIN.
  Return/retrieval safety is preserved; no occupied locker is cleared by payment.

Collections under each reservation:

| Path | Contents / client access |
| --- | --- |
| `paymentAttempts/{attemptId}` | Immutable request/idempotency/pricing + operational state; backend only |
| `paymentHistory/{entryId}` | Sanitized activity, amounts, payment/deposit states and Stripe references; participants may read |
| `paymentReceipts/{attemptId}` | Receipt URL and references; borrower may read, lender may not |
| top-level `stripeWebhookEvents/{eventId}` | Deduplication metadata; backend only |

All client writes to these paths are denied. No raw webhook bodies, secret keys,
card data, Checkout URLs or email addresses are placed in public history. Checkout
URLs remain private to the attempt and are returned only to the borrower.
A Stripe receipt URL is private to the borrower and is not proof of email delivery.

## Final validation results

| Check | Result |
| --- | --- |
| Permanent unit/UI regressions | PASS — 86/86 |
| Full Firestore/Storage emulator integration | PASS — 186/186 |
| Built Node.js 22 real Auth/Functions HTTP smoke test (Stripe disabled) | PASS — 1/1 |
| Frontend / Functions TypeScript | PASS / PASS |
| All DEP2-modified frontend files / Functions lint | PASS / PASS |
| Repository-wide frontend ESLint | FAIL — 10 errors in unchanged files, 2 warnings; no errors in DEP changes |
| Actual Stripe Sandbox payment and original signed event reconciliation | PASS — $53.01 captured, payment paid, $50.01 deposit held |
| Private receipt record and stored receipt URL | PASS — one record; saved link HTTP 200 and $53.01 verified |
| Receipt email delivery | UNVERIFIED — not attempted; manual Sandbox check remains pending |
| Production deployment | NOT PERFORMED |

The permanent test counts include parent test cases as reported by Node's runner;
repeated preliminary runs are not counted again. Emulators/fake Stripe success is
not external Stripe payment success.

## Permanent local checks

From this worktree (Node.js 22):

```sh
cd frontend
npm test
npm run test:integration
npm run test:payments:callables
./node_modules/.bin/tsc --noEmit
npm run lint
cd ../functions
./node_modules/.bin/tsc --noEmit
npm run lint
```

`test:payments:callables` builds outside tracked `functions/lib`, uses dynamic
loopback ports, a demo project, deliberately disabled Stripe secrets and a short,
separate runtime `TMPDIR`. A pre-commit run previously used a 127-byte worker socket
path with its random identifier beyond byte 106. macOS truncates Unix socket paths
at 103 bytes, causing a webhook request to reach the Checkout callable and return
400 before signature verification. The unchanged test passed under a short path;
the launcher now preserves short, unique socket/hub paths even under a long build
directory. The regression was rerun with a deliberately long parent `TMPDIR`.
See [Node.js IPC path limits](https://nodejs.org/docs/latest-v22.x/api/net.html#identifying-paths-for-ipc-connections).

The HTTP assertions still require a correctly signed request to reach the disabled
Stripe adapter and return **500 / `Retry`**. An unsigned request must return
**400 / `Invalid signature`**, preventing an unrelated callable's 400 from passing
the test. No webhook implementation or signature validation was weakened.
The suite also verifies Auth rejection and that success redirects cannot change
financial state. Integration tests cover collection through a fake
Stripe gateway, real Firestore security/transactions, failure/retry/concurrency,
legacy sessions, in-person handoffs, PIN authorization, history and receipt privacy.
The broad `eslint . --no-cache` check reports pre-existing hook errors in the
unchanged DEP3 admin screen and nine unchanged hooks, plus warnings in generated
Expo types and the unchanged passcode service. Modified frontend files and
Functions lint pass; no lint rule was disabled or unrelated source changed.

Default integration ports can overlap a manually running emulator. Do not test
against or reset that session: use an isolated temporary Firebase config pointing
to this worktree's rules and unused Firestore/Storage/hub/logging ports. The final
validation used that isolation. The normal manual emulator session was left alone.

## Stripe Sandbox walkthrough and remaining email verification

The existing $53.01 payment has already passed the core checks recorded above.
The setup and payment steps below are a reference for future isolated tests;
preserve the recovered paid transaction and use that existing payment for any
separately approved manual receipt-email check. The sample amounts below describe
a separate $56.02 fixture, not the already verified $53.01 transaction.

1. Confirm the folder/branch with `pwd` and `git status --short --branch`. Use Node
   22 and the already installed lockfile dependencies. Install Stripe CLI yourself
   using [Stripe's instructions](https://docs.stripe.com/stripe-cli), then run
   `stripe login`. Select the team's Sandbox/test account. Never use `--live`,
   live keys, real card details, or the production Firebase project.
2. Start a local listener in a separate terminal; it may wait while the emulator
   starts. Do not run `stripe trigger` and call its unrelated fixture a real app
   payment. The required events are:

   ```sh
   stripe listen --events checkout.session.completed,checkout.session.async_payment_succeeded,checkout.session.expired,checkout.session.async_payment_failed,payment_intent.payment_failed,payment_intent.canceled --forward-to http://127.0.0.1:5003/demo-sharedshed-local/us-central1/stripePaymentWebhook
   ```

3. Create local private files, which are ignored by Git. Do not paste their
   contents into chat, terminal command arguments, screenshots or documentation:

   ```sh
   umask 077
   touch functions/.secret.local functions/.env.local
   chmod 600 functions/.secret.local functions/.env.local
   ```

   In your private editor, set these names in `functions/.secret.local`:

   ```dotenv
   STRIPE_SECRET_KEY=<your Sandbox secret key beginning sk_test_>
   STRIPE_WEBHOOK_SECRET=<the signing secret from this running stripe listen session>
   ```

   Set this nonsecret local-only value in `functions/.env.local`:

   ```dotenv
   SHAREDSHED_CHECKOUT_RETURN_URL=http://127.0.0.1:5003/demo-sharedshed-local/us-central1/stripeCheckoutReturn
   ```

   For iPhone testing replace `127.0.0.1` in that return URL with your Mac's private
   LAN address; keep the listener forwarding to Mac loopback. The webhook signing
   secret from CLI differs from a Dashboard endpoint secret. Privately confirm
   that the active listener's secret matches the local configuration. Changes to
   credentials or the recovered session require separate approval and a verified
   backup before any necessary emulator restart.
4. Start a **fresh local demo session** after preserving any existing manual
   fixtures you need. Stopping a memory-only emulator loses its local data unless
   exported first. Do not clear lockers or reservations in an existing session to
   force this test. With the standard ports free:

   ```sh
   cd frontend
   npm run emulators -- --stripe-sandbox
   ```

   For iPhone add `--lan --host YOUR_MAC_LAN_IP`. This opt-in copies only the two
   local private files into an isolated Functions build with private permissions.
   Default `npm run emulators` instead disables Stripe and never looks up cloud
   secrets. Runtime guards reject live keys even when explicitly opted in.
5. In another terminal run:

   ```sh
   cd frontend
   npm run start:emulator -- --web --emulator-host 127.0.0.1
   ```

   Confirm `[Firebase] LOCAL EMULATORS: demo-sharedshed-local`, the app's emulator
   indicator, and the Emulator UI on `http://127.0.0.1:4000`. Use the browser first:
   this branch remains SDK 57 and the separate SDK 58 work is not imported.
6. Use lender/borrower fixtures or new local accounts. Prefer a borrower account
   with an email address you control; the seeded `@sharedshed.test` address cannot
   receive email. Create a listing at **$10.29/day + $25.15 deposit**. Request three
   inclusive dates and approve normally. An in-person reservation is the simplest
   first collection test. Repeat with Smart Locker in this demo environment only;
   the local fixture pool and rollout gate must be enabled by the local seeder.
7. As borrower choose **Pay rental + deposit**. Stripe Checkout must show rental
   **$30.87**, refundable deposit **$25.15**, total **$56.02 USD**. Pay with Stripe's
   [test card](https://docs.stripe.com/testing) `4242 4242 4242 4242`, a future expiry
   and test CVC. Confirm the Stripe Dashboard says Sandbox/test mode and every
   Session/PaymentIntent has `livemode: false`. A browser success page alone is not
   a pass. Reopen the app and wait for signed webhook verification.
8. Verify all three sources agree:
   - **Stripe:** one paid Session and succeeded PaymentIntent, $56.02 captured,
     expected metadata and one charge. Multiple app taps/browser back/retry must
     not create multiple open payable Sessions for the same reservation.
   - **Emulator Firestore:** reservation `paid`, deposit `held`, rental cents 3087,
     deposit cents 2515, verification version 2, Stripe references and timestamp.
     There must be one `payment_paid` history entry and the dedup event record.
   - **App:** transaction history shows the confirmed total/breakdown; borrower
     receipt link works; lender can see history but cannot read that private URL.
9. Verify receipt **email behavior separately**. Stripe states that receipts for
   test payments should be sent manually. In the **Sandbox** Dashboard payment,
   go to **Receipt history → Send receipt**, select an inbox you control, and
   verify actual arrival, amount and transaction reference. If necessary replace
   the seeded `.test` recipient in this manual send. Record whether delivery was
   manual, successful, delayed or failed. Do not label automatic Sandbox receipt
   delivery as passed. No custom mail service or live key is needed.
10. Repeat browser cancellation/retry, a declined test card, delayed webhook
    forwarding and duplicate event redelivery. Pending/unpaid borrower pickup and
    PIN recovery must fail without releasing the locker. Once verified paid, the
    normal software pickup can proceed; Raspberry Pi/relay integration remains a
    separate task. Stop before completing a paid rental in this DEP2 walkthrough:
    the existing DEP3 completion trigger could otherwise attempt its old refund.
    Never mark a production reservation paid or approved to bypass a blocker.

Record actual Session/PaymentIntent/event IDs privately with the test result,
without keys, receipt tokens or card screenshots. External acceptance is complete
only after the real test-mode transaction, signed event, app/history update and
manual receipt email have been checked.

## Release dependencies / remaining boundaries

- This is **not a production deployment candidate by itself**. The original
  checkout's combined dispute rules and Phase 1 approval hold are separate,
  preserved work. This Stripe-based worktree has no production dispute-rule block;
  integrate/review that baseline before any later rules release. Existing
  `reportDepositIssue`/admin/refund functions are unchanged here.
- An active Phase 1 hold keeps new Smart Locker requests pending. Checkout still
  correctly requires approved/ready-for-pickup: do not bypass the hold. Full shared
  production-backed Smart Locker payments require the separately reviewed Phase 2
  lifecycle/scheduler/configuration/inventory cutover. No locker cleanup occurred.
- A later approved release needs combined rules, updated `createStripeCheckout`
  and `stripePaymentWebhook` (now also requiring test-key access), the new
  `expireCheckoutOnReservationCancellation`, and the compatible Smart Locker
  pickup/recovery authorization as part of its coordinated lifecycle rollout.
  `stripeCheckoutReturn` is unchanged. Verify the current production inventory
  before planning targets; this task did not recheck or modify production.
- `reportDepositIssue`, `adminResolveDeposit`, and `refundOnCompletedReservation`
  must be checked against the actual environment before DEP3 testing. They are
  source exports, not evidence of deployment. No unscoped Functions deployment is
  permitted; no deployment commands are executed or recommended by this document.
- Real Stripe Sandbox account access, payment, signed forwarding/reconciliation
  and the stored receipt link have passed the recorded local checks. Receipt
  email delivery remains unverified; automatic test-mode email is not promised.
- Review items (unknown old attempts, mismatches, paid cancellation races or
  historical paid records lacking proof) deliberately block another payment or
  pickup. Reconciliation needs fresh evidence and explicit review; no automatic
  recharge, refund, snapshot rewrite or occupied-locker release is performed.

Primary references: [Checkout](https://docs.stripe.com/api/checkout/sessions/create),
[idempotency](https://docs.stripe.com/api/idempotent_requests),
[webhooks](https://docs.stripe.com/webhooks),
[expire a Session](https://docs.stripe.com/api/checkout/sessions/expire),
[test receipts and manual sending](https://docs.stripe.com/receipts#test-receipts).

## Exact DEP2 file scope

The following 26 files changed during DEP2. Other uncommitted DEP1 files and the
user's pre-existing lockfile changes are preserved, not newly attributed to DEP2.

```text
.gitignore
docs/deposits-dep2.md
firestore.rules
frontend/components/reservations/BorrowingReservationCard.tsx
frontend/components/reservations/IncomingReservationCard.tsx
frontend/components/reservations/ReservationPaymentHistory.tsx
frontend/package.json
frontend/scripts/lib/local-firebase.cjs
frontend/scripts/start-local-firebase.cjs
frontend/scripts/test-payment-callables.cjs
frontend/services/reservation-service.ts
frontend/services/stripe-service.ts
frontend/tests/firebase-environment.test.cjs
frontend/tests/helpers/payment-fixtures.cjs
frontend/tests/locker-callables.test.cjs
frontend/tests/locker-lifecycle.test.cjs
frontend/tests/payment-callables.test.cjs
frontend/tests/payment-collection.integration.test.cjs
frontend/tests/payment-collection.test.cjs
frontend/tests/payment-history.test.cjs
frontend/tests/reservation-compatibility.test.cjs
frontend/tests/reviews.test.cjs
functions/src/index.ts
functions/src/locker-lifecycle.ts
functions/src/payment-collection.ts
functions/src/stripe-payments.ts
```
