/* global __dirname */
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const { randomUUID, createHmac } = require('node:crypto');
const ts = require('typescript');
const adminRequire = createRequire(path.resolve(__dirname, '../../../functions/package.json'));
function load(file, resolve) {
  const code = ts.transpileModule(fs.readFileSync(path.resolve(__dirname, '../../../functions/src', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021 },
  }).outputText;
  const exports = {};
  new Function('exports', 'require', 'fetch', code)(exports, resolve, () => { throw new Error('Real Stripe HTTP is forbidden in automated fixture tests.'); });
  return exports;
}
const collection = load('payment-collection.ts', adminRequire);
function handlers(db, gateway) {
  const secret = randomUUID(); // Local signature fixture, never a Stripe credential.
  const exports = load('stripe-payments.ts', name => {
    if (name === './payment-collection') return { ...collection, stripeCollectionGateway: () => gateway };
    if (name === 'firebase-admin/firestore') return { ...adminRequire(name), getFirestore: () => db };
    if (name === 'firebase-admin/auth') return { getAuth: () => ({ getUser: async uid => ({ uid, email: 'borrower@sharedshed.test', emailVerified: true }) }) };
    if (name === 'firebase-functions/params') return { defineSecret: name => Object.assign(adminRequire('firebase-functions/params').defineSecret(name), { value: () => secret }) };
    return adminRequire(name);
  });
  return { exports, sign: (raw, seconds = Math.floor(Date.now() / 1000)) => `t=${seconds},v1=${createHmac('sha256', secret).update(`${seconds}.${raw.toString('utf8')}`).digest('hex')}` };
}
class FakeStripe {
  sessions = new Map(); intents = new Map(); keys = new Map(); requests = []; failures = new Set();
  prefix = randomUUID().replaceAll('-', '');
  clone(value) { return JSON.parse(JSON.stringify(value)); }
  fail(operation) { if (this.failures.delete(operation)) throw new Error('Injected ambiguous network failure.'); }
  async create(parameters, key) {
    this.requests.push({ operation: 'create', parameters: this.clone(parameters), key });
    this.fail('create_before');
    let result = this.keys.get(key);
    if (!result) {
      const id = `cs_test_${this.prefix}_${this.sessions.size + 1}`;
      const total = Number(parameters['line_items[0][price_data][unit_amount]']) + Number(parameters['line_items[1][price_data][unit_amount]'] ?? 0);
      const meta = Object.fromEntries(['reservationId', 'paymentAttemptId', 'firebaseProjectId'].map(k => [k, parameters[`metadata[${k}]`]]));
      result = { id, object: 'checkout.session', livemode: false, mode: 'payment', status: 'open', payment_status: 'unpaid', currency: 'usd',
        amount_total: total, metadata: meta, client_reference_id: parameters.client_reference_id, payment_intent: null,
        url: `https://checkout.stripe.com/c/pay/${id}`, expires_at: Number(parameters.expires_at),
        customer_email: parameters.customer_email ?? null };
      this.sessions.set(id, this.clone(result)); this.keys.set(key, this.clone(result));
    }
    this.fail('create_after');
    return this.clone(result); // Stripe's idempotency response may be an old creation snapshot.
  }
  async retrieve(id) { this.requests.push({ operation: 'retrieve', id }); this.fail('retrieve'); if (!this.sessions.has(id)) throw new Error('Unknown fixture session.'); return this.clone(this.sessions.get(id)); }
  async expire(id, key) {
    this.requests.push({ operation: 'expire', id, key }); this.fail('expire');
    const s = this.sessions.get(id); if (s.status !== 'open') throw new Error('Fixture session cannot expire.');
    s.status = 'expired'; s.url = null; return this.clone(s);
  }
  async intent(id) { this.requests.push({ operation: 'intent', id }); this.fail('intent'); return this.clone(this.intents.get(id)); }
  pay(id) {
    const s = this.sessions.get(id), intent = `pi_${id.slice(8)}`, charge = `ch_${id.slice(8)}`;
    Object.assign(s, { status: 'complete', payment_status: 'paid', payment_intent: intent });
    const p = { id: intent, livemode: false, status: 'succeeded', currency: 'usd', amount: s.amount_total, amount_received: s.amount_total,
      metadata: this.clone(s.metadata), receipt_email: s.customer_email, latest_charge: { id: charge, livemode: false, payment_intent: intent,
        paid: true, captured: true, amount: s.amount_total, amount_refunded: 0, currency: 'usd', receipt_url: 'https://pay.stripe.com/receipts/fixture' } };
    this.intents.set(intent, p); return this.clone(s);
  }
  event(id, type = 'checkout.session.completed') {
    const s = this.sessions.get(id), object = type.startsWith('checkout.session.') ? s : this.intents.get(s.payment_intent);
    return { id: `evt_${randomUUID().replaceAll('-', '')}`, type, created: Math.floor(Date.now() / 1000), livemode: false, data: { object: this.clone(object) } };
  }
}
const pricing = { startDate: '2031-12-01', endDate: '2031-12-03', ratePerDaySnapshot: 10.29, depositSnapshot: 25.15 };
module.exports = { adminRequire, collection, handlers, FakeStripe, pricing };
