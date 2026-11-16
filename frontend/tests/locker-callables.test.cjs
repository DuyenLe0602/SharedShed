const assert = require('node:assert/strict');
const { test } = require('node:test');
const { adminRequire } = require('./helpers/locker-backend.cjs');
const { initializeApp, deleteApp } = adminRequire('firebase-admin/app');
const { getFirestore } = adminRequire('firebase-admin/firestore');
assert.match(process.env.FIRESTORE_EMULATOR_HOST ?? '', /^127\.0\.0\.1:\d+$/);
assert.match(process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '', /^127\.0\.0\.1:\d+$/);
assert.match(process.env.FUNCTIONS_EMULATOR_HOST ?? '', /^127\.0\.0\.1:\d+$/);
const projectId = process.env.SHAREDSHED_TEST_PROJECT;
assert.match(projectId ?? '', /^demo-/);
const app = initializeApp({ projectId }, 'locker-http-tests');
const db = getFirestore(app);
async function signup() {
  const response = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=emulator`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ returnSecureToken: true }),
  });
  assert.equal(response.status, 200); return response.json();
}
async function call(name, reservationId, token) {
  const response = await fetch(`http://${process.env.FUNCTIONS_EMULATOR_HOST}/${projectId}/us-central1/${name}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ data: { reservationId } }),
  });
  return { status: response.status, body: await response.json() };
}
const data = async path => (await db.doc(path).get()).data();
test('built Node callable endpoints validate Auth and complete the real HTTP lifecycle', async () => {
  try {
    const lender = await signup(), borrower = await signup(); const id = 'http-reservation';
    await db.doc('lockerConfiguration/current').set({ enabled: true, policyVersion: 2 });
    for (let n = 1; n <= 4; n++) await db.doc(`lockers/locker_${n}`).set({ status: n === 2 ? 'available' : 'maintenance',
      sizeClass: n === 1 ? 'large' : 'standard', configurationVersion: 2, currentReservationId: null, currentUserUid: null });
    const reservation = { listingId: 'http-item', ownerUid: lender.localId, borrowerUid: borrower.localId,
      pickupMethod: 'smart_locker', status: 'approved', lockerId: null, lockerFitSnapshot: 'standard',
      // Trusted paid fixture for handoff testing; this is not a Stripe transaction.
      paymentStatus: 'paid', stripePaymentIntentId: 'pi_emulator_fixture' };
    await db.doc(`reservations/${id}`).set(reservation);
    assert.equal((await call('assignLockerAndCreateDropoffPasscode', id)).status, 401);
    assert.equal((await call('assignLockerAndCreateDropoffPasscode', id, borrower.idToken)).status, 403);
    const assigned = await Promise.all(Array.from({ length: 3 }, () => call('assignLockerAndCreateDropoffPasscode', id, lender.idToken)));
    assert(assigned.every(result => result.status === 200));
    assert.equal(new Set(assigned.map(result => result.body.result.passcode)).size, 1);
    assert(assigned.every(result => result.body.result.lockerId === 'locker_2'));
    await db.doc('reservations/http-no-capacity').set(reservation);
    const unavailable = await call('assignLockerAndCreateDropoffPasscode', 'http-no-capacity', lender.idToken);
    assert.equal(unavailable.status, 429); assert.equal(unavailable.body.error.details.reason, 'no_standard_locker');
    for (const [name, token, expected] of [
      ['completeLenderDropoff', lender.idToken, 'ready_for_pickup'], ['completeBorrowerPickup', borrower.idToken, 'checked_out'],
      ['startBorrowerReturn', borrower.idToken, 'ready_to_return'], ['completeBorrowerReturn', borrower.idToken, 'ready_for_retrieval'],
      ['completeLenderRetrieval', lender.idToken, 'completed'],
    ]) {
      const response = await call(name, id, token); assert.equal(response.status, 200, `${name} HTTP status`);
      assert.equal((await data(`reservations/${id}`)).status, expected);
    }
    assert.equal((await data('lockers/locker_2')).status, 'available');
    const active = await db.collection('passcodes').where('reservationId', '==', id).where('status', '==', 'active').get();
    assert.equal(active.size, 0);
    assert.equal((await call('completeLenderRetrieval', id, lender.idToken)).status, 200);
    assert.equal((await call('recoverLockerAccess', id, lender.idToken)).status, 400);
    // Exercise the freshly compiled HTTP handlers for each remaining physical ID.
    for (const number of [1, 3, 4]) {
      for (let n = 1; n <= 4; n++) await db.doc(`lockers/locker_${n}`).update({ status: n === number ? 'available' : 'maintenance' });
      const nextId = `http-locker-${number}`;
      await db.doc(`reservations/${nextId}`).set({ ...reservation, lockerFitSnapshot: number === 1 ? 'large' : 'standard' });
      const setup = await call('assignLockerAndCreateDropoffPasscode', nextId, lender.idToken);
      assert.equal(setup.status, 200); assert.equal(setup.body.result.lockerId, `locker_${number}`);
      for (const [name, token] of [['completeLenderDropoff', lender.idToken], ['completeBorrowerPickup', borrower.idToken],
        ['startBorrowerReturn', borrower.idToken], ['completeBorrowerReturn', borrower.idToken], ['completeLenderRetrieval', lender.idToken]]) {
        assert.equal((await call(name, nextId, token)).status, 200, `${name} locker ${number}`);
      }
      assert.equal((await data(`reservations/${nextId}`)).status, 'completed');
      assert.equal((await data(`lockers/locker_${number}`)).status, 'available');
      assert.equal((await db.collection('passcodes').where('reservationId', '==', nextId).where('status', '==', 'active').get()).size, 0);
    }
  } finally { await db.terminate(); await deleteApp(app); }
});
