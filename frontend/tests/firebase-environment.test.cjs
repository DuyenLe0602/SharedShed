/* global __dirname */
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const configuration = require('../lib/firebase-emulator-config.json');
const { environmentHelpers } = require('../scripts/lib/local-firebase.cjs');
const { resolveFirebaseEnvironment: resolve, checkFirebaseEmulators: check } = environmentHelpers();

test('production remains default; typo, public host, mixed mode and native loopback fail closed', () => {
  assert.equal(resolve(undefined, undefined, 'web').mode, 'production');
  assert.equal(resolve('production', undefined, 'ios').projectId, 'sharedshed-a21bd');
  for (const [mode, host, platform] of [['emulatr', undefined, 'web'], [undefined, '127.0.0.1', 'web'],
    ['emulator', undefined, 'web'], ['emulator', 'sharedshed-a21bd.firebaseapp.com', 'web'], ['emulator', 'https://192.168.1.2', 'web'],
    ['emulator', '0.0.0.0', 'web'], ['emulator', '010.0.0.1', 'web'], ['emulator', '192.168.001.2', 'web'],
    ['emulator', '192.168.1.256', 'web'], ['emulator', '192.168.1.2:8187', 'web'], ['emulator', '127.0.0.1', 'ios']]) assert.throws(() => resolve(mode, host, platform));
  assert.equal(resolve('emulator', '192.168.1.2', 'ios').host, '192.168.1.2');
});
function responses(fail) {
  return async (url, init) => {
    assert.match(url, /^http:\/\/127\.0\.0\.1:\d+\//);
    if (url.includes(`:${configuration.ports.hub}`)) return { status: 200, json: async () => Object.fromEntries(['auth', 'firestore', 'storage', 'functions'].map(name => [name, { port: configuration.ports[name] }])) };
    if (fail && url.includes(`:${configuration.ports[fail]}`)) throw new Error('offline');
    const status = url.includes(`:${configuration.ports.auth}`) ? 200 : url.includes(`:${configuration.ports.functions}`) ? 401 : 403;
    if (url.includes(`:${configuration.ports.functions}`)) { assert.equal(init.headers.Authorization, undefined); assert.equal(init.method, 'POST'); }
    return { status, json: async () => ({}) };
  };
}
test('all required emulator failures block readiness without any production fallback', async () => {
  const env = resolve('emulator', '127.0.0.1', 'web');
  await check(env, responses());
  for (const name of ['auth', 'firestore', 'storage', 'functions']) await assert.rejects(check(env, responses(name)), /fallback is disabled/);
  await assert.rejects(check(env, async () => ({ status: 200, json: async () => ({}) })), /missing or has the wrong port/);
  await assert.rejects(check(env, async () => ({ status: 404, json: async () => ({}) })), /unavailable or incorrectly configured/);
});
function bootstrap(mode, host, platform = 'web', existingProject) {
  const calls = [], app = { name: '[DEFAULT]', options: { projectId: existingProject } };
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(path.resolve(__dirname, '../lib/firebase.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const context = { exports, process: { env: { EXPO_PUBLIC_FIREBASE_MODE: mode, EXPO_PUBLIC_FIREBASE_EMULATOR_HOST: host } }, console: { info() {} },
    require(name) {
      if (name === './firebase-auth') return { getFirebaseAuth: (...args) => { calls.push(['getAuth', ...args.slice(1)]); return { app }; } };
      if (name === './firebase-environment') return { resolveFirebaseEnvironment: resolve };
      if (name === 'react-native') return { Platform: { OS: platform } };
      if (name === 'firebase/app') return { getApps: () => existingProject ? [app] : [], initializeApp: options => { calls.push(['initialize', options.projectId]); app.options = options; return app; } };
      const entries = { 'firebase/auth': ['getAuth', 'connectAuthEmulator'], 'firebase/firestore': ['getFirestore', 'connectFirestoreEmulator'],
        'firebase/storage': ['getStorage', 'connectStorageEmulator'], 'firebase/functions': ['getFunctions', 'connectFunctionsEmulator'] };
      assert(name in entries);
      return Object.fromEntries(entries[name].map(key => [key, (...args) => { calls.push([key, ...args.slice(1)]); return { app }; }]));
    },
  };
  try { vm.runInNewContext(code, context); return { calls, exports }; } catch (error) { return { calls, error }; }
}
test('bootstrap connects all four SDKs to the demo project and keeps production initialization unchanged', () => {
  const emulator = bootstrap('emulator', '192.168.1.2', 'ios'); assert.equal(emulator.error, undefined);
  assert.deepEqual(emulator.calls.filter(call => call[0].startsWith('connect')).map(call => call[0]).sort(), ['connectAuthEmulator', 'connectFirestoreEmulator', 'connectFunctionsEmulator', 'connectStorageEmulator']);
  assert.equal(emulator.exports.auth.app.options.projectId, configuration.projectId);
  const production = bootstrap(); assert.equal(production.error, undefined); assert.equal(production.calls[0][1], 'sharedshed-a21bd');
  assert(!production.calls.some(call => call[0].startsWith('connect')));
  const malformed = bootstrap('emulator', 'google.com'); assert(malformed.error); assert.equal(malformed.calls.length, 0);
  const stale = bootstrap('emulator', '127.0.0.1', 'web', 'sharedshed-a21bd'); assert(stale.error); assert.equal(stale.calls.length, 0);
});


test('Stripe Sandbox startup requires both local secrets before staging or starting services', () => {
  const source = fs.readFileSync(path.resolve(__dirname, '../scripts/lib/local-firebase.cjs'), 'utf8');
  const staged = new Error('staging reached');
  function prepare(contents, options = { stripeSandbox: true }) {
    const context = { module: { exports: {} }, __dirname: path.resolve(__dirname, '../scripts/lib'), process,
      require(name) {
        if (name === 'node:fs') return { readFileSync() { if (contents === null) throw new Error('private filesystem detail'); return contents; },
          mkdtempSync() { throw staged; } };
        if (name === '../../lib/firebase-emulator-config.json') return configuration;
        return require(name);
      } };
    vm.runInNewContext(source, context);
    return context.module.exports.prepareEmulators(options);
  }
  for (const [contents, name] of [
    ['', 'STRIPE_SECRET_KEY'], ['STRIPE_SECRET_KEY=sk_test_fixture', 'STRIPE_WEBHOOK_SECRET'],
    ['STRIPE_SECRET_KEY=sk_live_fixture\nSTRIPE_WEBHOOK_SECRET=whsec_fixture', 'STRIPE_SECRET_KEY'],
    ['STRIPE_SECRET_KEY=sk_test_fixture\nSTRIPE_WEBHOOK_SECRET=wrong_private_value', 'STRIPE_WEBHOOK_SECRET'],
  ]) {
    assert.throws(() => prepare(contents), error => error.message.includes(name) && !error.message.includes('wrong_private_value'));
  }
  assert.throws(() => prepare(null), error => /readable functions\/\.secret\.local/.test(error.message) && !error.message.includes('private filesystem detail'));
  assert.throws(() => prepare('STRIPE_SECRET_KEY="sk_test_fixture"\nSTRIPE_WEBHOOK_SECRET="whsec_fixture"'), error => error === staged);
  // Default offline mode never reads private credentials and still reaches staging.
  assert.throws(() => prepare(null, {}), error => error === staged);
});
