const assert = require('node:assert/strict');
const { test } = require('node:test');
const { randomUUID } = require('node:crypto');
const { loadLockerBackend, adminRequire } = require('./helpers/locker-backend.cjs');
const { initializeApp, deleteApp } = adminRequire('firebase-admin/app');
const { getFirestore, Timestamp } = adminRequire('firebase-admin/firestore');
const F = require('firebase/firestore');
const clientSDK = require('firebase/app');
assert.match(process.env.FIRESTORE_EMULATOR_HOST ?? '', /^(127\.0\.0\.1|localhost):\d+$/);
const projectId = process.env.SHAREDSHED_TEST_PROJECT ?? 'demo-sharedshed-deferred';
assert(projectId.startsWith('demo-'), 'Only an isolated demo project is permitted.');
const app = initializeApp({ projectId }, 'locker-lifecycle-tests');
const db = getFirestore(app);
const { functions, lifecycle } = loadLockerBackend(db, app);
const DAY = 86400000;
const prefix = `locker-${Date.now()}`;
const lender = `${prefix}-lender`, borrower = `${prefix}-borrower`;
const read = async path => (await db.doc(path).get()).data();
const codes = async id => (await db.collection('passcodes').where('reservationId', '==', id).get()).docs;
const activeCodes = async id => (await codes(id)).filter(doc => doc.data().status === 'active');
async function pool(available = [1, 2, 3, 4]) {
  for (let n = 1; n <= 4; n++) await db.doc(`lockers/locker_${n}`).set({
    lockerId: `locker_${n}`, lockerNumber: n, sizeClass: n === 1 ? 'large' : 'standard', configurationVersion: 2,
    status: available.includes(n) ? 'available' : 'maintenance', currentReservationId: null, currentUserUid: null,
  });
}
async function fixture(fit = 'standard', extra = {}) {
  const id = `${prefix}-${randomUUID()}`;
  await db.doc(`reservations/${id}`).set({ reservationId: id, listingId: `${id}-item`, ownerUid: lender, borrowerUid: borrower,
    pickupMethod: 'smart_locker', status: 'approved', lockerId: null, startDate: '2026-12-01', endDate: '2026-12-02',
    ratePerDaySnapshot: 10, depositSnapshot: 30, paymentStatus: 'paid', stripePaymentIntentId: 'pi_emulator_fixture', createdAt: Timestamp.now(), updatedAt: Timestamp.now(),
    ...(fit ? { lockerFitSnapshot: fit } : {}), ...extra });
  return id;
}
const call = (name, id, uid = lender, extra = {}) => functions[name].run({ auth: { uid }, data: { reservationId: id, ...extra } });
const action = (name, id, uid = lender, nowMs = Date.now(), extra = {}) => lifecycle.lockerAction(db, id, uid, name, { nowMs, ...extra });
const rejected = (work, code, reason) => assert.rejects(work, error => error.code === code && (!reason || error.details?.reason === reason));
async function notifications(id, type) { return (await db.collection(`users/${borrower}/notifications`).where('reservationId', '==', id).get()).docs.filter(doc => !type || doc.data().type === type); }

