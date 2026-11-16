const { Buffer } = require('node:buffer');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { collection, handlers, pricing } = require('./helpers/payment-fixtures.cjs');
test('DEP2 exact cents use immutable snapshots and inclusive dates without floating-point rounding', () => {
  assert.deepEqual(collection.calculateCharge(pricing), { days: 3, rentalCents: 3087, depositCents: 2515, totalCents: 5602 });
  for (const [rate, cents] of [[0.29, 29], [1.15, 115], [19.99, 1999]]) {
    assert.equal(collection.calculateCharge({ ...pricing, ratePerDaySnapshot: rate }).rentalCents, cents * 3);
  }
  assert.equal(collection.calculateCharge({ ...pricing, depositSnapshot: null }).depositCents, 0);
  assert.equal(collection.calculateCharge({ ...pricing, depositSnapshot: 0 }).depositCents, 0);
  assert.equal(collection.calculateCharge({ ...pricing, endDate: pricing.startDate }).rentalCents, 1029);
});
for (const patch of [{ depositSnapshot: undefined }, { depositSnapshot: -1 }, { depositSnapshot: 1.005 }, { depositSnapshot: Infinity },
  { ratePerDaySnapshot: 0 }, { ratePerDaySnapshot: '10' }, { ratePerDaySnapshot: 1.001 }, { depositSnapshot: 100000.01 },
  { startDate: '2031-02-29' }, { endDate: '2031-11-30' }, { endDate: '2033-12-01' }]) {
  test(`DEP2 rejects malformed snapshot ${JSON.stringify(patch)}`, () => assert.throws(() => collection.calculateCharge({ ...pricing, ...patch })));
}
test('DEP2 Stripe adapter rejects live/missing keys before any network access', () => {
  let calls = 0;
  for (const key of ['', 'emulator-stripe-disabled', ['sk', 'live', 'fixture'].join('_')]) {
    assert.throws(() => collection.stripeCollectionGateway(key, () => { calls++; }), /test credentials/);
  }
  assert.equal(calls, 0);
});
test('DEP2 adapter sends a stable key, pins the API, times out and never exposes raw Stripe errors', async () => {
  const seen = [];
  const gateway = collection.stripeCollectionGateway(['sk', 'test', 'fixture'].join('_'), async (url, options) => {
    seen.push({ url, options }); return { ok: true, json: async () => ({ id: 'cs_test_fixture', livemode: false }) };
  });
  await gateway.create({ mode: 'payment' }, 'durable-key'); await gateway.create({ mode: 'payment' }, 'durable-key');
  assert(seen.every(x => x.options.headers['Idempotency-Key'] === 'durable-key' && x.options.headers['Stripe-Version']));
  assert(seen.every(x => x.options.signal instanceof AbortSignal));
  assert.throws(() => gateway.retrieve('cs_live_fixture'), /test-mode/);
  const broken = collection.stripeCollectionGateway(['sk', 'test', 'fixture'].join('_'), async () => ({ ok: false,
    json: async () => ({ error: { message: 'SENSITIVE_BACKEND_DETAIL' } }) }));
  await assert.rejects(broken.create({}, 'key'), error => !error.message.includes('SENSITIVE_BACKEND_DETAIL'));
});
test('DEP2 webhook rejects unsigned, altered, stale and live events without data or Stripe calls', async () => {
  let calls = 0;
  const gateway = new Proxy({}, { get: () => () => { calls++; throw new Error('Must not contact Stripe.'); } });
  const h = handlers({}, gateway);
  const invoke = async (body, signature, method = 'POST') => {
    const rawBody = Buffer.from(JSON.stringify(body)), res = { status(code) { this.code = code; return this; }, send() {} };
    await h.exports.stripePaymentWebhook({ method, rawBody, headers: { 'stripe-signature': signature } }, res); return res.code;
  };
  const event = { id: 'evt_fixture', type: 'checkout.session.completed', livemode: false, created: 1, data: { object: {} } };
  const raw = Buffer.from(JSON.stringify(event));
  assert.equal(await invoke(event, undefined), 400);
  assert.equal(await invoke({ ...event, created: 2 }, h.sign(raw)), 400);
  assert.equal(await invoke(event, h.sign(raw, Math.floor(Date.now() / 1000) - 1000)), 400);
  assert.equal(await invoke(event, h.sign(raw), 'GET'), 405);
  const live = { ...event, livemode: true };
  assert.equal(await invoke(live, h.sign(Buffer.from(JSON.stringify(live)))), 200);
  assert.equal(calls, 0);
});


test('DEP2 v2 endpoint metadata binds every required Stripe secret', () => {
  const h = handlers({}, {});
  const names = name => h.exports[name].__endpoint.secretEnvironmentVariables.map(secret => secret.key).sort();
  assert.deepEqual(names('stripePaymentWebhook'), ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET']);
  for (const name of ['createStripeCheckout', 'expireCheckoutOnReservationCancellation']) {
    assert.deepEqual(names(name), ['STRIPE_SECRET_KEY']);
  }
});
