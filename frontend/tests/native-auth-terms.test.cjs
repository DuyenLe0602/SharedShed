/* Actual Firebase React Native Auth entry point with an AsyncStorage-compatible
 * adapter, against disposable emulators. Physical-device storage still needs QA. */
const assert = require('node:assert/strict');
const { test } = require('node:test');
const path = require('node:path');
const fs = require('node:fs'), ts = require('typescript');
// Use the SDK's JS realm so Firestore sees ordinary objects from real services.
function load(file, dependencies) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021, esModuleInterop: true },
  }).outputText;
  new Function('exports','require',code)(exports,name=>{assert(name in dependencies,name);return dependencies[name];});return exports;
}
const App = require('firebase/app'), F = require('firebase/firestore');
const Auth = require(path.resolve(__dirname, '../node_modules/@firebase/auth/dist/rn/index.js'));
const { adminRequire } = require('./helpers/locker-backend.cjs');
const Admin = adminRequire('firebase-admin/app'), AdminAuth = adminRequire('firebase-admin/auth');
const projectId = process.env.SHAREDSHED_TEST_PROJECT;
assert.match(projectId ?? '', /^demo-/);
for (const key of ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST']) assert.match(process.env[key] ?? '', /^127\.0\.0\.1:\d+$/);
const policy = load('constants/terms.ts', {}), utils = load('utils/terms.ts', { '@/constants/terms': policy });
const values = new Map();
const storage = { getItem: async k => values.get(k) ?? null, setItem: async(k,v) => { values.set(k,v); }, removeItem: async k => { values.delete(k); } };
const native = load('lib/firebase-auth.native.ts', { 'firebase/auth': Auth, '@react-native-async-storage/async-storage': { __esModule: true, default: storage } });
const config = { projectId, apiKey: 'emulator', appId: 'emulator' };
let app, auth, db;
async function boot() {
  app = App.initializeApp(config, 'native-terms-restart');auth = native.getFirebaseAuth(app);
  Auth.connectAuthEmulator(auth, 'http://' + process.env.FIREBASE_AUTH_EMULATOR_HOST, { disableWarnings: true });
  db = F.getFirestore(app);const [host,port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');F.connectFirestoreEmulator(db,host,Number(port));
  await auth.authStateReady();
}
async function stop() { await F.terminate(db);await App.deleteApp(app); }
function service() { return load('services/terms.ts', {
  '@/lib/firebase': { auth,db }, '@/constants/terms':policy,'@/utils/terms':utils,
  'firebase/firestore':F,'firebase/auth':Auth,
}); }
async function account() { const s=await F.getDocFromServer(F.doc(db,'termsAcceptances',auth.currentUser.uid));return s.exists()?s.data():null; }
test('native sessions and Terms survive restart; decline clears the persisted session', async t => {
  const admin = Admin.initializeApp({ projectId }, 'native-terms-fixtures');
  try {
    await boot();
    await t.test('new account must accept and acceptance survives Auth reinitialization', async()=>{
      await Auth.createUserWithEmailAndPassword(auth,`native-new-${Date.now()}@example.test`,'SyntheticLocal123!');
      const uid=auth.currentUser.uid;assert.equal(utils.termsDestination(true,await account(),false),'/terms');
      await service().acceptCurrentTerms();const accepted=await account();assert.equal(accepted.acceptedTermsVersion,policy.CURRENT_TERMS_VERSION);
      const time=accepted.acceptedTermsAt.toMillis();
      await stop();await boot();assert.equal(auth.currentUser.uid,uid);
      assert.equal(utils.termsDestination(true,await account(),true),'/(tabs)/home');
      await service().acceptCurrentTerms();assert.equal((await account()).acceptedTermsAt.toMillis(),time);
    });
    await t.test('existing unaccepted account is gated and decline remains signed out after restart',async()=>{
      await Auth.signOut(auth);
      const email=`native-existing-${Date.now()}@example.test`,password='SyntheticLocal123!';
      await AdminAuth.getAuth(admin).createUser({email,password});await Auth.signInWithEmailAndPassword(auth,email,password);
      assert.equal(utils.termsDestination(true,await account(),true),'/terms');
      await service().declineTerms();assert.equal(auth.currentUser,null);
      await stop();await boot();assert.equal(auth.currentUser,null);
      assert.equal(utils.termsDestination(false,null,true),'/(auth)/login');
      await assert.rejects(F.getDocFromServer(F.doc(db,'listings','denied-after-decline')),error=>error.code==='permission-denied');
      await Auth.signInWithEmailAndPassword(auth,email,password);assert.equal(await account(),null);
      await service().acceptCurrentTerms();assert.equal(utils.termsDestination(true,await account(),true),'/(tabs)/home');
    });
  } finally { if(app)await stop();await Admin.deleteApp(admin); }
});
