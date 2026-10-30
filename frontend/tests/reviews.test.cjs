// Run from frontend with npm run test:integration, or against an existing emulator:
// FIRESTORE_EMULATOR_HOST=127.0.0.1:8187 node --test tests/reviews.test.cjs
// Start it with the demo-sharedshed-deferred project and the repository rules.
/* global __dirname */
const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");
const ts = require("typescript");
const F = require("firebase/firestore");
const { initializeApp, deleteApp } = require("firebase/app");

assert.match(process.env.FIRESTORE_EMULATOR_HOST ?? "", /^(127\.0\.0\.1|localhost):\d+$/,
  "These tests require a local Firestore emulator.");
const projectId = process.env.SHAREDSHED_TEST_PROJECT ?? "demo-sharedshed-deferred";
assert(projectId.startsWith("demo-"), "Never run review fixtures against production.");
const adminRequire = createRequire(path.resolve(__dirname, "../../functions/package.json"));
const { initializeApp: initializeAdmin, deleteApp: deleteAdmin } = adminRequire("firebase-admin/app");
const { getFirestore, Timestamp } = adminRequire("firebase-admin/firestore");
const adminApp = initializeAdmin({ projectId }, "review-tests");
const admin = getFirestore(adminApp);
const prefix = `review-test-${Date.now()}`;
const owner = `${prefix}-owner`, borrower = `${prefix}-borrower`, other = `${prefix}-other`;
const apps = [], clients = {};
const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(":");
for (const uid of [owner, borrower, other, "anonymous"]) {
  const app = initializeApp({ projectId, apiKey: "emulator", appId: "emulator" }, uid);
  apps.push(app);
  clients[uid] = F.getFirestore(app);
  F.connectFirestoreEmulator(clients[uid], host, Number(port), uid === "anonymous" ? {}
    : { mockUserToken: { sub: uid, user_id: uid } });
}
F.setLogLevel("silent");

function loadModule(file, resolve) {
  const source = fs.readFileSync(path.resolve(__dirname, "..", file), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const exports = {};
  new Function("exports", "require", compiled)(exports, resolve);
  return exports;
}

let lockerBackend;
function backend() {
  if (lockerBackend) return lockerBackend;
  // Run the real callable handlers against the same local Firestore. No deployed
  // Cloud Function or production Firebase configuration is used by these tests.
  const load = filename => {
    const source = fs.readFileSync(path.resolve(__dirname, "../../functions/src", filename), "utf8");
    const compiled = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021 },
    }).outputText;
    const exports = {};
    new Function("exports", "require", compiled)(exports, name => {
      if (name === "firebase-admin/app") return { initializeApp: () => adminApp };
      if (name === "firebase-admin/firestore") return { ...adminRequire(name), getFirestore: () => admin };
      if (name.startsWith("./")) return load(`${name.slice(2)}.ts`);
      return adminRequire(name);
    });
    return exports;
  };
  lockerBackend = load("index.ts");
  return lockerBackend;
}

