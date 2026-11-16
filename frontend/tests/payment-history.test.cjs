/* global __dirname */
const assert = require('node:assert/strict');
const { test } = require('node:test');
const ts = require('typescript');
const fs = require('node:fs');
const path = require('node:path');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
function load(file, resolve) {
  const code = ts.transpileModule(fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const exports = {}; new Function('exports', 'require', code)(exports, resolve); return exports;
}
function service(state = 'open', url = 'https://checkout.stripe.com/c/pay/fixture') {
  const calls = [], streams = [];
  const api = load('services/stripe-service.ts', name => {
    if (name === '@/lib/firebase') return { db: {}, functions: { emulatorBound: true } };
    if (name === 'firebase/functions') return { getFunctions: () => ({}), httpsCallable: (f, target) => async data => {
      assert.equal(f.emulatorBound, true); calls.push({ target, data }); return { data: { state, url } };
    } };
    if (name === 'react-native') return { Platform: { OS: 'ios' } };
    if (name === 'expo-web-browser') return { openBrowserAsync: async value => calls.push({ browser: value }) };
    if (name === 'firebase/firestore') return { collection: (...x) => x, query: (...x) => x, orderBy: (...x) => x, limit: x => x,
      onSnapshot: (q, next, error) => { streams.push({ q, next, error }); return () => {}; } };
    throw new Error(name);
  });
  return { api, calls, streams };
}
test('DEP2 client never treats browser return as payment confirmation and uses the emulator-bound Functions instance', async () => {
  for (const state of ['processing', 'paid']) {
    const x = service(state); assert.equal(await x.api.payForReservation('reservation'), state);
    assert.equal(x.calls.filter(c => c.browser).length, 0);
  }
  const x = service(); assert.equal(await x.api.payForReservation('reservation'), 'open');
  assert.equal(x.calls.filter(c => c.browser).length, 1);
  assert.deepEqual(x.calls[0].data, { reservationId: 'reservation' });
  const bad = service('open', 'https://checkout.stripe.com.evil.test/pay');
  await assert.rejects(bad.api.payForReservation('reservation'), /Invalid Stripe/);
});
test('DEP2 private receipt links reject non-Stripe and non-HTTPS URLs; history queries remain scoped to one reservation', () => {
  const x = service(); let result;
  x.api.subscribeToPaymentReceipt('reservation', value => { result = value; }, assert.fail);
  for (const url of ['https://evil.test/receipt', 'http://pay.stripe.com/receipts/x', 'javascript:alert(1)', null]) {
    x.streams[0].next({ docs: [{ data: () => ({ receiptUrl: url }) }] }); assert.equal(result, null);
  }
  x.streams[0].next({ docs: [{ data: () => ({ receiptUrl: 'https://pay.stripe.com/receipts/x' }) }] });
  assert.equal(result, 'https://pay.stripe.com/receipts/x');
  x.api.subscribeToPaymentHistory('reservation', () => {}, assert.fail);
  assert.deepEqual(x.streams[1].q[0].slice(1), ['reservations', 'reservation', 'paymentHistory']);
});
test('DEP2 lenders subscribe to sanitized history only, never borrower receipts', () => {
  let privateReads = 0, publicReads = 0;
  const resolve = name => {
    if (name === 'react') return { useState: () => [null, () => {}], useEffect: fn => fn() };
    if (name === 'react/jsx-runtime') return require(name);
    if (name === '@/constants/colors') return { COLORS: {} };
    if (name === 'react-native') return { StyleSheet: { create: x => x } };
    if (name === '@/services/stripe-service') return { subscribeToPaymentHistory: () => { publicReads++; }, subscribeToPaymentReceipt: () => { privateReads++; } };
    throw new Error(name);
  };
  load('components/reservations/ReservationPaymentHistory.tsx', resolve).default({ reservationId: 'reservation', role: 'lender' });
  assert.equal(publicReads, 1); assert.equal(privateReads, 0);
});
test('DEP2 transaction history displays correct amounts and makes Firebase failures visible', () => {
  const x = service();
  const render = error => {
    let hooks = 0;
    const state = { id: 'reservation', rows: [{ id: 'paid', type: 'payment_paid', totalAmountCents: 5602, rentalAmountCents: 3087, depositAmountCents: 2515 }], error };
    const native = tag => function Native({ children }) { return React.createElement(tag, null, children); };
    const resolve = name => {
      if (name === 'react') return { ...React, useState: () => [hooks++ === 0 ? state : null, () => {}] };
      if (name === 'react/jsx-runtime') return require(name);
      if (name === 'react-native') return { Text: native('span'), View: native('div'), Pressable: native('button'), StyleSheet: { create: y => y } };
      if (name === '@/constants/colors') return { COLORS: {} };
      if (name === '@/services/stripe-service') return x.api;
      throw new Error(name);
    };
    const Component = load('components/reservations/ReservationPaymentHistory.tsx', resolve).default;
    return renderToStaticMarkup(React.createElement(Component, { reservationId: 'reservation', role: 'borrower' }));
  };
  const html = render(false); assert(html.includes('$56.02')); assert(html.includes('$30.87')); assert(html.includes('$25.15'));
  assert(render(true).includes('Payment history could not be loaded'));
});
