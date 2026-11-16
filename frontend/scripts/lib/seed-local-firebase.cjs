const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { config, root, adminRequire, environmentHelpers, localAdminEnvironment } = require('./local-firebase.cjs');
const accounts = [
  { uid: 'demo-lender', email: 'lender@sharedshed.test', displayName: 'Demo Lender', username: 'demo_lender' },
  { uid: 'demo-borrower', email: 'borrower@sharedshed.test', displayName: 'Demo Borrower', username: 'demo_borrower' },
];
const password = 'SharedShedLocal123!';
async function seedLocalFirebase(host = '127.0.0.1') {
  environmentHelpers().resolveFirebaseEnvironment('emulator', host, 'web');
  localAdminEnvironment(); // Must run before creating any Admin SDK client.
  const A = adminRequire('firebase-admin/app');
  const { getFirestore, Timestamp } = adminRequire('firebase-admin/firestore');
  const { getAuth } = adminRequire('firebase-admin/auth');
  const { getStorage } = adminRequire('firebase-admin/storage');
  const app = A.initializeApp({ projectId: config.projectId, storageBucket: config.storageBucket }, `seed-${randomUUID()}`);
  const db = getFirestore(app), auth = getAuth(app), bucket = getStorage(app).bucket();
  try {
    for (const account of accounts) {
      try { await auth.getUser(account.uid); }
      catch (error) { if (error.code !== 'auth/user-not-found') throw error;
        await auth.createUser({ uid: account.uid, email: account.email, displayName: account.displayName, password, emailVerified: true }); }
      const userRef = db.doc(`users/${account.uid}`), usernameRef = db.doc(`usernames/${account.username}`);
      await db.runTransaction(async tx => {
        const user = await tx.get(userRef), username = await tx.get(usernameRef);
        if (username.exists && username.data().uid !== account.uid) throw new Error('Local fixture username belongs to another test account.');
        if (!user.exists) tx.create(userRef, { uid: account.uid, displayName: account.displayName, username: account.username, bio: 'Synthetic local test account.',
          location: 'Local emulator', photoURL: null, rating: null, activeListingCount: 0, onboardingCompleted: true, createdAt: Timestamp.now(), updatedAt: Timestamp.now() });
        if (!username.exists) tx.create(usernameRef, { uid: account.uid, updatedAt: Timestamp.now() });
      });
    }
    const owner = (await db.doc('users/demo-lender').get()).data();
    for (const [id, fit, title] of [['demo-standard-drill', 'standard', 'Demo standard drill'], ['demo-large-ladder', 'large', 'Demo large ladder'], ['demo-oversized-bench', 'oversized', 'Demo oversized bench']]) {
      if ((await db.doc(`listings/${id}`).get()).exists) continue;
      const filePath = `listings/demo-lender/${id}/0.png`, file = bucket.file(filePath);
      let token;
      if ((await file.exists())[0]) token = (await file.getMetadata())[0].metadata?.firebaseStorageDownloadTokens;
      else { token = randomUUID(); await file.save(fs.readFileSync(path.join(root, 'frontend/assets/images/icon.png')), {
        resumable: false, metadata: { contentType: 'image/png', metadata: { firebaseStorageDownloadTokens: token } }, preconditionOpts: { ifGenerationMatch: 0 },
      }); }
      if (!token) throw new Error('Existing fixture photo has no download token; it was not overwritten.');
      const url = `http://${host}:${config.ports.storage}/v0/b/${config.storageBucket}/o/${encodeURIComponent(filePath)}?alt=media&token=${token}`;
      await db.doc(`listings/${id}`).create({ listingId: id, ownerUid: 'demo-lender', ownerUsername: owner.username, ownerDisplayName: owner.displayName,
        ownerProfilePhoto: owner.photoURL, ownerRating: owner.rating, ownerReviewCount: 0, ownerMemberSince: owner.createdAt,
        title, description: 'Synthetic item for local Smart Locker testing only.', category: 'power_tools', condition: 'Good', ratePerDay: 5, deposit: null,
        lockerOnly: fit !== 'oversized', lockerFit: fit, imageUrls: [url], unavailableDateRanges: [], status: 'available',
        averageRating: null, reviewCount: 0, createdAt: Timestamp.now(), updatedAt: Timestamp.now() });
    }
    for (let number = 1; number <= 4; number++) {
      const ref = db.doc(`lockers/locker_${number}`);
      if (!(await ref.get()).exists) await ref.create({ lockerId: ref.id, lockerNumber: number, sizeClass: number === 1 ? 'large' : 'standard', configurationVersion: 2,
        dimensionsInches: { width: 13.3, height: number === 1 ? 39.3 : number === 2 ? 15.7 : 15.4, depth: 18 }, dimensionsVerified: false,
        status: 'available', currentReservationId: null, currentUserUid: null });
    }
    const rollout = db.doc('lockerConfiguration/current');
    if (!(await rollout.get()).exists) await rollout.create({ enabled: true, policyVersion: 2 });
  } finally { await db.terminate(); await A.deleteApp(app); }
}
module.exports = { seedLocalFirebase, accounts, password };
