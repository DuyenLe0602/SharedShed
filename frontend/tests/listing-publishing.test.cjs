/* global __dirname */
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { seedLocalFirebase, password } = require('../scripts/lib/seed-local-firebase.cjs');
const { config, environmentHelpers } = require('../scripts/lib/local-firebase.cjs');
assert.equal(process.env.GCLOUD_PROJECT, config.projectId, 'Only run under the local demo emulator launcher.');
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, `127.0.0.1:${config.ports.firestore}`);
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, `127.0.0.1:${config.ports.auth}`);
process.env.EXPO_PUBLIC_FIREBASE_MODE = 'emulator'; process.env.EXPO_PUBLIC_FIREBASE_EMULATOR_HOST = '127.0.0.1';
const loaded = new Map();
function load(file) {
  if (loaded.has(file)) return loaded.get(file);
  const exports = {};
  const source = fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021, esModuleInterop: true } }).outputText;
  const resolve = name => {
    if (name === 'react-native') return { Platform: { OS: 'web' } };
    if (name === './firebase-auth') return load('lib/firebase-auth.ts');
    if (name === './firebase-environment') return environmentHelpers();
    if (name === '@/lib/firebase') return load('lib/firebase.ts');
    if (name.startsWith('@/')) return load(`${name.slice(2)}.ts`);
    if (name === 'expo-crypto') return require('node:crypto');
    return require(name);
  };
  new Function('exports', 'require', 'console', compiled)(exports, resolve, { log() {}, info() {}, warn() {}, error() {} });
  loaded.set(file, exports); return exports;
}

test('complete publishing, image upload, edit, reservation approval and code generation use real emulator SDK connections', async t => {
  await seedLocalFirebase();
  const { auth, db, storage, firebaseEnvironment } = load('lib/firebase.ts');
  const A = require('firebase/auth'), F = require('firebase/firestore'), S = require('firebase/storage');
  const publish = load('services/listing-service.ts'), management = load('services/listing-management.ts'), reservations = load('services/reservation-service.ts');
  const image = fs.readFileSync(path.resolve(__dirname, '../assets/images/icon.png')).toString('base64');
  const photos = [{ uri: `data:image/png;base64,${image}`, mimeType: 'image/png' }];
  const login = async email => { await A.signOut(auth); await A.signInWithEmailAndPassword(auth, email, password); };
  const profile = async () => (await F.getDocFromServer(F.doc(db, 'users', auth.currentUser.uid))).data();
  const draft = fit => ({ title: `Published ${fit} item`, description: 'A synthetic item published through the complete application service.',
    category: 'power_tools', condition: 'Good', ratePerDay: '5', deposit: '', lockerOnly: fit !== 'oversized', lockerFit: fit });
  try {
    await environmentHelpers().checkFirebaseEmulators(firebaseEnvironment);
    assert.equal(auth.app.options.projectId, config.projectId); assert.equal(auth.emulatorConfig.port, config.ports.auth);
    await login('lender@sharedshed.test');
    await assert.rejects(A.signInWithEmailAndPassword(auth, 'not-a-local-account@sharedshed.test', 'invalid-password'));
    const published = {};
    for (const fit of ['standard', 'large', 'oversized']) await t.test(`full publishing persists ${fit} fit and its uploaded photo`, async () => {
      const id = await publish.createListing(draft(fit), photos, await profile());
      const data = (await F.getDocFromServer(F.doc(db, 'listings', id))).data();
      assert.equal(data.lockerFit, fit); assert.equal(data.ownerUid, 'demo-lender');
      const url = new URL(data.imageUrls[0]); assert.equal(url.hostname, '127.0.0.1'); assert.equal(url.port, String(config.ports.storage));
      assert(url.pathname.includes(config.storageBucket)); assert((await S.getBytes(S.ref(storage, data.imageUrls[0]))).byteLength > 0);
      published[fit] = { ...data, listingId: id };
    });
    await t.test('editing with a new photo persists through the actual manageListing callable', async () => {
      const item = published.standard;
      await management.saveListingEdit(item, { ...draft('standard'), title: 'Edited standard item' }, photos, []);
      const updated = (await F.getDocFromServer(F.doc(db, 'listings', item.listingId))).data();
      assert.equal(updated.title, 'Edited standard item'); assert.equal(updated.lockerFit, 'standard'); assert.equal(updated.managementVersion, 1);
      assert.notEqual(updated.imageUrls[0], item.imageUrls[0]);
      assert((await S.getBytes(S.ref(storage, item.imageUrls[0]))).byteLength > 0, 'Original image remains accessible.');
    });
    for (const [fit, expected] of [['standard', 'locker_2'], ['large', 'locker_1']]) await t.test(`${fit} reservation approves with a compatible locker and immediate 24-hour access`, async () => {
      await login('borrower@sharedshed.test');
      const id = await reservations.requestListingDates(published[fit].listingId, '2026-12-01', '2026-12-02', 'smart_locker');
      await login('lender@sharedshed.test'); await reservations.respondToReservation(id, 'approved');
      const reservation = (await F.getDocFromServer(F.doc(db, 'reservations', id))).data();
      assert.equal(reservation.status, 'approved'); assert.equal(reservation.lockerId, expected); assert.equal(reservation.lockerFitSnapshot, fit);
      const codes = await F.getDocs(F.query(F.collection(db, 'passcodes'), F.where('userUid', '==', auth.currentUser.uid),
        F.where('reservationId', '==', id), F.where('status', '==', 'active')));
      assert.equal(codes.size, 1); const code = codes.docs[0].data(); assert.match(code.code, /^\d{6}$/);
      assert.equal(code.expiresAt.toMillis() - code.validFrom.toMillis(), 86400000);
      const retry = await reservations.retrySmartLockerSetup(id); assert.equal(retry.passcode, code.code);
      await seedLocalFirebase();
      const locker = (await F.getDocFromServer(F.doc(db, 'lockers', expected))).data();
      assert.equal(locker.currentReservationId, id, 'Re-seeding must preserve assigned local lockers.');
      assert.equal((await F.getDocFromServer(F.doc(db, 'reservations', id))).data().status, 'approved');
    });
    await t.test('oversized published items cannot request Smart Locker pickup', async () => {
      await login('borrower@sharedshed.test');
      await assert.rejects(reservations.requestListingDates(published.oversized.listingId, '2026-12-01', '2026-12-02', 'smart_locker'), /too large/);
    });
  } finally { await A.signOut(auth); await F.terminate(db); await require('firebase/app').deleteApp(auth.app); }
});
