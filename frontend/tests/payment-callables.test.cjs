const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createHmac } = require('node:crypto');
const { adminRequire } = require('./helpers/payment-fixtures.cjs');
const A = adminRequire('firebase-admin/app'), AF = adminRequire('firebase-admin/firestore');
const project = process.env.GCLOUD_PROJECT;
assert.equal(project, 'demo-sharedshed-local');
assert.match(process.env.FIRESTORE_EMULATOR_HOST ?? '', /^127\.0\.0\.1:\d+$/);
assert.match(process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '', /^127\.0\.0\.1:\d+$/);
const origin = process.env.SHAREDSHED_TEST_FUNCTIONS_ORIGIN;
assert.match(origin ?? '', /^http:\/\/127\.0\.0\.1:\d+$/);
const app = A.initializeApp({ projectId: project }, 'offline-payment-http-tests'), db = AF.getFirestore(app);
const endpoint = name => `${origin}/${project}/us-central1/${name}`;
async function call(token) {
  const response = await fetch(endpoint('createStripeCheckout'), { method: 'POST', headers: { 'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ data: { reservationId: 'offline-payment-http' } }) });
  return { status: response.status, body: await response.json() };
}
test('DEP2 built Node.js 22 endpoints reject unauthenticated calls and fail closed without Stripe credentials', async () => {
  try {
    assert.equal((await call()).status, 401);
    const signup = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=emulator`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ returnSecureToken: true }),
    });
    assert.equal(signup.status, 200); const user = await signup.json();
    const original = { reservationId: 'offline-payment-http', ownerUid: 'offline-lender', borrowerUid: user.localId, listingId: 'offline-item',
      status: 'approved', paymentStatus: 'not_required', startDate: '2031-12-01', endDate: '2031-12-02', ratePerDaySnapshot: 10, depositSnapshot: 25 };
    await db.doc('reservations/offline-payment-http').set(original);
    const result = await call(user.idToken); assert.equal(result.status, 400);
    assert.match(result.body.error.message, /test credentials/);
    assert.deepEqual((await db.doc('reservations/offline-payment-http').get()).data(), original);
    assert.equal((await db.collection('reservations/offline-payment-http/paymentAttempts').get()).size, 0);
    const webhook = await fetch(endpoint('stripePaymentWebhook'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(webhook.status, 400);
    assert.equal(await webhook.text(), 'Invalid signature', 'The request must reach the webhook, not a callable validator.');
    // A correct signature must reach the deliberately disabled API-key guard,
    // rather than treating an unavailable signing secret as a bad signature.
    const raw = JSON.stringify({ id: 'evt_offline_binding', type: 'checkout.session.completed', livemode: false, data: { object: {} } });
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = createHmac('sha256', 'emulator-webhook-disabled').update(`${timestamp}.${raw}`).digest('hex');
    const signed = await fetch(endpoint('stripePaymentWebhook'), { method: 'POST', headers: { 'Content-Type': 'application/json',
      'stripe-signature': `t=${timestamp},v1=${signature}` }, body: raw });
    assert.equal(signed.status, 500); // Disabled Stripe test credentials; no external API request.
    assert.equal(await signed.text(), 'Retry');
    const success = await fetch(endpoint('stripeCheckoutReturn') + '?result=success');
    assert.equal(success.status, 200); assert.match(await success.text(), /Stripe verifies payment/);
    assert.equal((await db.doc('reservations/offline-payment-http').get()).data().paymentStatus, 'not_required');
  } finally { await db.terminate(); await A.deleteApp(app); }
});
