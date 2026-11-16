const { Buffer } = require('node:buffer');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { randomUUID } = require('node:crypto');
const F = require('firebase/firestore');
const C = require('firebase/app');
const { collection: core, handlers, FakeStripe, pricing, adminRequire } = require('./helpers/payment-fixtures.cjs');
const { loadLockerBackend } = require('./helpers/locker-backend.cjs');
assert.match(process.env.FIRESTORE_EMULATOR_HOST ?? '', /^(127\.0\.0\.1|localhost):\d+$/, 'Local emulators only.');
const project = 'demo-sharedshed-deferred';
assert((process.env.GCLOUD_PROJECT ?? project).startsWith('demo-'));
const A = adminRequire('firebase-admin/app'), AF = adminRequire('firebase-admin/firestore');
const app = A.initializeApp({ projectId: project }, 'payment-collection-tests'), db = AF.getFirestore(app);
const prefix = `payments-${randomUUID()}`, borrower = `${prefix}-borrower`, owner = `${prefix}-owner`, stranger = `${prefix}-stranger`;
const apps = [], readers = {};
for (const uid of [borrower, owner, stranger, 'anonymous']) {
  const a = C.initializeApp({ projectId: project, apiKey: 'emulator', appId: 'emulator' }, `${prefix}-${uid}`); apps.push(a);
  const store = F.getFirestore(a), [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  F.connectFirestoreEmulator(store, host, Number(port), uid === 'anonymous' ? {} : { mockUserToken: { sub: uid, user_id: uid } }); readers[uid] = store;
}
F.setLogLevel('silent');
const read = async path => (await db.doc(path).get()).data();
const attempts = async id => (await db.collection(`reservations/${id}/paymentAttempts`).get()).docs;
const history = async id => (await db.collection(`reservations/${id}/paymentHistory`).get()).docs.map(d => ({ id: d.id, ...d.data() }));
const denied = work => assert.rejects(work, e => e.code === 'permission-denied');
async function fixture(extra = {}) {
  const id = `${prefix}-${randomUUID()}`;
  await db.doc(`reservations/${id}`).set({ reservationId: id, listingId: `${id}-item`, ownerUid: owner, borrowerUid: borrower,
    ...pricing, status: 'approved', pickupMethod: 'in_person', lockerId: null, paymentStatus: 'not_required',
    createdAt: AF.Timestamp.now(), updatedAt: AF.Timestamp.now(), ...extra });
  return id;
}
const start = (stripe, id, uid = borrower, email = 'borrower@sharedshed.test') => core.startCheckout(db, stripe, id, uid, project,
  `http://127.0.0.1:5003/${project}/us-central1/stripeCheckoutReturn`, email);
const event = (stripe, id, type) => core.processCollectionEvent(db, stripe, stripe.event(id, type), project);
async function ready(stripe, extra) { const id = await fixture(extra); const result = await start(stripe, id); return { id, result, session: [...stripe.sessions.keys()][0] }; }
async function paid(stripe, id, session) { stripe.pay(session); await event(stripe, session); return read(`reservations/${id}`); }
async function pool() {
  await db.doc('lockerConfiguration/current').set({ enabled: true, policyVersion: 2 });
  for (let n = 1; n <= 4; n++) await db.doc(`lockers/locker_${n}`).set({ lockerId: `locker_${n}`, lockerNumber: n,
    sizeClass: n === 1 ? 'large' : 'standard', configurationVersion: 2, status: 'available', currentReservationId: null, currentUserUid: null });
}
test('DEP2 durable Stripe collection, history and authorization', async t => {
  try {
    await t.test('correct rental + refundable deposit are persisted from snapshots and only verified by a signed webhook', async () => {
      const stripe = new FakeStripe(), { id, result, session } = await ready(stripe);
      assert.equal(result.totalCents, 5602); assert.equal((await read(`reservations/${id}`)).paymentStatus, 'pending');
      const parameters = stripe.requests.find(r => r.operation === 'create').parameters;
      assert.equal(parameters['line_items[0][price_data][unit_amount]'], '3087');
      assert.equal(parameters['line_items[1][price_data][unit_amount]'], '2515');
      for (const key of ['adaptive_pricing[enabled]', 'automatic_tax[enabled]', 'allow_promotion_codes']) assert.equal(parameters[key], 'false');
      assert.equal(parameters['payment_intent_data[capture_method]'], 'automatic');
      assert.equal(parameters['payment_intent_data[receipt_email]'], 'borrower@sharedshed.test');
      stripe.pay(session);
      assert.equal((await start(stripe, id)).state, 'processing', 'A browser return/server session read alone cannot confirm payment.');
      assert.equal((await read(`reservations/${id}`)).paymentStatus, 'pending');
      const h = handlers(db, stripe), payload = stripe.event(session), raw = Buffer.from(JSON.stringify(payload));
      const response = { status(code) { this.code = code; return this; }, send() {} };
      await h.exports.stripePaymentWebhook({ method: 'POST', rawBody: raw, headers: { 'stripe-signature': h.sign(raw) } }, response);
      assert.equal(response.code, 200);
      const r = await read(`reservations/${id}`);
      assert.equal(r.paymentStatus, 'paid'); assert.equal(r.depositStatus, 'held'); assert.equal(r.depositAmountCents, 2515);
      assert.equal(r.ownerEarningsCents, 3087); assert.equal(r.status, 'approved'); assert.equal(r.paymentVerificationVersion, 2);
      assert(r.stripePaymentIntentId.startsWith('pi_')); assert(r.stripeChargeId.startsWith('ch_')); assert(r.paidAt);
      const entries = await history(id), charge = entries.filter(x => x.type === 'payment_paid'); assert.equal(charge.length, 1);
      assert.equal(charge[0].receiptEmailStatus, 'test_mode_manual_verification_required');
      assert(!JSON.stringify(entries).includes('borrower@sharedshed.test')); assert(!JSON.stringify(r).includes('checkout.stripe.com'));
    });
    await t.test('zero and null deposits produce no deposit line or held deposit', async () => {
      for (const depositSnapshot of [0, null]) {
        const stripe = new FakeStripe(), { id, session } = await ready(stripe, { depositSnapshot });
        assert.equal(stripe.requests[0].parameters['line_items[1][quantity]'], undefined);
        const r = await paid(stripe, id, session); assert.equal(r.depositStatus, 'not_required'); assert.equal(r.depositAmountCents, 0);
      }
    });
    await t.test('only borrower may initiate Checkout; pending/cancelled/completed requests cannot bypass lifecycle restrictions', async () => {
      const stripe = new FakeStripe(), id = await fixture();
      for (const uid of [owner, stranger]) await assert.rejects(start(stripe, id, uid), e => e.code === 'permission-denied');
      for (const status of ['pending', 'cancelled', 'declined', 'checked_out', 'completed']) {
        await assert.rejects(start(stripe, await fixture({ status })), e => e.code === 'failed-precondition');
      }
      const h = handlers(db, stripe);
      await assert.rejects(h.exports.createStripeCheckout.run({ data: { reservationId: id } }), e => e.code === 'unauthenticated');
      await assert.rejects(h.exports.createStripeCheckout.run({ auth: { uid: borrower }, data: { reservationId: '../other' } }), e => e.code === 'invalid-argument');
      assert.equal(stripe.sessions.size, 0);
    });
    await t.test('client-supplied prices, success flags and receipt addresses cannot override trusted snapshots or Auth', async () => {
      const stripe = new FakeStripe(), id = await fixture(), h = handlers(db, stripe);
      const result = await h.exports.createStripeCheckout.run({ auth: { uid: borrower }, data: { reservationId: id,
        totalCents: 1, depositCents: 0, paymentStatus: 'paid', email: 'untrusted@example.test', success: true } });
      assert.equal(result.totalCents, 5602);
      assert.equal(stripe.requests[0].parameters['payment_intent_data[receipt_email]'], 'borrower@sharedshed.test');
      assert.equal((await read(`reservations/${id}`)).paymentStatus, 'pending');
    });
    await t.test('a signed webhook returns retry on a temporary Stripe outage and succeeds on redelivery', async () => {
      const stripe = new FakeStripe(), { id, session } = await ready(stripe), h = handlers(db, stripe);
      stripe.pay(session); const payload = stripe.event(session), raw = Buffer.from(JSON.stringify(payload));
      const invoke = async () => {
        const res = { status(code) { this.code = code; return this; }, send() {} };
        await h.exports.stripePaymentWebhook({ method: 'POST', rawBody: raw, headers: { 'stripe-signature': h.sign(raw) } }, res);
        return res.code;
      };
      stripe.failures.add('retrieve'); assert.equal(await invoke(), 500);
      assert.equal(await read(`stripeWebhookEvents/${payload.id}`), undefined);
      assert.equal(await invoke(), 200); assert.equal((await read(`reservations/${id}`)).paymentStatus, 'paid');
    });
    await t.test('concurrent requests and repeated browser cancellation reuse one durable attempt/session/key', async () => {
      const stripe = new FakeStripe(), id = await fixture();
      const results = await Promise.all(Array.from({ length: 4 }, () => start(stripe, id)));
      assert.equal(new Set(results.map(x => x.url)).size, 1); assert.equal(stripe.sessions.size, 1); assert.equal((await attempts(id)).length, 1);
      assert.equal(new Set(stripe.requests.filter(x => x.operation === 'create').map(x => x.key)).size, 1);
      assert.equal((await start(stripe, id)).url, results[0].url); assert.equal((await attempts(id)).length, 1);
    });
    for (const failure of ['create_before', 'create_after', 'retrieve']) {
      await t.test(`interrupted ${failure} recovers the original attempt and creates no duplicate payable session`, async () => {
        const stripe = new FakeStripe(), id = await fixture(); stripe.failures.add(failure);
        await assert.rejects(start(stripe, id)); const a = (await attempts(id))[0].data();
        const result = await start(stripe, id);
        assert(result.url); assert.equal(stripe.sessions.size, 1); assert.equal((await attempts(id)).length, 1);
        assert.equal((await attempts(id))[0].data().idempotencyKey, a.idempotencyKey);
      });
    }
    await t.test('Firestore failure after Stripe creation retains the attempt/key; paid sessions cannot be returned as payable on retry', async () => {
      const stripe = new FakeStripe(), id = await fixture(), original = db.runTransaction;
      let injected = false;
      db.runTransaction = function (fn, ...args) { return original.call(this, tx => fn(new Proxy(tx, { get(target, name) {
        if (name === 'update') return (ref, ...values) => {
          if (!injected && ref.path.includes('/paymentAttempts/')) { injected = true; throw new Error('Injected post-Stripe Firestore outage.'); }
          return target.update(ref, ...values);
        };
        const value = target[name]; return typeof value === 'function' ? value.bind(target) : value;
      } })), ...args); };
      try { await assert.rejects(start(stripe, id)); } finally { db.runTransaction = original; }
      const session = [...stripe.sessions.keys()][0]; stripe.pay(session);
      assert.equal((await start(stripe, id)).state, 'processing'); assert.equal(stripe.sessions.size, 1);
      await event(stripe, session); assert.equal((await read(`reservations/${id}`)).paymentStatus, 'paid');
    });
    await t.test('an unknown create older than the idempotency guarantee is held for review, never reissued', async () => {
      const stripe = new FakeStripe(), id = await fixture(); stripe.failures.add('create_after'); await assert.rejects(start(stripe, id));
      const a = (await attempts(id))[0]; await a.ref.update({ createdAtMs: Date.now() - 24 * 60 * 60 * 1000 });
      const count = stripe.requests.length;
      await assert.rejects(start(stripe, id), /too old/); assert.equal(stripe.requests.length, count);
      assert.equal((await read(`reservations/${id}`)).paymentReviewRequired, true); assert.equal(stripe.sessions.size, 1);
    });
    await t.test('expiry is confirmed with Stripe before a replacement; stale expiration events cannot downgrade a new paid attempt', async () => {
      const stripe = new FakeStripe(), { id, session } = await ready(stripe);
      await stripe.expire(session, 'fixture-expiry'); await event(stripe, session, 'checkout.session.expired');
      const result = await start(stripe, id); assert(result.url); assert.equal(stripe.sessions.size, 2);
      const newer = [...stripe.sessions.keys()][1]; await paid(stripe, id, newer);
      await event(stripe, session, 'checkout.session.expired');
      const r = await read(`reservations/${id}`); assert.equal(r.paymentStatus, 'paid'); assert.equal(r.stripeCheckoutSessionId, newer);
      assert.equal([...stripe.sessions.values()].filter(x => x.status === 'open').length, 0);
    });
    await t.test('duplicate/concurrent/out-of-order signed events create one confirmed payment and do not reset DEP3 deposit state', async () => {
      const stripe = new FakeStripe(), { id, session } = await ready(stripe); stripe.pay(session); const e = stripe.event(session);
      await Promise.all([core.processCollectionEvent(db, stripe, e, project), core.processCollectionEvent(db, stripe, e, project)]);
      const count = stripe.requests.length; assert.equal(await core.processCollectionEvent(db, stripe, e, project), 'duplicate');
      assert.equal(stripe.requests.length, count);
      await db.doc(`reservations/${id}`).update({ depositStatus: 'refunded' });
      await event(stripe, session, 'checkout.session.expired');
      assert.equal((await history(id)).filter(x => x.type === 'payment_paid').length, 1);
      assert.equal((await read(`reservations/${id}`)).depositStatus, 'refunded');
    });
    for (const mismatch of ['session_total', 'intent_total', 'charge_total', 'metadata', 'livemode']) {
      await t.test(`incorrect ${mismatch} cannot confirm payment or grant pickup`, async () => {
        const stripe = new FakeStripe(), { id, session } = await ready(stripe); stripe.pay(session);
        const s = stripe.sessions.get(session), pi = stripe.intents.get(s.payment_intent);
        if (mismatch === 'session_total') s.amount_total++;
        if (mismatch === 'intent_total') pi.amount_received++;
        if (mismatch === 'charge_total') pi.latest_charge.amount++;
        if (mismatch === 'metadata') pi.metadata.paymentAttemptId = 'different';
        if (mismatch === 'livemode') pi.livemode = true;
        await event(stripe, session); const r = await read(`reservations/${id}`);
        assert.equal(r.paymentStatus, 'pending'); assert.equal(r.paymentReviewRequired, true);
        assert((await history(id)).some(x => x.type === 'payment_verification_failed'));
      });
    }
    await t.test('temporary Stripe retrieval failures return retry and do not consume the event', async () => {
      const stripe = new FakeStripe(), { id, session } = await ready(stripe); stripe.pay(session); const e = stripe.event(session);
      stripe.failures.add('intent'); await assert.rejects(core.processCollectionEvent(db, stripe, e, project));
      assert.equal(await read(`stripeWebhookEvents/${e.id}`), undefined); assert.equal((await read(`reservations/${id}`)).paymentStatus, 'pending');
      await core.processCollectionEvent(db, stripe, e, project); assert.equal((await read(`reservations/${id}`)).paymentStatus, 'paid');
    });
    await t.test('webhook database failures are atomic and retryable', async () => {
      const stripe = new FakeStripe(), { id, session } = await ready(stripe); stripe.pay(session); const e = stripe.event(session), original = db.runTransaction;
      db.runTransaction = function (fn, ...args) { return original.call(this, tx => fn(new Proxy(tx, { get(target, name) {
        if (name === 'create') return () => { throw new Error('Injected webhook transaction failure.'); };
        const value = target[name]; return typeof value === 'function' ? value.bind(target) : value;
      } })), ...args); };
      try { await assert.rejects(core.processCollectionEvent(db, stripe, e, project)); } finally { db.runTransaction = original; }
      assert.equal((await read(`reservations/${id}`)).paymentStatus, 'pending'); assert.equal(await read(`stripeWebhookEvents/${e.id}`), undefined);
      await core.processCollectionEvent(db, stripe, e, project); assert.equal((await history(id)).filter(x => x.type === 'payment_paid').length, 1);
    });
    await t.test('completed-but-unsettled Checkout blocks a second session and failed card attempts remain retryable', async () => {
      const stripe = new FakeStripe(), { id, session } = await ready(stripe);
      stripe.pay(session); const e = stripe.event(session, 'payment_intent.payment_failed');
      stripe.sessions.get(session).payment_status = 'unpaid'; stripe.sessions.get(session).status = 'open';
      await core.processCollectionEvent(db, stripe, e, project);
      assert((await history(id)).some(x => x.type === 'payment_attempt_failed')); assert.equal((await start(stripe, id)).state, 'open');
      stripe.sessions.get(session).status = 'complete';
      assert.equal((await start(stripe, id)).state, 'processing'); assert.equal(stripe.sessions.size, 1);
    });
    await t.test('a delayed open response cannot reopen a completed Checkout or clear a concurrent review hold', async () => {
      const stripe = new FakeStripe(), { id, session } = await ready(stripe);
      const stale = stripe.clone(stripe.sessions.get(session));
      stripe.sessions.get(session).status = 'complete';
      assert.equal((await start(stripe, id)).state, 'processing');
      const retrieve = stripe.retrieve.bind(stripe); stripe.retrieve = async () => stale;
      assert.equal((await start(stripe, id)).state, 'processing');
      assert.equal((await read(`reservations/${id}`)).paymentCollectionState, 'processing');
      stripe.retrieve = async sid => {
        await db.doc(`reservations/${id}`).update({ paymentReviewRequired: true, paymentCollectionState: 'review_required' });
        return retrieve(sid);
      };
      await assert.rejects(start(stripe, id), /reconciliation/);
      assert.equal((await read(`reservations/${id}`)).paymentReviewRequired, true); assert.equal(stripe.sessions.size, 1);
    });
    await t.test('reservation cancellation closes only its open test session and preserves financial/reservation history', async () => {
      const stripe = new FakeStripe(), { id, session } = await ready(stripe);
      await db.doc(`reservations/${id}`).update({ status: 'cancelled' });
      await core.closeCancelledCheckout(db, stripe, id, project);
      assert.equal(stripe.sessions.get(session).status, 'expired'); assert.equal((await read(`reservations/${id}`)).status, 'cancelled');
      await assert.rejects(start(stripe, id), e => e.code === 'failed-precondition');
      assert((await history(id)).some(x => x.type === 'checkout_expired'));
      assert(stripe.requests.every(x => !String(x.operation).includes('refund')));
    });
    await t.test('late payment after cancellation is recorded for review without fulfillment or an automatic refund', async () => {
      const stripe = new FakeStripe(), { id, session } = await ready(stripe); stripe.pay(session);
      await db.doc(`reservations/${id}`).update({ status: 'cancelled' });
      await core.closeCancelledCheckout(db, stripe, id, project); await event(stripe, session);
      const r = await read(`reservations/${id}`); assert.equal(r.status, 'cancelled'); assert.equal(r.paymentStatus, 'paid');
      assert.equal(r.paymentReviewRequired, true); assert.equal(r.depositStatus, 'held');
      assert((await history(id)).some(x => x.type === 'payment_received_review_required'));
    });
    await t.test('legacy linked sessions can be reused or verified without creating another session', async () => {
      const stripe = new FakeStripe(), { id, session } = await ready(stripe), r = await read(`reservations/${id}`);
      await db.doc(`reservations/${id}`).update({ activePaymentAttemptId: AF.FieldValue.delete() });
      const s = stripe.sessions.get(session); delete s.metadata.paymentAttemptId; delete s.metadata.firebaseProjectId;
      stripe.pay(session);
      await event(stripe, session);
      const after = await read(`reservations/${id}`); assert.equal(after.paymentStatus, 'paid'); assert(after.activePaymentAttemptId.startsWith('legacy-'));
      assert.equal(after.stripeCheckoutSessionId, r.stripeCheckoutSessionId); assert.equal(stripe.sessions.size, 1);
      const unknown = await fixture({ stripeCheckoutLock: 'old-unknown-request' });
      await assert.rejects(start(stripe, unknown), /legacy Checkout/);
    });
    await t.test('clients cannot forge initial payment/deposit state or rewrite attempts/history/receipts', async () => {
      const listingId = `${prefix}-rules-item`;
      await db.doc(`listings/${listingId}`).set({ listingId, ownerUid: owner, title: 'Rules drill', ratePerDay: 10.29, deposit: 25.15,
        status: 'available', lockerOnly: false, unavailableDateRanges: [] });
      const create = async extra => {
        const id = `${prefix}-${randomUUID()}`, ref = F.doc(readers[borrower], 'listings', listingId);
        await F.runTransaction(readers[borrower], async tx => {
          const listing = (await tx.get(ref)).data(), range = { reservationId: id, startDate: '2031-12-01', endDate: '2031-12-03', status: 'pending' };
          tx.set(F.doc(readers[borrower], 'reservations', id), { reservationId: id, listingId, ownerUid: owner, borrowerUid: borrower,
            ...pricing, status: 'pending', pickupMethod: 'in_person', lockerId: null, paymentStatus: 'not_required',
            createdAt: F.serverTimestamp(), updatedAt: F.serverTimestamp(), ...extra });
          tx.update(ref, { unavailableDateRanges: [...listing.unavailableDateRanges, range], updatedAt: F.serverTimestamp() });
        }); return id;
      };
      for (const paymentStatus of ['paid', 'pending', 'refunded', 'unknown']) await denied(create({ paymentStatus }));
      await denied(create({ depositStatus: 'held' })); await denied(create({ stripePaymentIntentId: 'pi_forged' }));
      assert.equal((await read(`listings/${listingId}`)).unavailableDateRanges.length, 0);
      const created = await create({}); assert.equal((await read(`reservations/${created}`)).paymentStatus, 'not_required');
      await denied(F.updateDoc(F.doc(readers[borrower], 'reservations', created), { paymentStatus: 'paid' }));
      const stripe = new FakeStripe(), { id, session } = await ready(stripe); await paid(stripe, id, session);
      const a = (await attempts(id))[0], entry = (await history(id))[0];
      for (const uid of [borrower, owner, stranger, 'anonymous']) {
        await denied(F.getDocFromServer(F.doc(readers[uid], a.ref.path)));
        await denied(F.setDoc(F.doc(readers[uid], `reservations/${id}/paymentHistory/forged`), { type: 'payment_paid' }));
        await denied(F.updateDoc(F.doc(readers[uid], `reservations/${id}/paymentHistory/${entry.id}`), { totalAmountCents: 0 }));
      }
      for (const uid of [borrower, owner]) assert((await F.getDocs(F.collection(readers[uid], `reservations/${id}/paymentHistory`))).size > 0);
      for (const uid of [stranger, 'anonymous']) await denied(F.getDocs(F.collection(readers[uid], `reservations/${id}/paymentHistory`)));
      const receipt = F.doc(readers[borrower], `reservations/${id}/paymentReceipts/${a.id}`);
      assert((await F.getDocFromServer(receipt)).data().receiptUrl);
      for (const uid of [owner, stranger, 'anonymous']) await denied(F.getDocFromServer(F.doc(readers[uid], receipt.path)));
      await denied(F.setDoc(F.doc(readers[borrower], 'stripeWebhookEvents', 'evt_forged'), {}));
    });
    await t.test('unpaid Smart Locker PIN reads, direct pickup and recovery are denied; paid handoffs and internal expiry remain safe', async () => {
      await pool(); const stripe = new FakeStripe(), id = await fixture({ pickupMethod: 'smart_locker', lockerFitSnapshot: 'standard' });
      const { lifecycle, functions } = loadLockerBackend(db, app); const now = Date.now();
      await lifecycle.lockerAction(db, id, owner, 'setup', { nowMs: now });
      await lifecycle.lockerAction(db, id, owner, 'dropoff', { nowMs: now + 1 });
      const active = () => db.collection('passcodes').where('reservationId', '==', id).where('status', '==', 'active').get();
      const code = (await active()).docs[0], before = await read(`reservations/${id}`);
      await denied(F.getDocFromServer(F.doc(readers[borrower], code.ref.path)));
      for (const name of ['completeBorrowerPickup', 'recoverLockerAccess']) {
        await assert.rejects(functions[name].run({ auth: { uid: borrower }, data: { reservationId: id, systemExpiry: true } }), e => e.details?.reason === 'payment_required');
      }
      assert.deepEqual(await read(`reservations/${id}`), before); assert.equal((await read('lockers/locker_2')).status, 'occupied');
      await start(stripe, id); const session = [...stripe.sessions.keys()][0]; await paid(stripe, id, session);
      assert((await F.getDocFromServer(F.doc(readers[borrower], code.ref.path))).exists());
      await lifecycle.lockerAction(db, id, borrower, 'pickup', { nowMs: now + 2 });
      assert.equal((await read(`reservations/${id}`)).status, 'checked_out');
      await pool(); const unpaid = await fixture({ pickupMethod: 'smart_locker', lockerFitSnapshot: 'standard' });
      await lifecycle.lockerAction(db, unpaid, owner, 'setup', { nowMs: now }); await lifecycle.lockerAction(db, unpaid, owner, 'dropoff', { nowMs: now + 1 });
      await lifecycle.processLockerExpiry(db, unpaid, now + 86400001);
      assert.equal((await read(`lockerWorkflows/${unpaid}`)).renewalCount, 1);
      await lifecycle.processLockerExpiry(db, unpaid, now + 172800001);
      assert.equal((await read(`reservations/${unpaid}`)).status, 'cancelled'); assert.equal((await read('lockers/locker_2')).status, 'occupied');
    });
    await t.test('borrower recovery after final deadline cannot return the lender retrieval PIN', async () => {
      await pool(); const stripe = new FakeStripe(), { id, session } = await ready(stripe, { pickupMethod: 'smart_locker', lockerFitSnapshot: 'standard' });
      await paid(stripe, id, session); const { lifecycle } = loadLockerBackend(db, app), now = Date.now();
      await lifecycle.lockerAction(db, id, owner, 'setup', { nowMs: now }); await lifecycle.lockerAction(db, id, owner, 'dropoff', { nowMs: now + 1 });
      const result = await lifecycle.lockerAction(db, id, borrower, 'recover', { nowMs: now + 172800001 });
      assert.equal(result.status, 'cancelled'); assert.equal(result.passcode, undefined);
    });
    await t.test('in-person pickup remains payment gated while approved reservations and snapshots stay intact', async () => {
      const stripe = new FakeStripe(), { id, session } = await ready(stripe);
      await denied(F.updateDoc(F.doc(readers[owner], 'reservations', id), { status: 'checked_out', updatedAt: F.serverTimestamp() }));
      await paid(stripe, id, session);
      await F.updateDoc(F.doc(readers[owner], 'reservations', id), { status: 'checked_out', updatedAt: F.serverTimestamp() });
      await F.updateDoc(F.doc(readers[borrower], 'reservations', id), { status: 'ready_to_return', updatedAt: F.serverTimestamp() });
      const r = await read(`reservations/${id}`); for (const key of Object.keys(pricing)) assert.equal(r[key], pricing[key]);
    });
  } finally {
    for (const store of Object.values(readers)) await F.terminate(store);
    for (const a of apps) await C.deleteApp(a);
    await db.terminate(); await A.deleteApp(app);
  }
});
