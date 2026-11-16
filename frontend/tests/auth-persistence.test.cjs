const assert = require('node:assert/strict');
const { test } = require('node:test');
const path = require('node:path');
const { load } = require('./helpers/pickup-assignment.cjs');
const nativeAuth = require(path.resolve(__dirname, '../node_modules/@firebase/auth/dist/rn/index.js'));
function native(storage, initializeAuth, getAuth = () => 'existing') {
  return load('lib/firebase-auth.native.ts', {
    '@react-native-async-storage/async-storage': { __esModule: true, default: storage },
    'firebase/auth': { getReactNativePersistence: nativeAuth.getReactNativePersistence, initializeAuth, getAuth },
  }).getFirebaseAuth;
}
test('native Auth uses Firebase LOCAL persistence and restores scoped AsyncStorage values', async () => {
  const values = new Map(), storage = { getItem: async k => values.get(k) ?? null, setItem: async(k,v) => { values.set(k,v); }, removeItem: async k => { values.delete(k); } };
  const create = native(storage, (_app, options) => new options.persistence());
  const first = create({ options: { projectId: 'demo-first' } });
  assert.equal(first.type, 'LOCAL'); assert.equal(await first._isAvailable(), true);
  await first._set('firebase:authUser:fake:[DEFAULT]', { uid: 'synthetic' });
  const restarted = create({ options: { projectId: 'demo-first' } });
  assert.deepEqual(await restarted._get('firebase:authUser:fake:[DEFAULT]'), { uid: 'synthetic' });
  const other = create({ options: { projectId: 'demo-other' } });
  assert.equal(await other._get('firebase:authUser:fake:[DEFAULT]'), null);
  await restarted._remove('firebase:authUser:fake:[DEFAULT]');assert.equal(await first._get('firebase:authUser:fake:[DEFAULT]'), null);
});
test('native initialization tolerates Fast Refresh but does not hide other initialization failures', () => {
  assert.equal(native({}, () => { throw { code: 'auth/already-initialized' }; })({ options: { projectId: 'demo-test' } }), 'existing');
  assert.throws(() => native({}, () => { throw new Error('initialization failed'); })({ options: { projectId: 'demo-test' } }), /initialization failed/);
});
test('web Auth keeps Firebase defaults without importing native storage', () => {
  const app = {}, auth = {};
  const helper = load('lib/firebase-auth.ts', { 'firebase/auth': { getAuth: given => { assert.equal(given, app); return auth; } } });
  assert.equal(helper.getFirebaseAuth(app), auth);
});