function services(uid, failNotifications = false, file = "services/review-service.ts") {
  const resolve = id => {
    if (id === "@/lib/firebase") return { auth: { currentUser: uid ? { uid } : null }, db: clients[uid ?? "anonymous"] };
    if (id === "firebase/firestore") return F;
    if (id === "firebase/storage") return require("firebase/storage");
    if (id === "expo-crypto") return {}; // Only backend code generates codes.
    if (id === "firebase/functions") return {
      getFunctions: () => ({}),
      httpsCallable: (_functions, name) => async data => ({
        data: await backend()[name].run({ auth: { uid }, data }),
      }),
    };
    if (id === "@/types/review") return loadModule("types/review.ts", resolve);
    if (id === "@/services/notifications-service") return failNotifications
      ? { createNotification: async () => { throw new Error("Simulated notification failure"); } }
      : loadModule("services/notifications-service.ts", resolve);
    throw new Error(`Unexpected import: ${id}`);
  };
  return loadModule(file, resolve);
}
const lenderService = services(owner), borrowerService = services(borrower);
const id = name => `${prefix}-${name}`;
async function seed(name, status = "completed", pickupMethod = "in_person", overrides = {}) {
  const reservationId = id(name);
  await admin.doc(`reservations/${reservationId}`).set({
    reservationId, listingId: `listing-${reservationId}`, ownerUid: owner, borrowerUid: borrower,
    status, pickupMethod, lockerId: null, ...(pickupMethod === "smart_locker" ? { lockerFitSnapshot: "standard", paymentStatus: "paid", stripePaymentIntentId: "pi_emulator_fixture" } : {}), startDate: "2026-10-14", endDate: "2026-10-15",
    createdAt: Timestamp.now(), updatedAt: Timestamp.now(), ...overrides,
  });
  return reservationId;
}
function payload(reservationId, overrides = {}) {
  return { reservationId, reviewerUid: borrower, revieweeUid: owner, reviewerRole: "borrower",
    rating: 5, createdAt: F.serverTimestamp(), ...overrides };
}
async function lockerFixture(name, { status = "approved", assigned = false, lockerStatus = "reserved" } = {}) {
  const reservationId = await seed(name, status, "smart_locker");
  const lockerId = "locker_2";
  if (status === "pending") {
    const listingId = `listing-${reservationId}`;
    await admin.doc(`listings/${listingId}`).set({
      listingId, ownerUid: owner, title: "Shared drill", description: "Working drill for local tests.",
      category: "tools", condition: "Good", ratePerDay: 10, deposit: null, lockerOnly: true, lockerFit: "standard",
      imageUrls: ["emulator-image"], status: "available", createdAt: Timestamp.now(), updatedAt: Timestamp.now(),
      unavailableDateRanges: [{ reservationId, startDate: "2026-10-14", endDate: "2026-10-15", status: "pending" }],
    });
  }
  if (assigned) {
    await admin.doc(`lockers/${lockerId}`).set({ status: lockerStatus, currentReservationId: reservationId, currentUserUid: owner });
    await admin.doc(`reservations/${reservationId}`).update({ lockerId });
  }
  return { reservationId, lockerId };
}
let fixtureCode = 950000;
async function activeCode(reservationId, lockerId, purpose = "lender_dropoff", overrides = {}) {
  let code;
  do { code = String(++fixtureCode); } while ((await admin.doc(`passcodes/${code}`).get()).exists);
  await admin.doc(`passcodes/${code}`).set({
    passcodeId: code, code, reservationId, lockerId, purpose, status: "active",
    userUid: purpose === "lender_dropoff" ? owner : borrower,
    validFrom: Timestamp.fromMillis(Date.now() - 60000), expiresAt: Timestamp.fromMillis(Date.now() + 3600000),
    createdAt: Timestamp.now(), usedAt: null, ...overrides,
  });
  return code;
}
const lockerService = () => services(owner, false, "services/reservation-service.ts");
const reservationCodes = reservationId => admin.collection("passcodes").where("reservationId", "==", reservationId).get();

const ref = (uid, reservationId, reviewer = uid) => F.doc(clients[uid], "reviews", `${reservationId}_${reviewer}`);
const denied = operation => assert.rejects(operation, error => error.code === "permission-denied");
function observe(subscribe, predicate, label = "subscription") {
  return new Promise((resolve, reject) => {
    let unsubscribe = () => {};
    let last = "no events";
    const timeout = setTimeout(() => { unsubscribe(); reject(new Error(`${label} timed out (${last})`)); }, 10000);
    unsubscribe = subscribe(value => {
      last = Array.isArray(value) ? `${value.length} rows` : value ? "record" : "null";
      if (predicate(value)) { clearTimeout(timeout); unsubscribe(); resolve(value); }
    }, error => { clearTimeout(timeout); unsubscribe(); reject(error); });
  });
}

// Keep multi-event checks on one subscription and synchronize the initial
// snapshot before writing, rather than rapidly removing/re-adding watch targets.
function watch(subscribe) {
  let latest;
  let failure;
  const waiters = new Set();
  const stop = subscribe(value => {
    latest = value;
    for (const waiter of waiters) if (waiter.predicate(value)) { waiters.delete(waiter); clearTimeout(waiter.timer); waiter.resolve(value); }
  }, error => {
    failure = error;
    for (const waiter of waiters) { clearTimeout(waiter.timer); waiter.reject(error); }
    waiters.clear();
  });
  return {
    stop: () => { stop(); for (const waiter of waiters) { clearTimeout(waiter.timer); waiter.reject(new Error("Watch stopped")); } waiters.clear(); },
    next: predicate => {
      if (failure) return Promise.reject(failure);
      if (latest !== undefined && predicate(latest)) return Promise.resolve(latest);
      return new Promise((resolve, reject) => {
        const waiter = { predicate, resolve, reject, timer: null };
        waiter.timer = setTimeout(() => { waiters.delete(waiter); reject(new Error("Watch update timed out")); }, 10000);
        waiters.add(waiter);
      });
    },
  };
}

