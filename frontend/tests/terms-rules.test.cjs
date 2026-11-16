const assert = require('node:assert/strict');
const { test } = require('node:test');
const F = require('firebase/firestore'), App = require('firebase/app');
const { adminRequire } = require('./helpers/locker-backend.cjs');
const { load } = require('./helpers/pickup-assignment.cjs');
const { CURRENT_TERMS_VERSION } = load('constants/terms.ts', {});
const A = adminRequire('firebase-admin/app'), AF = adminRequire('firebase-admin/firestore');
const projectId = process.env.SHAREDSHED_TEST_PROJECT;
assert.match(projectId ?? '', /^demo-/);
assert.match(process.env.FIRESTORE_EMULATOR_HOST ?? '', /^127\.0\.0\.1:\d+$/);
const admin = A.initializeApp({ projectId }, 'terms-rules-fixtures'), db = AF.getFirestore(admin);
const apps = [], clients = {}, uid = `terms-${Date.now()}`;
for (const role of ['owner','other','anonymous']) {
  const app = App.initializeApp({ projectId, apiKey:'emulator', appId:'emulator' },role);apps.push(app);
  const client = F.getFirestore(app);clients[role] = client;
  const [host,port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  const options = role === 'anonymous' ? undefined : { mockUserToken: { sub:role==='owner'?uid:uid+'-other', user_id:role==='owner'?uid:uid+'-other' } };
  F.connectFirestoreEmulator(client,host,Number(port),options);
}
F.setLogLevel('silent');
const ref = (role,id=uid) => F.doc(clients[role],'termsAcceptances',id);
const fields = () => ({ acceptedTermsVersion:CURRENT_TERMS_VERSION, acceptedTermsAt:F.serverTimestamp() });
const denied = work => assert.rejects(work,error=>error.code==='permission-denied');
test('private server-timestamped Terms acceptance rules',async t=>{
  try {
    await t.test('own missing acceptance can be read; anonymous and cross-account reads/writes are denied',async()=>{
      assert.equal((await F.getDoc(ref('owner'))).exists(),false);
      await denied(F.getDoc(ref('anonymous')));await denied(F.getDoc(ref('other')));
      await denied(F.setDoc(ref('anonymous'),fields()));await denied(F.setDoc(ref('other'),fields()));
      await denied(F.getDocs(F.collection(clients.owner,'termsAcceptances')));
    });
    await t.test('invalid versions, client timestamps, missing fields, and extra fields cannot be accepted',async()=>{
      await denied(F.setDoc(ref('owner'),{...fields(),acceptedTermsVersion:'older'}));
      await denied(F.setDoc(ref('owner'),{...fields(),acceptedTermsAt:F.Timestamp.fromMillis(0)}));
      await denied(F.setDoc(ref('owner'),{acceptedTermsVersion:CURRENT_TERMS_VERSION}));
      await denied(F.setDoc(ref('owner'),{...fields(),admin:true}));
    });
    await t.test('valid acceptance persists and its timestamp cannot be rewritten or deleted',async()=>{
      await F.setDoc(ref('owner'),fields());
      const saved=(await db.doc('termsAcceptances/'+uid).get()).data();
      assert.equal(saved.acceptedTermsVersion,CURRENT_TERMS_VERSION);assert(saved.acceptedTermsAt instanceof AF.Timestamp);
      assert.equal((await F.getDocFromServer(ref('owner'))).data().acceptedTermsAt.toMillis(),saved.acceptedTermsAt.toMillis());
      await denied(F.setDoc(ref('owner'),fields()));await denied(F.deleteDoc(ref('owner')));
    });
    await t.test('an older version can be renewed once using a new server timestamp',async()=>{
      await db.doc('termsAcceptances/'+uid).set({acceptedTermsVersion:'older-version',acceptedTermsAt:AF.Timestamp.fromMillis(0)});
      await F.setDoc(ref('owner'),fields());const data=(await F.getDocFromServer(ref('owner'))).data();
      assert.equal(data.acceptedTermsVersion,CURRENT_TERMS_VERSION);assert(data.acceptedTermsAt.toMillis()>0);
      await denied(F.setDoc(ref('owner'),fields()));
    });
    await t.test('removed moderation collections and fields grant no client authority',async()=>{
      await denied(F.updateDoc(ref('owner'),{status:'banned'}));
      for(const location of ['accountAccess/synthetic','accountAccessAudit/synthetic','termsAcceptances/'+uid+'/appeals/1']){
        await denied(F.setDoc(F.doc(clients.owner,location),{status:'active'}));
      }
    });
  } finally {
    await Promise.all(Object.values(clients).map(F.terminate));await Promise.all(apps.map(App.deleteApp));await db.terminate();await A.deleteApp(admin);
  }
});