async function withPasscodeReaders(run) {
  const readers = {}, apps = [];
  F.setLogLevel('silent');
  try {
    for (const uid of [lender, borrower, `${prefix}-stranger`, 'anonymous']) {
      const client = clientSDK.initializeApp({ projectId, apiKey: 'emulator', appId: 'emulator' }, `passcode-read-${uid}`);
      apps.push(client);
      const store = F.getFirestore(client), [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
      F.connectFirestoreEmulator(store, host, Number(port), uid === 'anonymous' ? {} : { mockUserToken: { sub: uid, user_id: uid } });
      readers[uid] = store;
    }
    await run(readers);
  } finally {
    for (const store of Object.values(readers)) await F.terminate(store);
    for (const client of apps) await clientSDK.deleteApp(client);
  }
}

async function assertPrivatePasscode(readers, id, purpose, uid) {
  const active = await activeCodes(id); assert.equal(active.length, 1);
  const code = active[0]; assert.equal(code.data().purpose, purpose); assert.equal(code.data().userUid, uid);
  const own = await F.getDocFromServer(F.doc(readers[uid], 'passcodes', code.id));
  assert.equal(own.data().code, code.id);
  // Match the app's user/reservation/purpose/status query, not just a direct read.
  const query = store => F.query(F.collection(store, 'passcodes'), F.where('userUid', '==', uid),
    F.where('reservationId', '==', id), F.where('purpose', '==', purpose), F.where('status', '==', 'active'));
  assert.deepEqual((await F.getDocsFromServer(query(readers[uid]))).docs.map(doc => doc.id), [code.id]);
  for (const [readerUid, store] of Object.entries(readers)) if (readerUid !== uid) {
    await rejected(F.getDocFromServer(F.doc(store, 'passcodes', code.id)), 'permission-denied');
    await rejected(F.getDocsFromServer(query(store)), 'permission-denied');
  }
  const other = uid === lender ? borrower : lender;
  await rejected(F.getDocsFromServer(F.query(F.collection(readers[other], 'passcodes'),
    F.where('reservationId', '==', id))), 'permission-denied');
  // Ownership permits reading a code, never creating, consuming or deleting it.
  await rejected(F.updateDoc(F.doc(readers[uid], 'passcodes', code.id), { status: 'used' }), 'permission-denied');
  await rejected(F.deleteDoc(F.doc(readers[uid], 'passcodes', code.id)), 'permission-denied');
  return code.id;
}

test('size-aware Smart Locker lifecycle against Firestore emulator', async t => {
  try {
    await t.test('default-off rollout blocks mutation; signed-out and invalid callable inputs fail', async () => {
      await db.doc('lockerConfiguration/current').delete(); await pool(); const id = await fixture();
      await rejected(call('assignLockerAndCreateDropoffPasscode', id), 'unavailable');
      assert.equal((await codes(id)).length, 0);
      await rejected(functions.assignLockerAndCreateDropoffPasscode.run({ data: { reservationId: id } }), 'unauthenticated');
      await rejected(call('assignLockerAndCreateDropoffPasscode', '../wrong'), 'invalid-argument');
      await db.doc('lockerConfiguration/current').set({ enabled: true, policyVersion: 2 });
    });
    await t.test('standard items use only 2–4, large uses only 1, and IDs/configuration are validated', async () => {
      await pool();
      for (const expected of ['locker_2', 'locker_3', 'locker_4']) {
        const result = await call('assignLockerAndCreateDropoffPasscode', await fixture()); assert.equal(result.lockerId, expected);
      }
      await rejected(call('assignLockerAndCreateDropoffPasscode', await fixture()), 'resource-exhausted', 'no_standard_locker');
      const large = await call('assignLockerAndCreateDropoffPasscode', await fixture('large')); assert.equal(large.lockerId, 'locker_1');
      await rejected(call('assignLockerAndCreateDropoffPasscode', await fixture('large')), 'resource-exhausted', 'no_large_locker');
      await pool([2]); await db.doc('lockers/locker_2').update({ sizeClass: 'large' });
      await rejected(call('assignLockerAndCreateDropoffPasscode', await fixture()), 'failed-precondition', 'locker_configuration_required');
      await rejected(call('assignLockerAndCreateDropoffPasscode', await fixture('oversized')), 'failed-precondition', 'invalid_fit_snapshot');
    });
    await t.test('parallel retries and competing reservations cannot duplicate assignments or active codes', async () => {
      await pool([2]); const id = await fixture();
      const results = await Promise.all(Array.from({ length: 4 }, () => call('assignLockerAndCreateDropoffPasscode', id)));
      assert.equal(new Set(results.map(result => result.passcode)).size, 1); assert.equal((await activeCodes(id)).length, 1);
      const expiry = (await activeCodes(id))[0].data().expiresAt.toMillis();
      await call('assignLockerAndCreateDropoffPasscode', id); assert.equal((await activeCodes(id))[0].data().expiresAt.toMillis(), expiry);
      await pool([2]); const a = await fixture(), b = await fixture();
      const outcomes = await Promise.allSettled([a, b].map(value => call('assignLockerAndCreateDropoffPasscode', value)));
      assert.equal(outcomes.filter(result => result.status === 'fulfilled').length, 1);
      assert.equal((await activeCodes(a)).length + (await activeCodes(b)).length, 1);
    });
    await t.test('fit is immutable; older reservations require owner confirmation for new allocations', async () => {
      await pool(); const id = await fixture(null);
      await rejected(call('assignLockerAndCreateDropoffPasscode', id), 'failed-precondition', 'fit_confirmation_required');
      await rejected(call('recoverLockerAccess', id, borrower, { confirmedFit: 'large' }), 'permission-denied');
      const result = await call('recoverLockerAccess', id, lender, { confirmedFit: 'large' }); assert.equal(result.lockerId, 'locker_1');
      const r = await read(`reservations/${id}`); assert.equal(r.lockerFitSnapshot, undefined); assert.equal(r.lockerFitConfirmed, 'large');
      await rejected(call('recoverLockerAccess', id, lender, { confirmedFit: 'standard' }), 'failed-precondition', 'immutable_fit');
      assert.equal(r.ratePerDaySnapshot, 10);
    });
    await t.test('expired codes are replaced once; never recycled; occupied/mismatched lockers stay untouched', async () => {
      await pool(); const id = await fixture(); const now = Date.now();
      const initial = await action('setup', id, lender, now - DAY - 1);
      const replacements = await Promise.all(Array.from({ length: 3 }, () => action('setup', id, lender, now)));
      assert.equal(new Set(replacements.map(result => result.passcode)).size, 1);
      assert.notEqual(replacements[0].passcode, initial.passcode); assert.equal((await read(`passcodes/${initial.passcode}`)).status, 'expired');
      await db.doc('lockers/locker_2').update({ currentReservationId: 'someone-else' });
      const before = await read('lockers/locker_2');
      await rejected(call('assignLockerAndCreateDropoffPasscode', id), 'failed-precondition', 'assignment_review_required');
      assert.deepEqual(await read('lockers/locker_2'), before);
      await pool(); const partial = await fixture(); await db.doc('lockers/locker_3').update({ status: 'reserved', currentReservationId: partial });
      await rejected(call('assignLockerAndCreateDropoffPasscode', partial), 'failed-precondition'); assert.equal((await codes(partial)).length, 0);
    });
    await t.test('all four handoffs are atomic, retryable and preserve original terms', async () => {
      await pool(); const id = await fixture('large'); const before = await read(`reservations/${id}`); const now = Date.now();
      const setup = await action('setup', id, lender, now);
      await Promise.all(Array.from({ length: 3 }, () => action('dropoff', id, lender, now + 1)));
      assert.equal((await notifications(id, 'borrower_pickup_ready')).length, 1);
      await rejected(action('pickup', id, lender, now + 2), 'permission-denied');
      await Promise.all(Array.from({ length: 3 }, () => action('pickup', id, borrower, now + 2)));
      assert.equal((await read('lockers/locker_1')).status, 'available');
      await db.doc('lockers/locker_1').update({ status: 'maintenance' });
      await rejected(action('startReturn', id, borrower, now + 3), 'resource-exhausted', 'no_large_locker');
      assert.equal((await read(`reservations/${id}`)).status, 'checked_out');
      await db.doc('lockers/locker_1').update({ status: 'available' });
      const returns = await Promise.all(Array.from({ length: 3 }, () => action('startReturn', id, borrower, now + 3)));
      assert(returns.every(result => result.lockerId === 'locker_1')); assert.equal(new Set(returns.map(result => result.passcode)).size, 1);
      await Promise.all(Array.from({ length: 3 }, () => action('return', id, borrower, now + 4)));
      assert.equal((await activeCodes(id)).length, 1); assert.equal((await read('lockers/locker_1')).status, 'occupied');
      await Promise.all(Array.from({ length: 3 }, () => action('retrieval', id, lender, now + 5)));
      assert.equal((await read(`reservations/${id}`)).status, 'completed'); assert.equal((await activeCodes(id)).length, 0);
      assert.equal((await read('lockers/locker_1')).status, 'available');
      const after = await read(`reservations/${id}`);
      for (const field of ['startDate', 'endDate', 'ratePerDaySnapshot', 'depositSnapshot', 'lockerFitSnapshot']) assert.deepEqual(after[field], before[field]);
      assert.equal((await read(`passcodes/${setup.passcode}`)).status, 'used');
    });
    await t.test('one renewal then cancellation/retrieval; overlapping ticks and manual retries do not extend deadlines', async () => {
      await pool(); const id = await fixture(); const now = Date.now();
      await db.doc(`listings/${id}-item`).set({ ownerUid: lender, unavailableDateRanges: [
        { reservationId: id, startDate: '2026-12-01', endDate: '2026-12-02', status: 'approved' },
        { reservationId: 'other-reservation', startDate: '2026-12-10', endDate: '2026-12-11', status: 'approved' },
      ] });
      await action('setup', id, lender, now); await action('dropoff', id, lender, now + 1);
      const first = (await activeCodes(id))[0]; const deadline = first.data().expiresAt.toMillis();
      await Promise.all([lifecycle.processLockerExpiry(db, id, deadline), action('recover', id, borrower, deadline)]);
      assert.equal((await activeCodes(id)).length, 1); assert.equal((await notifications(id, 'borrower_pickup_renewed')).length, 1);
      const replacement = (await activeCodes(id))[0]; assert.notEqual(first.id, replacement.id);
      assert.equal(replacement.data().expiresAt.toMillis(), now + 1 + 2 * DAY);
      await action('recover', id, borrower, deadline + 1000);
      assert.equal((await activeCodes(id))[0].data().expiresAt.toMillis(), now + 1 + 2 * DAY);
      await Promise.all(Array.from({ length: 3 }, () => lifecycle.processLockerExpiry(db, id, now + 1 + 2 * DAY)));
      const r = await read(`reservations/${id}`); assert.equal(r.status, 'cancelled'); assert.equal(r.lockerRecoveryState, 'lender_retrieval_required');
      assert.equal((await read('lockers/locker_2')).status, 'occupied');
      assert.equal((await read(`listings/${id}-item`)).unavailableDateRanges.length, 2);
      assert.equal((await activeCodes(id))[0].data().purpose, 'lender_retrieval');
      assert.equal((await notifications(id, 'borrower_pickup_cancelled')).length, 1);
      await action('retrieval', id, lender, now + 2 + 2 * DAY);
      assert.equal((await read(`reservations/${id}`)).status, 'cancelled'); assert.equal((await read(`reservations/${id}`)).lockerRecoveryState, 'resolved');
      assert.equal((await read('lockers/locker_2')).status, 'available');
      assert.deepEqual((await read(`listings/${id}-item`)).unavailableDateRanges.map(range => range.reservationId), ['other-reservation']);
    });
    await t.test('late scheduler skips renewal after the final deadline; other expirations never release lockers', async () => {
      await pool(); const id = await fixture(); const now = Date.now();
      await action('setup', id, lender, now); await action('dropoff', id, lender, now + 1);
      await lifecycle.processLockerExpiry(db, id, now + 3 * DAY);
      assert.equal((await notifications(id, 'borrower_pickup_renewed')).length, 0);
      assert.equal((await read(`reservations/${id}`)).status, 'cancelled');
      const other = await fixture(); await action('setup', other, lender, now);
      await lifecycle.processLockerExpiry(db, other, now + DAY);
      assert.equal((await read('lockers/locker_3')).status, 'reserved'); assert.equal((await activeCodes(other)).length, 0);
      assert.equal((await read(`reservations/${other}`)).lockerRecoveryState, 'review_required');
      await action('recover', other, lender, now + DAY); assert.equal((await activeCodes(other)).length, 1);
    });
    await t.test('calendar-window legacy codes and old workflow documents require review, never invented deadlines', async () => {
      await pool(); const id = await fixture('standard', { status: 'ready_for_pickup', lockerId: 'locker_2' });
      await db.doc('lockers/locker_2').update({ status: 'occupied', currentReservationId: id, currentUserUid: borrower });
      const oldCode = `legacy-${randomUUID()}`;
      await db.doc(`passcodes/${oldCode}`).set({ reservationId: id, lockerId: 'locker_2', userUid: borrower, purpose: 'borrower_pickup', status: 'expired', usedAt: null,
        validFrom: Timestamp.fromMillis(1000), expiresAt: Timestamp.fromMillis(2000) });
      await rejected(call('recoverLockerAccess', id, borrower), 'failed-precondition', 'legacy_deadline_review_required');
      assert.equal((await read('lockers/locker_2')).status, 'occupied');
      await db.doc(`pickupWorkflows/${id}`).set({ activeCodeId: oldCode });
      await rejected(call('recoverLockerAccess', id, borrower), 'failed-precondition', 'legacy_workflow_review_required');
    });
    await t.test('failed staged writes roll back assignment, code, workflow and notifications', async () => {
      await pool(); const id = await fixture(); const original = db.runTransaction;
      db.runTransaction = function (fn, ...args) {
        return original.call(this, tx => fn(new Proxy(tx, { get(target, key) {
          if (key === 'update') return (ref, ...values) => { if (ref.path === `reservations/${id}`) throw new Error('injected failure'); return target.update(ref, ...values); };
          return typeof target[key] === 'function' ? target[key].bind(target) : target[key];
        } })), ...args);
      };
      try { await rejected(call('assignLockerAndCreateDropoffPasscode', id), 'unavailable'); } finally { db.runTransaction = original; }
      assert.equal((await activeCodes(id)).length, 0); assert.equal(await read(`lockerWorkflows/${id}`), undefined);
      assert.equal((await read('lockers/locker_2')).status, 'available');
      await call('assignLockerAndCreateDropoffPasscode', id);
    });
    await t.test('global code collisions retry without changing another reservation’s access', async () => {
      await pool(); const first = await fixture(), second = await fixture();
      const initial = await action('setup', first);
      let fresh = 100000;
      while (await read(`passcodes/${fresh}`)) fresh++;
      const candidates = [initial.passcode, String(fresh)];
      const result = await action('setup', second, lender, Date.now(), { newCode: () => candidates.shift() });
      assert.equal(result.passcode, String(fresh));
      assert.equal((await read(`passcodes/${initial.passcode}`)).reservationId, first);
      assert.equal((await read(`passcodes/${initial.passcode}`)).status, 'active');
    });
    await t.test('return and retrieval expiry preserve occupancy until authorized recovery and confirmation', async () => {
      await pool(); const id = await fixture(); const now = Date.now();
      await action('setup', id, lender, now); await action('dropoff', id, lender, now + 1);
      await action('pickup', id, borrower, now + 2); await action('startReturn', id, borrower, now + 3);
      const returnExpiry = now + 3 + DAY;
      await lifecycle.processLockerExpiry(db, id, returnExpiry);
      assert.equal((await read('lockers/locker_2')).status, 'reserved');
      await rejected(action('return', id, borrower, returnExpiry), 'deadline-exceeded');
      await action('recover', id, borrower, returnExpiry);
      await action('return', id, borrower, returnExpiry + 1);
      const retrievalExpiry = returnExpiry + 1 + DAY;
      await lifecycle.processLockerExpiry(db, id, retrievalExpiry);
      assert.equal((await read('lockers/locker_2')).status, 'occupied');
      await action('recover', id, lender, retrievalExpiry);
      await action('retrieval', id, lender, retrievalExpiry + 1);
      assert.equal((await read('lockers/locker_2')).status, 'available');
    });
    await t.test('notification failure cannot partially consume a handoff or create its next code', async () => {
      await pool(); const id = await fixture(); await action('setup', id); const before = (await activeCodes(id))[0];
      const original = db.runTransaction;
      db.runTransaction = function (fn, ...args) {
        return original.call(this, tx => fn(new Proxy(tx, { get(target, key) {
          if (key === 'create') return (ref, ...values) => {
            if (ref.path.startsWith('users/')) throw new Error('injected notification failure');
            return target.create(ref, ...values);
          };
          return typeof target[key] === 'function' ? target[key].bind(target) : target[key];
        } })), ...args);
      };
      try { await rejected(call('completeLenderDropoff', id), 'unavailable'); } finally { db.runTransaction = original; }
      assert.equal((await read(`reservations/${id}`)).status, 'approved');
      assert.equal((await read('lockers/locker_2')).status, 'reserved');
      assert.equal((await activeCodes(id)).length, 1); assert.equal((await activeCodes(id))[0].id, before.id);
      await call('completeLenderDropoff', id);
    });
    await t.test('due-work scheduler expires access once and honors the rollout gate', async () => {
      await pool(); const id = await fixture(); const now = Date.now();
      await action('setup', id, lender, now - DAY - 10);
      await lifecycle.processDueLockerWorkflows(db, now);
      assert.equal((await activeCodes(id)).length, 0);
      assert.equal((await read('lockers/locker_2')).status, 'reserved');
      assert.equal((await read(`lockerWorkflows/${id}`)).nextActionAt, null);
      await action('recover', id, lender, now);
      await db.doc('lockerConfiguration/current').update({ enabled: false });
      try {
        assert.deepEqual(await lifecycle.processDueLockerWorkflows(db, now + 3 * DAY), { processed: 0 });
        assert.equal((await activeCodes(id)).length, 1);
      } finally { await db.doc('lockerConfiguration/current').update({ enabled: true }); }
    });
    await t.test('corrupt deadline metadata cannot grant a longer pickup window', async () => {
      await pool(); const id = await fixture(); const now = Date.now();
      await action('setup', id, lender, now); await action('dropoff', id, lender, now + 1);
      await db.doc(`lockerWorkflows/${id}`).update({ finalDeadline: Timestamp.fromMillis(now + 20 * DAY) });
      const before = (await activeCodes(id))[0].id;
      await rejected(action('recover', id, borrower, now + DAY + 2), 'failed-precondition', 'pickup_deadline_review_required');
      assert.equal((await activeCodes(id))[0].id, before);
      assert.equal((await read('lockers/locker_2')).status, 'occupied');
    });
    await t.test('each handoff code is readable only by its assigned reservation participant', async () => {
      await withPasscodeReaders(async readers => {
        // Paid emulator fixture: Stripe rules protect borrower pickup PINs.
        await pool(); const id = await fixture('standard', { paymentStatus: 'paid' }); const now = Date.now();
        await action('setup', id, lender, now);
        // Regression: the borrower previously could read the lender's drop-off PIN.
        await assertPrivatePasscode(readers, id, 'lender_dropoff', lender);
        await action('dropoff', id, lender, now + 1);
        await assertPrivatePasscode(readers, id, 'borrower_pickup', borrower);
        await action('pickup', id, borrower, now + 2);
        await action('startReturn', id, borrower, now + 3);
        await assertPrivatePasscode(readers, id, 'borrower_return', borrower);
        await action('return', id, borrower, now + 4);
        const retrieval = await assertPrivatePasscode(readers, id, 'lender_retrieval', lender);
        // A matching userUid alone must not authorize a nonparticipant.
        await db.doc(`reservations/${id}`).update({ ownerUid: `${prefix}-different-owner` });
        await rejected(F.getDocFromServer(F.doc(readers[lender], 'passcodes', retrieval)), 'permission-denied');
        await db.doc(`reservations/${id}`).update({ ownerUid: lender });
        await action('retrieval', id, lender, now + 5);
        assert.equal((await read(`reservations/${id}`)).status, 'completed');
        assert.equal((await read('lockers/locker_2')).status, 'available');
        assert.equal((await activeCodes(id)).length, 0);
      });
    });
    await t.test('renewed and recovery codes retain private reads while backend transitions remain authorized', async () => {
      await withPasscodeReaders(async readers => {
        await pool(); const id = await fixture('standard', { paymentStatus: 'paid' }); const now = Date.now();
        const initial = await action('setup', id, lender, now - DAY - 1);
        await action('recover', id, lender, now);
        assert.notEqual(await assertPrivatePasscode(readers, id, 'lender_dropoff', lender), initial.passcode);
        await action('dropoff', id, lender, now + 1);
        const first = (await activeCodes(id))[0].id;
        await Promise.all([lifecycle.processLockerExpiry(db, id, now + 1 + DAY), action('recover', id, borrower, now + 1 + DAY)]);
        assert.notEqual(await assertPrivatePasscode(readers, id, 'borrower_pickup', borrower), first);
        await lifecycle.processLockerExpiry(db, id, now + 1 + 2 * DAY);
        const recovery = await assertPrivatePasscode(readers, id, 'lender_retrieval', lender);
        assert.equal((await read(`reservations/${id}`)).status, 'cancelled');
        await action('recover', id, lender, now + 1 + 3 * DAY);
        assert.notEqual(await assertPrivatePasscode(readers, id, 'lender_retrieval', lender), recovery);
        await action('retrieval', id, lender, now + 2 + 3 * DAY);
        assert.equal((await read('lockers/locker_2')).status, 'available');

        await pool(); const returning = await fixture();
        await action('setup', returning, lender, now);
        await action('dropoff', returning, lender, now + 1);
        await action('pickup', returning, borrower, now + 2);
        await action('startReturn', returning, borrower, now + 3);
        const oldReturn = (await activeCodes(returning))[0].id;
        const recoveredAt = now + 3 + DAY;
        await action('recover', returning, borrower, recoveredAt);
        assert.notEqual(await assertPrivatePasscode(readers, returning, 'borrower_return', borrower), oldReturn);
        await action('return', returning, borrower, recoveredAt + 1);
        const oldRetrieval = (await activeCodes(returning))[0].id;
        await action('recover', returning, lender, recoveredAt + 1 + DAY);
        assert.notEqual(await assertPrivatePasscode(readers, returning, 'lender_retrieval', lender), oldRetrieval);
        await action('retrieval', returning, lender, recoveredAt + 2 + DAY);
        assert.equal((await read(`reservations/${returning}`)).status, 'completed');
        assert.equal((await activeCodes(returning)).length, 0);
        assert.equal((await read('lockers/locker_2')).status, 'available');
      });
    });
    await t.test('Firestore clients cannot mutate locker workflow, assignments, fit snapshots or bypass handoffs', async () => {
      const client = clientSDK.initializeApp({ projectId, apiKey: 'emulator', appId: 'emulator' }, 'locker-rules-tests');
      const store = F.getFirestore(client); const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
      F.connectFirestoreEmulator(store, host, Number(port), { mockUserToken: { sub: lender, user_id: lender } });
      F.setLogLevel('silent');
      try {
        await pool(); const id = await fixture();
        const denied = promise => rejected(promise, 'permission-denied');
        await denied(F.getDoc(F.doc(store, 'lockerWorkflows', id)));
        await denied(F.setDoc(F.doc(store, 'lockerConfiguration', 'current'), { enabled: false }));
        await denied(F.updateDoc(F.doc(store, 'reservations', id), { lockerFitSnapshot: 'large' }));
        await denied(F.updateDoc(F.doc(store, 'reservations', id), { status: 'checked_out' }));
        await denied(F.updateDoc(F.doc(store, 'lockers', 'locker_2'), { status: 'available' }));
        await denied(F.setDoc(F.doc(store, 'passcodes', 'not-a-code'), { reservationId: id }));
        await call('assignLockerAndCreateDropoffPasscode', id);
        const code = (await activeCodes(id))[0]; assert((await F.getDoc(F.doc(store, 'passcodes', code.id))).exists());
      } finally { await clientSDK.deleteApp(client); }
    });
  } finally { await db.terminate(); await deleteApp(app); }
});