test("SharedShed review security and service integration", async t => {
  try {
    await admin.doc("lockerConfiguration/current").set({ enabled: true, policyVersion: 2 });
    for (let n = 1; n <= 4; n++) await admin.doc(`lockers/locker_${n}`).set({ status: "maintenance", currentReservationId: null, currentUserUid: null,
      sizeClass: n === 1 ? "large" : "standard", configurationVersion: 2 });
    const completed = await seed("completed");
    await t.test("borrower submits a 1-star review with an optional comment", async () => {
      await borrowerService.submitReview(completed, 1, "  Helpful lender  ");
      const data = (await F.getDocFromServer(ref(borrower, completed))).data();
      assert.equal(data.rating, 1); assert.equal(data.comment, "Helpful lender");
      assert.equal(data.revieweeUid, owner); assert.equal(data.reviewerRole, "borrower");
    });
    await t.test("lender submits a 5-star review without a comment", async () => {
      await lenderService.submitReview(completed, 5);
      const data = (await F.getDocFromServer(ref(owner, completed))).data();
      assert.equal(data.rating, 5); assert(!("comment" in data));
      assert.equal(data.revieweeUid, borrower); assert.equal(data.reviewerRole, "lender");
    });
    await t.test("new-review notification has exact body and recipient", async () => {
      const snapshot = await F.getDocFromServer(F.doc(clients[owner], "users", owner, "notifications", `review_${completed}_${borrower}`));
      assert.equal(snapshot.data().body, "You received a new 1-star review.");
      assert.equal(snapshot.data().type, "review_received");
    });
    await t.test("duplicate submissions are blocked by the service and rules", async () => {
      await assert.rejects(borrowerService.submitReview(completed, 5), /already reviewed/);
      await denied(F.setDoc(ref(borrower, completed), payload(completed)));
    });
    await t.test("simultaneous submissions create only one review", async () => {
      const reservation = await seed("concurrent");
      const outcomes = await Promise.allSettled([borrowerService.submitReview(reservation, 3), borrowerService.submitReview(reservation, 4)]);
      assert.equal(outcomes.filter(result => result.status === "fulfilled").length, 1);
      assert.equal((await admin.collection("reviews").where("reservationId", "==", reservation).get()).size, 1);
    });
    await t.test("review edits and deletes are denied to both participants", async () => {
      for (const uid of [borrower, owner]) {
        await denied(F.updateDoc(ref(uid, completed, borrower), { rating: 5 }));
        await denied(F.deleteDoc(ref(uid, completed, borrower)));
      }
    });
    for (const method of ["in_person", "smart_locker"]) {
      await t.test(`${method} completed reservation permits both reviews`, async () => {
        const reservation = await seed(`complete-${method}`, "completed", method);
        await borrowerService.submitReview(reservation, 5);
        await lenderService.submitReview(reservation, 1);
      });
      for (const status of ["pending", "approved", "checked_out", "ready_for_pickup", "ready_to_return", "ready_for_retrieval", "declined", "cancelled"]) {
        await t.test(`${method} ${status} cannot be reviewed by either participant`, async () => {
          const reservation = await seed(`${method}-${status}`, status, method);
          await denied(F.setDoc(ref(borrower, reservation), payload(reservation)));
          await denied(F.setDoc(ref(owner, reservation), payload(reservation, { reviewerUid: owner, revieweeUid: borrower, reviewerRole: "lender" })));
        });
      }
    }
    const invalid = await seed("invalid");
    const cases = [
      ["self review", { revieweeUid: borrower }], ["unrelated reviewee", { revieweeUid: other }],
      ["spoofed reviewer", { reviewerUid: owner }], ["incorrect role", { reviewerRole: "lender" }],
      ["unknown role", { reviewerRole: "guest" }], ["extra field", { approved: true }],
      ["overlong comment", { comment: "x".repeat(1001) }], ["null comment", { comment: null }],
      ["non-string comment", { comment: 5 }], ["forged timestamp", { createdAt: F.Timestamp.fromMillis(0) }],
      ...[0, 6, -1, 1.5, "5", true, null].map(rating => [`invalid rating ${JSON.stringify(rating)}`, { rating }]),
    ];
    for (const [name, changes] of cases) await t.test(`rules block ${name}`, () => denied(F.setDoc(ref(borrower, invalid), payload(invalid, changes))));
    await t.test("arbitrary document IDs cannot bypass duplicate protection", () => denied(F.setDoc(F.doc(clients[borrower], "reviews", id("arbitrary")), payload(invalid))));
    await t.test("missing reservation is denied", () => denied(F.setDoc(ref(borrower, id("missing")), payload(id("missing")))));
    await t.test("unrelated reviewer is denied", () => denied(F.setDoc(ref(other, invalid), payload(invalid, { reviewerUid: other }))));
    await t.test("unauthenticated creation and reads are denied", async () => {
      await denied(F.setDoc(ref("anonymous", invalid, borrower), payload(invalid)));
      await denied(F.getDocFromServer(ref("anonymous", completed, borrower)));
    });
    await t.test("self-owned reservation cannot be reviewed", async () => {
      const reservation = await seed("same-participant", "completed", "in_person", { ownerUid: borrower });
      await denied(F.setDoc(ref(borrower, reservation), payload(reservation, { revieweeUid: borrower })));
      await assert.rejects(borrowerService.submitReview(reservation, 3), /yourself/);
    });
    await t.test("missing required fields are denied", async () => {
      for (const key of ["reservationId", "reviewerUid", "revieweeUid", "reviewerRole", "rating", "createdAt"]) {
        const data = payload(invalid); delete data[key];
        await denied(F.setDoc(ref(borrower, invalid), data));
      }
    });
    await t.test("1000-character and empty comments work", async () => {
      const a = await seed("max-comment"), b = await seed("empty-comment");
      await F.setDoc(ref(borrower, a), payload(a, { comment: "x".repeat(1000) }));
      await F.setDoc(ref(borrower, b), payload(b, { comment: "" }));
    });
    await t.test("completion and review cannot be bundled to unlock early", async () => {
      const reservation = await seed("bundled", "ready_to_return");
      const batch = F.writeBatch(clients[owner]);
      batch.update(F.doc(clients[owner], "reservations", reservation), { status: "completed" });
      batch.set(ref(owner, reservation), payload(reservation, { reviewerUid: owner, revieweeUid: borrower, reviewerRole: "lender" }));
      await denied(batch.commit());
      assert.equal((await admin.doc(`reservations/${reservation}`).get()).data().status, "ready_to_return");
    });
    await t.test("normal in-person completion separately unlocks the review", async () => {
      const reservation = await seed("normal-return", "ready_to_return");
      await F.updateDoc(F.doc(clients[owner], "reservations", reservation), { status: "completed", updatedAt: F.serverTimestamp() });
      await lenderService.submitReview(reservation, 4);
    });
    await t.test("live review averages and counts update from documents", async () => {
      const summaryOwner = id("summary-owner");
      const a = await seed("summary-a", "completed", "in_person", { ownerUid: summaryOwner });
      const b = await seed("summary-b", "completed", "in_person", { ownerUid: summaryOwner });
      await borrowerService.submitReview(a, 1); await borrowerService.submitReview(b, 5);
      const rows = await observe((next, error) => borrowerService.subscribeToUserReviews(summaryOwner, next, error), rows => rows.length === 2);
      assert.deepEqual(borrowerService.summarizeReviews(rows), { averageRating: 3, reviewCount: 2 });
      const next = observe((callback, error) => borrowerService.subscribeToUserReviews(summaryOwner, callback, error), rows => rows.length === 3);
      const c = await seed("summary-c", "completed", "in_person", { ownerUid: summaryOwner });
      await borrowerService.submitReview(c, 3);
      assert.deepEqual(borrowerService.summarizeReviews(await next), { averageRating: 3, reviewCount: 3 });
      assert.deepEqual(borrowerService.summarizeReviews([]), { averageRating: null, reviewCount: 0 });
    });
    await t.test("reservation review listener reports existing review", async () => {
      const review = await observe((next, error) => borrowerService.subscribeToReservationReview(completed, borrower, next, error), Boolean);
      assert.equal(review.rating, 1);
    });
    await t.test("notification failure cannot invalidate a saved review", async () => {
      const reservation = await seed("notification-failure");
      await services(borrower, true).submitReview(reservation, 5);
      assert.equal((await admin.doc(`reviews/${reservation}_${borrower}`).get()).data().rating, 5);
    });
    await t.test("unrelated and duplicate review notifications are denied", async () => {
      const data = { userId: owner, relatedUserId: borrower, type: "review_received", title: "New review received",
        body: "You received a new 1-star review.", read: false, createdAt: F.serverTimestamp(),
        reservationId: completed, listingId: `listing-${completed}`, conversationId: null };
      await denied(F.setDoc(F.doc(clients[borrower], "users", owner, "notifications", "arbitrary"), data));
      await denied(F.setDoc(F.doc(clients[borrower], "users", owner, "notifications", `review_${completed}_${borrower}`), data));
      await denied(F.setDoc(F.doc(clients[other], "users", owner, "notifications", `review_${completed}_${other}`), { ...data, relatedUserId: other }));
      await denied(F.getDocsFromServer(F.collection(clients[other], "users", owner, "notifications")));
    });
    await t.test("client validation rejects invalid ratings, comments, and signed-out reviews", async () => {
      await assert.rejects(borrowerService.submitReview(invalid, 1.2), /Choose a rating/);
      await assert.rejects(borrowerService.submitReview(invalid, 2, "x".repeat(1001)), /characters/);
      await assert.rejects(services(null).submitReview(invalid, 5), /signed in/);
    });
    await t.test("profile reads and edits still work; stored ratings remain protected", async () => {
      await admin.doc(`users/${owner}`).set({ uid: owner, displayName: "Olivia Lender", username: null,
        bio: "", location: "Chicago", photoURL: null, rating: null, activeListingCount: 0,
        onboardingCompleted: false, createdAt: Timestamp.now(), updatedAt: Timestamp.now() });
      assert.equal((await F.getDocFromServer(F.doc(clients[borrower], "users", owner))).data().displayName, "Olivia Lender");
      await F.updateDoc(F.doc(clients[owner], "users", owner), { bio: "I share tools.", updatedAt: F.serverTimestamp() });
      await denied(F.updateDoc(F.doc(clients[owner], "users", owner), { rating: 5 }));
    });
    await t.test("conversation access policy and participant message reads/writes are preserved", async () => {
      const conversationId = id("conversation"), listingId = id("conversation-listing");
      await admin.doc(`listings/${listingId}`).set({ ownerUid: owner });
      await F.setDoc(F.doc(clients[borrower], "conversations", conversationId), {
        conversationId, listingId, participantUids: [owner, borrower], ownerUid: owner, borrowerUid: borrower,
        createdAt: F.serverTimestamp(), updatedAt: F.serverTimestamp(),
      });
      // Preserve the participant-scoped query verified in the deployed rules.
      const conversations = await F.getDocsFromServer(F.query(F.collection(clients[owner], "conversations"), F.where("participantUids", "array-contains", owner)));
      assert(conversations.docs.some(doc => doc.id === conversationId));
      await denied(F.getDocsFromServer(F.collection(clients[owner], "conversations")));
      assert.equal((await F.getDocFromServer(F.doc(clients[owner], "conversations", conversationId))).data().ownerUid, owner);
      await F.setDoc(F.doc(clients[owner], "conversations", conversationId, "messages", "message"), {
        conversationId, senderUid: owner, type: "text", text: "Thanks for sharing!", createdAt: F.serverTimestamp(), readBy: [owner],
      });
      assert.equal((await F.getDocFromServer(F.doc(clients[borrower], "conversations", conversationId, "messages", "message"))).data().text, "Thanks for sharing!");
      await denied(F.getDocFromServer(F.doc(clients[other], "conversations", conversationId, "messages", "message")));
    });
    await t.test("message notifications, subscriptions and read updates still work", async () => {
      const sender = services(owner, false, "services/notifications-service.ts");
      const recipient = services(borrower, false, "services/notifications-service.ts");
      const notificationId = await sender.createNotification({ userId: borrower, type: "new_message",
        relatedUserId: owner, conversationId: id("conversation"), title: "New message", body: "Thanks for sharing!" });
      const notifications = await observe(recipient.subscribeToNotifications, items => items.some(item => item.notificationId === notificationId));
      assert.equal(notifications.find(item => item.notificationId === notificationId).read, false);
      await recipient.markNotificationAsRead(notificationId);
      assert.equal((await F.getDocFromServer(F.doc(clients[borrower], "users", borrower, "notifications", notificationId))).data().read, true);
    });
    await t.test("viewed profiles load only that owner's available listings and receive updates", async () => {
      const viewedOwner = id("viewed-owner");
      const listingService = services(borrower, false, "services/listing-service.ts");
      for (const [name, ownerUid, status] of [
        ["available-a", viewedOwner, "available"], ["available-b", viewedOwner, "available"],
        ["paused", viewedOwner, "paused"], ["other-owner", owner, "available"],
      ]) await admin.doc(`listings/${id(name)}`).set({ ownerUid, status, createdAt: Timestamp.now() });
      const subscribe = (next, error) => listingService.subscribeToAvailableListings(next, error, viewedOwner);
      const live = watch(subscribe);
      try {
        const rows = await live.next(listings => listings.length === 2);
        assert.deepEqual(rows.map(row => row.listingId).sort(), [id("available-a"), id("available-b")]);
        const update = live.next(listings => listings.length === 3);
        await admin.doc(`listings/${id("available-c")}`).set({ ownerUid: viewedOwner, status: "available", createdAt: Timestamp.now() });
        assert((await update).every(row => row.ownerUid === viewedOwner && row.status === "available"));
      } finally { live.stop(); }
    });
    await t.test("same-day approval and drop-off issue live 24-hour codes with review notifications enabled", async () => {
      const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date());
      const reservationId = await seed("same-day-locker", "pending", "smart_locker", { startDate: today, endDate: today, paymentStatus: "paid" });
      const listingId = `listing-${reservationId}`;
      const lockerId = "locker_2";
      await admin.doc(`listings/${listingId}`).set({
        listingId, ownerUid: owner, title: "Shared drill", description: "Working drill for local tests.",
        category: "tools", condition: "Good", ratePerDay: 10, deposit: null, lockerOnly: true, lockerFit: "standard",
        imageUrls: ["emulator-image"], status: "available", createdAt: Timestamp.now(), updatedAt: Timestamp.now(),
        unavailableDateRanges: [{ reservationId, startDate: today, endDate: today, status: "pending" }],
      });
      await admin.doc(`lockers/${lockerId}`).set({
        status: "available", currentReservationId: null, currentUserUid: null, sizeClass: "standard", configurationVersion: 2,
      });
      const lenderReservations = services(owner, false, "services/reservation-service.ts");
      const borrowerReservations = services(borrower, false, "services/reservation-service.ts");
      const lenderCodes = services(owner, false, "services/passcode-service.ts");
      const borrowerCodes = services(borrower, false, "services/passcode-service.ts");
      const dropoffCode = observe((next, error) => lenderCodes.subscribeToActivePasscodeForPurpose(
        reservationId, "lender_dropoff", next, error,
      ), Boolean, "lender drop-off code");
      await lenderReservations.respondToReservation(reservationId, "approved");
      const lenderCode = await dropoffCode;
      assert.match(lenderCode.code, /^\d{6}$/);
      assert.equal(lenderCode.expiresAt.toMillis() - lenderCode.validFrom.toMillis(), 24 * 60 * 60 * 1000);
      const borrowerNotifications = await admin.collection(`users/${borrower}/notifications`)
        .where("reservationId", "==", reservationId).get();
      assert(borrowerNotifications.docs.some(doc => doc.data().type === "reservation_approved"));
      // A retried setup call must reuse the assigned locker and current code.
      const retry = await backend().assignLockerAndCreateDropoffPasscode.run({ auth: { uid: owner }, data: { reservationId } });
      assert.equal(retry.passcode, lenderCode.code);
      assert.equal(retry.lockerId, lockerId);
      await assert.rejects(borrowerReservations.confirmLenderDropoff(reservationId), /Only the lender/);
      const pickupWatch = watch((next, error) => borrowerCodes.subscribeToActivePasscodeForPurpose(
        reservationId, "borrower_pickup", next, error,
      ));
      await pickupWatch.next(code => code === null);
      const pickupCode = pickupWatch.next(Boolean);
      const result = await lenderReservations.confirmLenderDropoff(reservationId);
      assert.equal(result.borrowerPasscodeCreated, true);
      const borrowerCode = await pickupCode;
      pickupWatch.stop();
      assert.equal(borrowerCode.expiresAt.toMillis() - borrowerCode.validFrom.toMillis(), 24 * 60 * 60 * 1000);
      assert.equal((await admin.doc(`passcodes/${lenderCode.passcodeId}`).get()).data().status, "used");
      assert.equal((await admin.doc(`reservations/${reservationId}`).get()).data().status, "ready_for_pickup");
      const locker = (await admin.doc(`lockers/${lockerId}`).get()).data();
      assert.equal(locker.status, "occupied");
      assert.equal(locker.currentUserUid, borrower);
    });
    await t.test("unavailable lockers preserve approval and do not create a code or claim stale lockers", async () => {
      const { reservationId } = await lockerFixture("no-lockers");
      // These must not hide or block genuinely eligible lockers on later calls.
      await admin.doc(`lockers/${id("stale-available")}`).set({ status: "available", currentReservationId: "another-reservation" });
      await admin.doc(`lockers/${id("missing-owner-field")}`).set({ status: "available" });
      await assert.rejects(lockerService().retrySmartLockerSetup(reservationId), /No standard lockers are currently available/);
      assert.equal((await admin.doc(`reservations/${reservationId}`).get()).data().status, "approved");
      assert.equal((await admin.doc(`reservations/${reservationId}`).get()).data().lockerId, null);
      assert.equal((await reservationCodes(reservationId)).size, 0);
      assert.equal((await admin.doc(`lockers/${id("stale-available")}`).get()).data().currentReservationId, "another-reservation");
    });
    await t.test("partial approval failure saves approval, notifies without promising readiness, and recovers separately", async () => {
      const { reservationId, lockerId } = await lockerFixture("partial-approval", { status: "pending" });
      await assert.rejects(lockerService().respondToReservation(reservationId, "approved"), /No standard lockers/);
      assert.equal((await admin.doc(`reservations/${reservationId}`).get()).data().status, "approved");
      assert.equal((await reservationCodes(reservationId)).size, 0);
      const notifications = () => admin.collection(`users/${borrower}/notifications`).where("reservationId", "==", reservationId).get();
      const sent = await notifications();
      assert.equal(sent.size, 1);
      assert.match(sent.docs[0].data().body, /Wait for the lender/);
      await admin.doc(`lockers/${lockerId}`).set({ status: "available", currentReservationId: null, currentUserUid: null, sizeClass: "standard", configurationVersion: 2 });
      await lockerService().retrySmartLockerSetup(reservationId);
      assert.equal((await notifications()).size, 1);
      assert.equal((await reservationCodes(reservationId)).size, 1);
    });
    await t.test("concurrent initial setup claims one locker and creates exactly one active code", async () => {
      const { reservationId, lockerId } = await lockerFixture("parallel-setup");
      await admin.doc(`lockers/${lockerId}`).set({ status: "available", currentReservationId: null, currentUserUid: null, sizeClass: "standard", configurationVersion: 2 });
      const results = await Promise.all(Array.from({ length: 4 }, () => lockerService().retrySmartLockerSetup(reservationId)));
      assert.equal(new Set(results.map(result => result.passcode)).size, 1);
      assert(results.every(result => result.lockerId === lockerId));
      assert.equal((await reservationCodes(reservationId)).size, 1);
      assert.equal((await admin.doc(`lockers/${lockerId}`).get()).data().currentReservationId, reservationId);
      const before = (await admin.doc(`passcodes/${results[0].passcode}`).get()).data().expiresAt.toMillis();
      await lockerService().retrySmartLockerSetup(reservationId);
      assert.equal((await admin.doc(`passcodes/${results[0].passcode}`).get()).data().expiresAt.toMillis(), before);
    });
    await t.test("different reservations cannot claim the same available locker", async () => {
      const a = await lockerFixture("competing-a"), b = await lockerFixture("competing-b");
      await admin.doc(`lockers/${a.lockerId}`).set({ status: "available", currentReservationId: null, currentUserUid: null, sizeClass: "standard", configurationVersion: 2 });
      const outcomes = await Promise.allSettled([a, b].map(row => lockerService().retrySmartLockerSetup(row.reservationId)));
      assert.equal(outcomes.filter(row => row.status === "fulfilled").length, 1);
      const loser = outcomes[0].status === "rejected" ? a : b;
      assert.equal((await admin.doc(`reservations/${loser.reservationId}`).get()).data().lockerId, null);
      assert.equal((await reservationCodes(loser.reservationId)).size, 0);
    });
    await t.test("concurrent recovery replaces an expired active code once and preserves the assigned locker", async () => {
      const { reservationId, lockerId } = await lockerFixture("expired-recovery", { assigned: true });
      const oldCode = await activeCode(reservationId, lockerId, "lender_dropoff", { expiresAt: Timestamp.fromMillis(Date.now() - 1) });
      const results = await Promise.all(Array.from({ length: 4 }, () => lockerService().retrySmartLockerSetup(reservationId)));
      assert.equal(new Set(results.map(result => result.passcode)).size, 1);
      assert(results.every(result => result.lockerId === lockerId && result.passcode !== oldCode));
      const rows = await reservationCodes(reservationId);
      assert.equal(rows.docs.filter(doc => doc.data().status === "active").length, 1);
      assert.equal((await admin.doc(`passcodes/${oldCode}`).get()).data().status, "expired");
      const fresh = rows.docs.find(doc => doc.data().status === "active").data();
      assert.equal(fresh.expiresAt.toMillis() - fresh.validFrom.toMillis(), 24 * 60 * 60 * 1000);
    });
    await t.test("legacy duplicate codes are reduced to one without extending valid access", async () => {
      const { reservationId, lockerId } = await lockerFixture("duplicate-recovery", { assigned: true });
      await activeCode(reservationId, lockerId);
      await activeCode(reservationId, lockerId);
      const before = await reservationCodes(reservationId);
      const result = await lockerService().retrySmartLockerSetup(reservationId);
      const codes = await reservationCodes(reservationId);
      assert.equal(codes.docs.filter(doc => doc.data().status === "active").length, 1);
      assert.equal(codes.docs.find(doc => doc.id === result.passcode).data().expiresAt.toMillis(),
        before.docs.find(doc => doc.id === result.passcode).data().expiresAt.toMillis());
    });
    await t.test("occupied and mismatched reserved lockers are never released or reassigned", async () => {
      for (const lockerStatus of ["occupied", "reserved"]) {
        const { reservationId, lockerId } = await lockerFixture(`bad-${lockerStatus}`, { assigned: true, lockerStatus });
        if (lockerStatus === "reserved") await admin.doc(`lockers/${lockerId}`).update({ currentReservationId: "another-reservation" });
        const before = (await admin.doc(`lockers/${lockerId}`).get()).data();
        await assert.rejects(lockerService().retrySmartLockerSetup(reservationId), /current state/);
        assert.deepEqual((await admin.doc(`lockers/${lockerId}`).get()).data(), before);
        assert.equal((await reservationCodes(reservationId)).size, 0);
        assert.equal((await admin.doc(`reservations/${reservationId}`).get()).data().lockerId, lockerId);
      }
    });
    await t.test("recovery requires lender ownership and the approved Smart Locker stage", async () => {
      for (const status of ["pending", "cancelled", "completed", "ready_for_pickup"]) {
        const { reservationId } = await lockerFixture(`invalid-stage-${status}`, { status });
        await assert.rejects(lockerService().retrySmartLockerSetup(reservationId), /current state/);
        assert.equal((await reservationCodes(reservationId)).size, 0);
      }
      const { reservationId } = await lockerFixture("wrong-caller");
      await assert.rejects(services(borrower, false, "services/reservation-service.ts").retrySmartLockerSetup(reservationId), /Only the lender/);
    });
    await t.test("concurrent drop-off confirmations create one borrower code and do not renew it on retry", async () => {
      const { reservationId, lockerId } = await lockerFixture("parallel-dropoff", { assigned: true });
      const lenderCode = await activeCode(reservationId, lockerId);
      await Promise.all(Array.from({ length: 4 }, () => lockerService().confirmLenderDropoff(reservationId)));
      let codes = await reservationCodes(reservationId);
      const pickup = codes.docs.filter(doc => doc.data().purpose === "borrower_pickup" && doc.data().status === "active");
      assert.equal(pickup.length, 1);
      assert.equal((await admin.doc(`passcodes/${lenderCode}`).get()).data().status, "used");
      const expiration = pickup[0].data().expiresAt.toMillis();
      await lockerService().confirmLenderDropoff(reservationId);
      assert.equal((await admin.doc(`passcodes/${pickup[0].id}`).get()).data().expiresAt.toMillis(), expiration);
      await admin.doc(`passcodes/${pickup[0].id}`).update({ expiresAt: Timestamp.fromMillis(Date.now() - 1) });
      await assert.rejects(lockerService().confirmLenderDropoff(reservationId), /recovery/);
      codes = await reservationCodes(reservationId);
      assert.equal(codes.docs.filter(doc => doc.data().purpose === "borrower_pickup").length, 1);
      assert.equal((await admin.doc(`lockers/${lockerId}`).get()).data().status, "occupied");
    });
    await t.test("expired lender codes cannot complete drop-off or generate borrower access", async () => {
      const { reservationId, lockerId } = await lockerFixture("expired-dropoff", { assigned: true });
      await activeCode(reservationId, lockerId, "lender_dropoff", { expiresAt: Timestamp.fromMillis(Date.now() - 1) });
      await assert.rejects(lockerService().confirmLenderDropoff(reservationId), /expired/);
      assert.equal((await admin.doc(`reservations/${reservationId}`).get()).data().status, "approved");
      assert.equal((await reservationCodes(reservationId)).docs.some(doc => doc.data().purpose === "borrower_pickup"), false);
    });
    await t.test("a transaction failure rolls back locker and code writes and remains safely retryable", async () => {
      const { reservationId, lockerId } = await lockerFixture("atomic-rollback");
      await admin.doc(`lockers/${lockerId}`).set({ status: "available", currentReservationId: null, currentUserUid: null, sizeClass: "standard", configurationVersion: 2 });
      const original = admin.runTransaction;
      admin.runTransaction = function (action, ...options) {
        return original.call(this, tx => action(new Proxy(tx, { get(target, key) {
          if (key === "update") return (ref, ...args) => {
            if (ref.path === `reservations/${reservationId}`) throw new Error("Injected failure after staged locker/code writes");
            return target.update(ref, ...args);
          };
          const value = target[key]; return typeof value === "function" ? value.bind(target) : value;
        } })), ...options);
      };
      try { await assert.rejects(lockerService().retrySmartLockerSetup(reservationId), /temporarily unavailable/); }
      finally { admin.runTransaction = original; }
      assert.equal((await reservationCodes(reservationId)).size, 0);
      assert.equal((await admin.doc(`lockers/${lockerId}`).get()).data().status, "available");
      assert.equal((await admin.doc(`reservations/${reservationId}`).get()).data().lockerId, null);
      await lockerService().retrySmartLockerSetup(reservationId);
      assert.equal((await reservationCodes(reservationId)).size, 1);
    });

  } finally {
    await Promise.all(apps.map(deleteApp));
    await admin.terminate();
    await deleteAdmin(adminApp);
  }
});
