/* global __dirname */
const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");
const ts = require("typescript");
const F = require("firebase/firestore");
const S = require("firebase/storage");
const { initializeApp, deleteApp } = require("firebase/app");
const { randomUUID } = require("node:crypto");
const { execFileSync } = require("node:child_process");
for (const variable of ["FIRESTORE_EMULATOR_HOST", "STORAGE_EMULATOR_HOST"]) {
  assert.match((process.env[variable] ?? "").replace(/^http:\/\//, ""), /^(127\.0\.0\.1|localhost):\d+$/, "Local emulators are required.");
}
const projectId = process.env.SHAREDSHED_TEST_PROJECT ?? "demo-sharedshed-deferred", bucket = `${projectId}.firebasestorage.app`;
assert(projectId.startsWith("demo-"), "Only an isolated demo project is permitted.");
const prefix = `listing-test-${Date.now()}`;
const owner = `${prefix}-owner`, borrower = `${prefix}-borrower`, stranger = `${prefix}-stranger`;
const adminRequire = createRequire(path.resolve(__dirname, "../../functions/package.json"));
const A = adminRequire("firebase-admin/app"), AF = adminRequire("firebase-admin/firestore");
const adminApp = A.initializeApp({ projectId, storageBucket: bucket }, "listing-management-tests");
const db = AF.getFirestore(adminApp);
const apps = [], clients = {}, stores = {};
for (const uid of [owner, borrower, stranger, "anonymous"]) {
  const app = initializeApp({ projectId, apiKey: "emulator", appId: "emulator", storageBucket: bucket }, uid);
  apps.push(app);
  clients[uid] = F.getFirestore(app);
  stores[uid] = S.getStorage(app);
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(":");
  const [storageHost, storagePort] = process.env.STORAGE_EMULATOR_HOST.replace(/^http:\/\//, "").split(":");
  const options = uid === "anonymous" ? {} : { mockUserToken: { sub: uid, user_id: uid } };
  F.connectFirestoreEmulator(clients[uid], host, Number(port), options);
  S.connectStorageEmulator(stores[uid], storageHost, Number(storagePort), options);
}
F.setLogLevel("silent");
function compile(file, resolve, fetch = global.fetch) {
  const source = fs.readFileSync(file, "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021 } }).outputText;
  const exports = {};
  new Function("exports", "require", "fetch", code)(exports, resolve, fetch);
  return exports;
}
let backend;
function functions() {
  if (backend) return backend;
  const load = file => compile(path.resolve(__dirname, "../../functions/src", file), name => {
    if (name === "firebase-admin/app") return { initializeApp: () => adminApp };
    if (name === "firebase-admin/firestore") return { ...AF, getFirestore: () => db };
    if (name === "firebase-admin/storage") return { getStorage: () => ({ bucket: () => ({ name: bucket }) }) };
    if (name.startsWith("./")) return load(`${name.slice(2)}.ts`);
    return adminRequire(name);
  });
  backend = load("index.ts");
  return backend;
}
function service(uid, file = "listing-management.ts", overrides = {}) {
  const load = file => compile(path.resolve(__dirname, "../services", file), name => {
    if (name in overrides) return overrides[name];
    if (name === "@/lib/firebase") return { auth: { currentUser: uid === "anonymous" ? null : { uid } }, db: clients[uid], storage: stores[uid] };
    if (name === "firebase/firestore") return F;
    if (name === "firebase/storage") return S;
    if (name === "expo-crypto") return { randomUUID };
    if (name === "firebase/functions") return {
      getFunctions: () => ({}), httpsCallable: (_functions, name) => async data => ({ data: await functions()[name].run({ auth: uid === "anonymous" ? undefined : { uid }, data }) }),
    };
    if (name.startsWith("@/services/")) return load(`${name.split("/").at(-1)}.ts`);
    if (name === "@/types/review") return { MAX_REVIEW_COMMENT_LENGTH: 1000 };
    throw new Error(`Unexpected import ${name}`);
  }, overrides.fetch ?? global.fetch);
  return load(file);
}
const id = name => `${prefix}-${name}`;
async function listing(name) {
  const listingId = id(name);
  const data = { listingId, ownerUid: owner, ownerUsername: "owner", ownerDisplayName: "Owner", ownerProfilePhoto: null,
    ownerRating: null, ownerReviewCount: 0, ownerMemberSince: AF.Timestamp.now(), title: "Original drill", description: "The original drill and case.",
    category: "power_tools", condition: "Good", ratePerDay: 10, deposit: 50, lockerOnly: false,
    imageUrls: ["https://example.test/original.jpg"], unavailableDateRanges: [], status: "available",
    averageRating: null, reviewCount: 0, createdAt: AF.Timestamp.now(), updatedAt: AF.Timestamp.now() };
  await db.doc(`listings/${listingId}`).set(data);
  return listingId;
}
const row = async listingId => ({ ...(await db.doc(`listings/${listingId}`).get()).data() });
async function reservation(listingId, status, extra = {}) {
  const reservationId = id(`${listingId}-${status}-${randomUUID()}`);
  const data = { reservationId, listingId, ownerUid: owner, borrowerUid: borrower, status, pickupMethod: "in_person", lockerId: null,
    startDate: "2026-12-10", endDate: "2026-12-12", ratePerDaySnapshot: 10, depositSnapshot: 50, paymentStatus: "not_required",
    createdAt: AF.Timestamp.now(), updatedAt: AF.Timestamp.now(), ...extra };
  await db.doc(`reservations/${reservationId}`).set(data);
  await db.doc(`listings/${listingId}`).update({ unavailableDateRanges: AF.FieldValue.arrayUnion({ startDate: data.startDate, endDate: data.endDate,
    reservationId, status: status === "pending" ? "pending" : "approved" }) });
  return reservationId;
}
function details(data, extra = {}) {
  return { title: "Edited drill", description: "An updated description for new borrowers.", category: "hand_tools", condition: "Like New",
    ratePerDay: 30, deposit: 70, lockerOnly: true, imageUrls: data.imageUrls, blockedDates: [], ...extra };
}
async function act(listingId, action, extra = {}, uid = owner) {
  const current = await row(listingId);
  return functions().manageListing.run({ auth: uid ? { uid } : undefined,
    data: { listingId, action, expectedVersion: current.managementVersion ?? 0, ...extra } });
}
const read = async path => (await db.doc(path).get()).data();
const denied = operation => assert.rejects(operation, error => error.code === "permission-denied" || error.code === "storage/unauthorized");
function observe(subscribe, predicate) {
  return new Promise((resolve, reject) => {
    let stop = () => {};
    const timer = setTimeout(() => { stop(); reject(new Error("Subscription timed out")); }, 10000);
    stop = subscribe(value => { if (predicate(value)) { clearTimeout(timer); stop(); resolve(value); } }, error => { clearTimeout(timer); stop(); reject(error); });
  });
}
test("Listing owner management and historical safety", async t => {
  try {
    await t.test("DEP1 creation rules accept only owner-created USD deposits in whole cents", async () => {
      const template = await row(await listing("deposit-template"));
      const joined = AF.Timestamp.now();
      await db.doc(`users/${owner}`).set({ uid: owner, username: "owner", displayName: "Owner", photoURL: null, rating: null, createdAt: joined });
      const payload = (key, deposit) => ({ ...template, listingId: key, deposit,
        ownerMemberSince: F.Timestamp.fromMillis(joined.toMillis()), createdAt: F.serverTimestamp(), updatedAt: F.serverTimestamp() });
      for (const deposit of [null, 0, 0.01, 0.07, 0.29, 1.15, 12.34, 100000]) {
        const key = id(`valid-deposit-${randomUUID()}`);
        await F.setDoc(F.doc(clients[owner], "listings", key), payload(key, deposit));
        assert.equal((await row(key)).deposit, deposit);
      }
      for (const deposit of [-1, 0.001, 1.234, 100000.01, NaN, Infinity, "12.34", true]) {
        const key = id(`invalid-deposit-${randomUUID()}`);
        await denied(F.setDoc(F.doc(clients[owner], "listings", key), payload(key, deposit)));
        assert.equal(await read(`listings/${key}`), undefined);
      }
      for (const uid of [stranger, "anonymous"]) {
        const key = id(`unauthorized-deposit-${uid}`);
        await denied(F.setDoc(F.doc(clients[uid], "listings", key), payload(key, 12.34)));
        assert.equal(await read(`listings/${key}`), undefined);
      }
    });
    await t.test("DEP1 full publishing persists decimal, zero and no deposits with uploaded photos", async () => {
      const profile = (await F.getDoc(F.doc(clients[owner], "users", owner))).data();
      const image = fs.readFileSync(path.resolve(__dirname, "../assets/images/icon.png")).toString("base64");
      const photos = [{ uri: `data:image/png;base64,${image}`, mimeType: "image/png" }];
      const draft = { title: "Published deposit drill", description: "Published with an exact deposit through the real listing service.",
        category: "power_tools", condition: "Good", ratePerDay: "10", lockerOnly: false, lockerFit: "standard" };
      for (const [deposit, expected] of [["12.34", 12.34], ["0", 0], ["", null]]) {
        const key = await service(owner, "listing-service.ts").createListing({ ...draft, deposit }, photos, profile);
        const saved = await service(borrower, "listing-service.ts").getListing(key);
        assert.equal(saved.deposit, expected); assert.equal(saved.ownerUid, owner);
        assert((await S.getBytes(S.ref(stores[borrower], saved.imageUrls[0]))).byteLength > 0);
      }
      await assert.rejects(service("anonymous", "listing-service.ts").createListing({ ...draft, deposit: "12.34" }, photos, profile), /signed in/);
    });
    await t.test("DEP1 owner edits persist exact cents, zero and no deposit; backend rejects invalid amounts atomically", async () => {
      const key = await listing("deposit-edit");
      for (const deposit of [12.34, 0.29, 1.15, 0, null, 100000]) {
        await act(key, "edit", { details: details(await row(key), { deposit, lockerOnly: false }) });
        assert.equal((await service(owner, "listing-service.ts").getListing(key)).deposit, deposit);
      }
      const before = await row(key);
      for (const deposit of [-1, 0.001, 12.345, 100000.01, NaN, Infinity, "12.34", true]) {
        await assert.rejects(act(key, "edit", { details: details(before, { deposit }) }), error => error.code === "invalid-argument");
        assert.deepEqual(await row(key), before);
      }
      for (const uid of [stranger, null]) {
        await assert.rejects(act(key, "edit", { details: details(before, { deposit: 1.23 }) }, uid),
          error => error.code === (uid ? "permission-denied" : "unauthenticated"));
      }
      for (const uid of [owner, borrower, stranger, "anonymous"]) {
        await denied(F.updateDoc(F.doc(clients[uid], "listings", key), { deposit: 1.23, updatedAt: F.serverTimestamp() }));
      }
      assert.deepEqual(await row(key), before);
    });
    await t.test("DEP1 Save Changes persists decimal, zero and blank deposits through the actual client service", async () => {
      const key = await listing("deposit-client-edit");
      for (const [input, expected] of [["12.34", 12.34], ["0", 0], ["", null]]) {
        const current = await service(owner, "listing-service.ts").getListing(key);
        await service(owner).saveListingEdit(current, { title: current.title, description: current.description,
          category: current.category, condition: current.condition, ratePerDay: String(current.ratePerDay), deposit: input, lockerOnly: false },
        current.imageUrls.map(uri => ({ uri, storageUrl: uri })), []);
        assert.equal((await row(key)).deposit, expected);
      }
      const before = await row(key);
      await assert.rejects(service(stranger).saveListingEdit(before, {}, [], []), /Only the listing owner/);
      assert.deepEqual(await row(key), before);
    });
    for (const status of ["pending", "approved", "checked_out", "ready_to_return", "completed", "cancelled"]) {
      await t.test(`DEP1 editing deposit preserves every field of a legacy ${status} reservation`, async () => {
        const key = await listing(`deposit-history-${status}`);
        const rid = await reservation(key, status);
        const before = await read(`reservations/${rid}`);
        await act(key, "edit", { details: details(await row(key), { deposit: 99.99, lockerOnly: false }) });
        assert.deepEqual(await read(`reservations/${rid}`), before);
        assert.equal((await read(`reservationListingSnapshots/${rid}`)).listing.deposit, 50);
        for (const uid of [owner, borrower, stranger]) {
          await denied(F.updateDoc(F.doc(clients[uid], "reservations", rid), { depositSnapshot: 0, updatedAt: F.serverTimestamp() }));
          await denied(F.updateDoc(F.doc(clients[uid], "reservationListingSnapshots", rid), { "listing.deposit": 0 }));
        }
        assert.deepEqual(await read(`reservations/${rid}`), before);
      });
    }
    await t.test("DEP1 new requests snapshot the current deposit while older request snapshots remain immutable", async () => {
      const key = await listing("deposit-new-snapshots");
      const reserve = service(borrower, "reservation-service.ts");
      await act(key, "edit", { details: details(await row(key), { deposit: 12.34, lockerOnly: false }) });
      const first = await reserve.requestListingDates(key, "2031-12-01", "2031-12-02", "in_person");
      const before = await read(`reservations/${first}`);
      assert.equal(before.depositSnapshot, 12.34); assert.equal(before.listingSnapshot.deposit, 12.34);
      await service(owner, "reservation-service.ts").respondToReservation(first, "approved");
      const approved = await read(`reservations/${first}`);
      await act(key, "edit", { details: details(await row(key), { deposit: 99.99, lockerOnly: false }) });
      const second = await reserve.requestListingDates(key, "2031-12-03", "2031-12-04", "in_person");
      assert.equal((await read(`reservations/${second}`)).depositSnapshot, 99.99);
      assert.deepEqual(await read(`reservations/${first}`), approved);
      await denied(F.updateDoc(F.doc(clients[borrower], "reservations", first), { "listingSnapshot.deposit": 0 }));
    });
    await t.test("DEP1 a forged reservation deposit is denied together with its date block", async () => {
      const key = await listing("forged-deposit"), before = await row(key), rid = id("forged-deposit-reservation");
      await denied(F.runTransaction(clients[borrower], async tx => {
        const ref = F.doc(clients[borrower], "listings", key), current = (await tx.get(ref)).data();
        const range = { reservationId: rid, startDate: "2031-12-01", endDate: "2031-12-02", status: "pending" };
        tx.set(F.doc(clients[borrower], "reservations", rid), { reservationId: rid, listingId: key, ownerUid: owner, borrowerUid: borrower,
          startDate: range.startDate, endDate: range.endDate, status: "pending", pickupMethod: "in_person", lockerId: null,
          ratePerDaySnapshot: current.ratePerDay, depositSnapshot: 0, paymentStatus: "not_required",
          createdAt: F.serverTimestamp(), updatedAt: F.serverTimestamp() });
        tx.update(ref, { unavailableDateRanges: [range], updatedAt: F.serverTimestamp() });
      }));
      assert.equal(await read(`reservations/${rid}`), undefined); assert.deepEqual(await row(key), before);
    });
    await t.test("DEP1 concurrent edits and requests preserve one consistent agreed deposit", async () => {
      const key = await listing("deposit-race");
      await act(key, "edit", { details: details(await row(key), { deposit: 12.34, lockerOnly: false }) });
      const [rid] = await Promise.all([
        service(borrower, "reservation-service.ts").requestListingDates(key, "2031-12-01", "2031-12-02", "in_person"),
        act(key, "edit", { details: details(await row(key), { deposit: 99.99, lockerOnly: false }) }),
      ]);
      const booking = await read(`reservations/${rid}`);
      assert([12.34, 99.99].includes(booking.depositSnapshot));
      assert.equal(booking.depositSnapshot, booking.listingSnapshot.deposit);
      assert.equal((await row(key)).deposit, 99.99);
    });
    await t.test("fit edits persist and new Smart Locker requests preserve immutable fit snapshots", async () => {
      const key = await listing("fit-snapshot");
      await act(key, "edit", { details: details(await row(key), { lockerFit: "standard" }) });
      const rid = await service(borrower, "reservation-service.ts").requestListingDates(key, "2026-12-20", "2026-12-21", "smart_locker");
      const original = await read(`reservations/${rid}`);
      assert.equal(original.lockerFitSnapshot, "standard");
      assert.equal(original.listingSnapshot.lockerFit, "standard");
      await act(key, "edit", { details: details(await row(key), { lockerFit: "large" }) });
      assert.equal((await row(key)).lockerFit, "large");
      assert.deepEqual(await read(`reservations/${rid}`), original);
      // An older edit payload must preserve the already-saved fit choice.
      await act(key, "edit", { details: details(await row(key)) });
      assert.equal((await row(key)).lockerFit, "large");
    });
    await t.test("oversized and unknown listings cannot receive Smart Locker requests; in-person remains available", async () => {
      const key = await listing("oversized-fit");
      await assert.rejects(service(borrower, "reservation-service.ts").requestListingDates(key, "2026-12-20", "2026-12-21", "smart_locker"), /confirm.*locker size/);
      await act(key, "edit", { details: details(await row(key), { lockerFit: "oversized", lockerOnly: false }) });
      await assert.rejects(service(borrower, "reservation-service.ts").requestListingDates(key, "2026-12-20", "2026-12-21", "smart_locker"), /too large/);
      const rid = await service(borrower, "reservation-service.ts").requestListingDates(key, "2026-12-20", "2026-12-21", "in_person");
      assert.equal((await read(`reservations/${rid}`)).lockerFitSnapshot, undefined);
      await assert.rejects(act(key, "edit", { details: details(await row(key), { lockerFit: "oversized" }) }), error => error.code === "invalid-argument");
    });
    await t.test("racing fit edits and requests save the fit observed by the reservation transaction", async () => {
      const key = await listing("racing-fit");
      await act(key, "edit", { details: details(await row(key), { lockerFit: "standard" }) });
      const [request, edit] = await Promise.allSettled([
        service(borrower, "reservation-service.ts").requestListingDates(key, "2026-12-20", "2026-12-21", "smart_locker"),
        act(key, "edit", { details: details(await row(key), { lockerFit: "large" }) }),
      ]);
      assert.equal(request.status, "fulfilled", "The request must preserve its transaction snapshot.");
      const rid = request.value;
      const reservation = await read(`reservations/${rid}`);
      assert(["standard", "large"].includes(reservation.lockerFitSnapshot));
      assert.equal(reservation.lockerFitSnapshot, reservation.listingSnapshot.lockerFit);
      if (edit.status === "rejected") {
        // Emulator contention can close the server transaction while its query
        // is running. The client must reload before retrying, never reuse a stale
        // version or modify the already-created reservation's agreed fit.
        assert(["aborted", "unavailable"].includes(edit.reason.code));
        await act(key, "edit", { details: details(await row(key), { lockerFit: "large" }) });
        assert.deepEqual(await read(`reservations/${rid}`), reservation);
      }
      assert.equal((await row(key)).lockerFit, "large");
    });
    await t.test("security rules reject forged fit snapshots and client-created locker notifications", async () => {
      const key = await listing("forged-fit");
      await act(key, "edit", { details: details(await row(key), { lockerFit: "standard" }) });
      const rid = id(`forged-${randomUUID()}`);
      await denied(F.runTransaction(clients[borrower], async tx => {
        const listingRef = F.doc(clients[borrower], "listings", key);
        const current = (await tx.get(listingRef)).data();
        const range = { reservationId: rid, startDate: "2026-12-20", endDate: "2026-12-21", status: "pending" };
        tx.set(F.doc(clients[borrower], "reservations", rid), { reservationId: rid, listingId: key, ownerUid: owner, borrowerUid: borrower,
          startDate: range.startDate, endDate: range.endDate, status: "pending", pickupMethod: "smart_locker", lockerId: null,
          lockerFitSnapshot: "large", ratePerDaySnapshot: current.ratePerDay, depositSnapshot: current.deposit,
          paymentStatus: "not_required", createdAt: F.serverTimestamp(), updatedAt: F.serverTimestamp() });
        tx.update(listingRef, { unavailableDateRanges: [range], updatedAt: F.serverTimestamp() });
      }));
      await denied(F.setDoc(F.doc(clients[borrower], "users", owner, "notifications", id("forged-locker-notice")), {
        userId: owner, type: "lender_retrieval_ready", title: "Invalid", body: "Invalid", read: false,
        createdAt: F.serverTimestamp(), relatedUserId: borrower, reservationId: rid, listingId: key,
      }));
    });
    for (const action of ["inspect", "edit", "pause", "make_available", "delete"]) {
      await t.test(`only owners can ${action}`, async () => {
        const key = await listing(`unauthorized-${action}`), before = await row(key);
        await assert.rejects(act(key, action, {}, stranger), error => error.code === "permission-denied");
        await assert.rejects(act(key, action, {}, null), error => error.code === "unauthenticated");
        assert.deepEqual(await row(key), before);
      });
    }
    await t.test("edits preserve legacy approved transactions, locker assignments, passcodes, and original details", async () => {
      const key = await listing("legacy-edit"), original = await row(key);
      const rid = await reservation(key, "approved", { pickupMethod: "smart_locker", lockerId: id("legacy-locker") });
      await db.doc(`lockers/${id("legacy-locker")}`).set({ status: "reserved", currentReservationId: rid, currentUserUid: owner });
      await db.doc(`passcodes/${id("legacy-code")}`).set({ reservationId: rid, status: "active", code: "123456" });
      const before = await read(`reservations/${rid}`), locker = await read(`lockers/${id("legacy-locker")}`), code = await read(`passcodes/${id("legacy-code")}`);
      await act(key, "edit", { details: details(original) });
      assert.deepEqual(await read(`reservations/${rid}`), before);
      assert.deepEqual(await read(`lockers/${id("legacy-locker")}`), locker);
      assert.deepEqual(await read(`passcodes/${id("legacy-code")}`), code);
      const saved = (await read(`reservationListingSnapshots/${rid}`)).listing;
      assert.equal(saved.title, original.title); assert.equal(saved.ratePerDay, 10); assert.equal(saved.deposit, 50);
      await act(key, "edit", { details: details(original, { title: "Second edit" }) });
      assert.deepEqual((await read(`reservationListingSnapshots/${rid}`)).listing, saved);
      assert.equal((await row(key)).title, "Second edit");
      await denied(F.updateDoc(F.doc(clients[owner], "reservationListingSnapshots", rid), { listing: {} }));
      await denied(F.getDoc(F.doc(clients[stranger], "reservationListingSnapshots", rid)));
    });
    for (const status of ["pending", "approved", "checked_out", "ready_for_pickup", "ready_to_return", "ready_for_retrieval", "completed", "cancelled"]) {
      await t.test(`pause and restore preserve ${status} reservations`, async () => {
        const key = await listing(`visibility-${status}`), rid = await reservation(key, status), before = await read(`reservations/${rid}`);
        const ranges = (await row(key)).unavailableDateRanges;
        await act(key, "pause"); assert.equal((await row(key)).status, "paused");
        await assert.rejects(service(borrower, "reservation-service.ts").requestListingDates(key, "2026-12-20", "2026-12-21", "in_person"), /not currently available/);
        await act(key, "make_available");
        assert.deepEqual(await read(`reservations/${rid}`), before);
        assert.deepEqual((await row(key)).unavailableDateRanges, ranges);
      });
    }
    await t.test("pending requests must be declined before deletion, including while paused", async () => {
      const key = await listing("pending-delete"), rid = await reservation(key, "pending");
      assert.equal((await act(key, "inspect")).reason, "pending");
      await assert.rejects(act(key, "delete"), error => error.details.reason === "pending");
      await act(key, "pause");
      await service(owner, "reservation-service.ts").respondToReservation(rid, "declined");
      await act(key, "delete"); assert.equal((await row(key)).status, "deleted");
      assert.equal((await read(`reservations/${rid}`)).status, "declined");
    });
    await t.test("approved pending requests can still be managed after pausing", async () => {
      const key = await listing("paused-approve"), rid = await reservation(key, "pending");
      await act(key, "pause"); await service(owner, "reservation-service.ts").respondToReservation(rid, "approved");
      assert.equal((await row(key)).status, "paused"); assert.equal((await read(`reservations/${rid}`)).status, "approved");
    });
    for (const status of ["approved", "checked_out", "ready_for_pickup", "ready_to_return", "ready_for_retrieval", "unknown"]) {
      await t.test(`${status} blocks deletion`, async () => {
        const key = await listing(`blocked-${status}`); await reservation(key, status);
        await assert.rejects(act(key, "delete"), error => error.details.reason === "active");
      });
    }
    await t.test("completed and cancelled history, reviews, ratings and notifications survive removal", async () => {
      const key = await listing("historical-delete"), rid = await reservation(key, "completed");
      const cancelled = await reservation(key, "cancelled");
      const review = service(borrower, "review-service.ts");
      const reviewId = await review.submitReview(rid, 5, "Kept in history");
      const before = await read(`reservations/${rid}`), cancelledBefore = await read(`reservations/${cancelled}`);
      const notification = await read(`users/${owner}/notifications/review_${reviewId}`);
      await act(key, "delete"); await act(key, "delete");
      assert.equal((await row(key)).status, "deleted"); assert.equal((await row(key)).title, "Original drill");
      assert.deepEqual(await read(`reservations/${rid}`), before); assert.deepEqual(await read(`reservations/${cancelled}`), cancelledBefore);
      assert.equal((await read(`reviews/${reviewId}`)).rating, 5);
      assert.deepEqual(await read(`users/${owner}/notifications/review_${reviewId}`), notification);
      const reviews = await observe((next, error) => review.subscribeToUserReviews(owner, next, error), rows => rows.some(row => row.reviewId === reviewId));
      assert.equal(review.summarizeReviews(reviews).averageRating, 5);
      await assert.rejects(act(key, "make_available"), error => error.details.reason === "deleted");
      await assert.rejects(act(key, "edit", { details: details(await row(key)) }), error => error.details.reason === "deleted");
    });
    await t.test("empty listings delete immediately; orphan blocks, lockers, codes and unresolved payments block deletion", async () => {
      const empty = await listing("empty-delete"); assert((await act(empty, "inspect")).canDelete); await act(empty, "delete");
      for (const kind of ["orphan", "locker", "code", "payment"]) {
        const key = await listing(`unsafe-${kind}`);
        const rid = await reservation(key, "cancelled", kind === "payment" ? { paymentStatus: "paid" } : {});
        if (kind === "orphan") await db.doc(`listings/${key}`).update({ unavailableDateRanges: [{ reservationId: "missing", startDate: "2026-12-01", endDate: "2026-12-02", status: "approved" }] });
        if (kind === "locker") await db.doc(`lockers/${id("occupied")}`).set({ status: "occupied", currentReservationId: rid });
        if (kind === "code") await db.doc(`passcodes/${id("active")}`).set({ reservationId: rid, status: "active" });
        await assert.rejects(act(key, "delete"), error => error.code === "failed-precondition");
      }
    });
    await t.test("owner date blocks can be added and removed, but cannot overwrite booked dates", async () => {
      const key = await listing("availability-edit"), rid = await reservation(key, "approved"), before = await read(`reservations/${rid}`);
      const original = await row(key);
      await assert.rejects(act(key, "edit", { details: details(original, { blockedDates: [{ startDate: "2026-12-11", endDate: "2026-12-13" }] }) }), error => error.details.reason === "booked_dates");
      await act(key, "edit", { details: details(original, { blockedDates: [{ startDate: "2026-12-20", endDate: "2026-12-22" }] }) });
      assert.equal((await row(key)).unavailableDateRanges.length, 2);
      await act(key, "edit", { details: details(original) });
      assert.equal((await row(key)).unavailableDateRanges.length, 1); assert.deepEqual(await read(`reservations/${rid}`), before);
    });
    await t.test("rules deny direct owner edits, fake declines, tombstones, and forged transaction details", async () => {
      const key = await listing("rules"), rid = await reservation(key, "pending"), ref = F.doc(clients[owner], "listings", key);
      for (const data of [{ title: "Bypass" }, { status: "paused" }, { status: "deleted" }, { unavailableDateRanges: [] }, { unavailableDateRanges: [], reservationActionId: rid }]) await denied(F.updateDoc(ref, data));
      await denied(F.deleteDoc(ref));
      await denied(F.updateDoc(F.doc(clients[owner], "reservations", rid), { listingSnapshot: { title: "Forged" } }));
    });
    await t.test("rules reject requests for paused/deleted listings even when a client bypasses the service", async () => {
      for (const action of ["pause", "delete"]) {
        const key = await listing(`raw-request-${action}`); await act(key, action);
        const rid = id(`forged-${action}`), current = await row(key);
        const batch = F.writeBatch(clients[borrower]);
        batch.set(F.doc(clients[borrower], "reservations", rid), {
          reservationId: rid, listingId: key, ownerUid: owner, borrowerUid: borrower, status: "pending", pickupMethod: "in_person",
          lockerId: null, startDate: "2026-12-20", endDate: "2026-12-21", ratePerDaySnapshot: 10, depositSnapshot: 50,
          paymentStatus: "not_required", createdAt: F.serverTimestamp(), updatedAt: F.serverTimestamp(),
        });
        batch.update(F.doc(clients[borrower], "listings", key), { unavailableDateRanges: [...current.unavailableDateRanges,
          { reservationId: rid, startDate: "2026-12-20", endDate: "2026-12-21", status: "pending" }], updatedAt: F.serverTimestamp() });
        await denied(batch.commit()); assert.equal(await read(`reservations/${rid}`), undefined);
      }
    });
    await t.test("editing pending, active, completed and cancelled history leaves every reservation document unchanged", async () => {
      const key = await listing("edit-all-states"), before = [];
      for (const status of ["pending", "checked_out", "completed", "cancelled"]) {
        const rid = await reservation(key, status); before.push([rid, await read(`reservations/${rid}`)]);
      }
      await act(key, "edit", { details: details(await row(key)) });
      for (const [rid, data] of before) {
        assert.deepEqual(await read(`reservations/${rid}`), data);
        assert.equal((await read(`reservationListingSnapshots/${rid}`)).listing.title, "Original drill");
      }
    });
    await t.test("unknown payment state blocks deletion rather than guessing financial resolution", async () => {
      const key = await listing("unknown-payment"); await reservation(key, "cancelled", { paymentStatus: "unknown" });
      await assert.rejects(act(key, "delete"), error => error.details.reason === "active");
    });
    await t.test("new requests use the new prices and immutable listing details", async () => {
      const key = await listing("new-prices"), original = await row(key);
      await act(key, "edit", { details: details(original, { lockerOnly: false }) });
      const rid = await service(borrower, "reservation-service.ts").requestListingDates(key, "2026-12-20", "2026-12-21", "in_person");
      const res = await read(`reservations/${rid}`); assert.equal(res.ratePerDaySnapshot, 30); assert.equal(res.depositSnapshot, 70);
      assert.equal(res.listingSnapshot.title, "Edited drill"); assert.deepEqual(res.listingSnapshot.unavailableDateRanges, []);
      await act(key, "edit", { details: details(original, { title: "Changed again" }) });
      assert.deepEqual(await read(`reservations/${rid}`), res);
    });
    for (const action of ["pause", "delete"]) {
      await t.test(`concurrent request and ${action} cannot create an unavailable booking`, async () => {
        const key = await listing(`race-${action}`);
        const results = await Promise.allSettled([act(key, action), service(borrower, "reservation-service.ts").requestListingDates(key, "2026-12-20", "2026-12-21", "in_person")]);
        const current = await row(key), res = await db.collection("reservations").where("listingId", "==", key).get();
        if (action === "delete" && current.status === "deleted") assert.equal(res.size, 0);
        else if (action === "delete") { assert.equal(res.size, 1); assert.equal(results[0].status, "rejected"); }
        else { assert.equal(current.status, "paused"); assert.equal(results[0].status, "fulfilled"); }
      });
    }
    await t.test("simultaneous edits reject the stale version", async () => {
      const key = await listing("edit-race"), original = await row(key);
      const results = await Promise.allSettled(["First change", "Second change"].map(title => functions().manageListing.run({ auth: { uid: owner }, data: {
        listingId: key, action: "edit", expectedVersion: 0, details: details(original, { title }),
      } })));
      assert.equal(results.filter(result => result.status === "fulfilled").length, 1);
      assert.equal(results.find(result => result.status === "rejected").reason.code, "aborted");
    });
    await t.test("request racing an edit preserves terms and is retryable after transaction contention", async () => {
      const key = await listing("request-edit-race"), original = await row(key);
      const [edit, request] = await Promise.allSettled([
        act(key, "edit", { details: details(original, { lockerOnly: false }) }),
        service(borrower, "reservation-service.ts").requestListingDates(key, "2026-12-20", "2026-12-21", "in_person"),
      ]);
      let rid;
      if (request.status === "rejected") {
        // Rule evaluation can reject a stale price before the SDK retries its
        // optimistic transaction. No booking may be committed at that old price.
        assert.match(request.reason.message, /Reload the listing and confirm/);
        assert.equal((await db.collection("reservations").where("listingId", "==", key).get()).size, 0);
        assert.equal(edit.status, "fulfilled");
        rid = await service(borrower, "reservation-service.ts").requestListingDates(key, "2026-12-20", "2026-12-21", "in_person");
      } else rid = request.value;
      // The emulator can terminate a contended transaction instead of retrying it.
      // This must be reported as failure, commit nothing, and support a safe retry.
      if (edit.status === "rejected") {
        assert.equal(edit.reason.code, "unavailable");
        assert.equal((await row(key)).managementVersion, undefined);
        await act(key, "edit", { details: details(original, { lockerOnly: false }) });
      }
      const res = await read(`reservations/${rid}`);
      assert([10, 30].includes(res.ratePerDaySnapshot));
      const preserved = res.listingSnapshot ?? (await read(`reservationListingSnapshots/${rid}`)).listing;
      assert.equal(preserved.ratePerDay, res.ratePerDaySnapshot);
      assert.equal(preserved.title, res.ratePerDaySnapshot === 10 ? "Original drill" : "Edited drill");
    });
    await t.test("a timeout after commit cannot cause a stale retry to overwrite the saved edit", async () => {
      const key = await listing("commit-timeout"), original = await row(key);
      const client = service(owner, "listing-management.ts", { "firebase/functions": {
        getFunctions: () => ({}), httpsCallable: () => async data => {
          await functions().manageListing.run({ auth: { uid: owner }, data });
          throw { code: "functions/unavailable", message: "sensitive transport details" };
        },
      } });
      await assert.rejects(client.manageListing(original, "edit", details(original)), /temporarily unavailable/);
      const saved = await row(key); assert.equal(saved.title, "Edited drill");
      await assert.rejects(service(owner).manageListing(original, "edit", details(original, { title: "Stale overwrite" })), /changed while/);
      assert.deepEqual(await row(key), saved);
    });
    await t.test("transaction failure leaves listing, reservations and legacy snapshots unchanged", async () => {
      const key = await listing("failure"), rid = await reservation(key, "approved"), original = await row(key);
      const originalTransaction = db.runTransaction;
      db.runTransaction = function (action, ...options) {
        return originalTransaction.call(this, tx => action(new Proxy(tx, { get(target, property) {
          if (property === "update") return () => { throw new Error("Simulated internal failure with sensitive data"); };
          const value = target[property]; return typeof value === "function" ? value.bind(target) : value;
        } })), ...options);
      };
      try { await assert.rejects(act(key, "edit", { details: details(original) }), error => error.code === "unavailable" && !error.message.includes("sensitive")); }
      finally { db.runTransaction = originalTransaction; }
      assert.deepEqual(await row(key), original); assert.equal(await read(`reservationListingSnapshots/${rid}`), undefined);
      await act(key, "edit", { details: details(original) });
    });
    await t.test("published photos cannot be overwritten or deleted, and removed listings cannot receive uploads", async () => {
      const key = await listing("storage"), photo = S.ref(stores[owner], `listings/${owner}/${key}/unique.jpg`);
      await S.uploadBytes(photo, new Uint8Array([1, 2, 3]), { contentType: "image/jpeg" });
      await denied(S.uploadBytes(S.ref(stores[stranger], `listings/${owner}/${key}/unauthorized.jpg`), new Uint8Array([1]), { contentType: "image/jpeg" }));
      const url = await S.getDownloadURL(photo), original = await row(key);
      await act(key, "edit", { details: details(original, { imageUrls: [url] }) });
      await denied(S.uploadBytes(photo, new Uint8Array([4]), { contentType: "image/jpeg" })); await denied(S.deleteObject(photo));
      await act(key, "delete");
      await denied(S.uploadBytes(S.ref(stores[owner], `listings/${owner}/${key}/new.jpg`), new Uint8Array([1]), { contentType: "image/jpeg" }));
      assert((await S.getBytes(photo)).byteLength > 0);
    });
    await t.test("cross-owner photos and invalid fields, dates, and prices are rejected", async () => {
      const key = await listing("invalid"), original = await row(key);
      for (const patch of [{ ownerUid: stranger }, { ratePerDay: -1 }, { category: "invalid" }, { imageUrls: [`https://firebasestorage.googleapis.com/v0/b/${bucket}/o/listings%2F${stranger}%2Fother%2Fx.jpg?alt=media`] },
        { blockedDates: [{ startDate: "2026-02-30", endDate: "2026-03-02" }] }]) {
        await assert.rejects(act(key, "edit", { details: details(original, patch) }), error => error.code === "invalid-argument");
      }
      assert.deepEqual(await row(key), original);
    });
    await t.test("upload failures preserve listing and history and backend details stay private", async () => {
      const key = await listing("upload-failure"), original = await row(key);
      const client = service(owner, "listing-management.ts", { fetch: async () => { throw new Error("network failure"); } });
      const draft = { title: original.title, description: original.description, category: original.category, condition: original.condition,
        ratePerDay: "20", deposit: "50", lockerOnly: false };
      await assert.rejects(client.saveListingEdit(original, draft, [{ uri: "file:///new.jpg" }], []), /photos could not be uploaded/);
      assert.deepEqual(await row(key), original);
      assert(!client.listingManagementError({ code: "functions/internal", message: "sensitive" }).includes("sensitive"));
    });
    await t.test("profile browsing shows only available listings while owner management includes paused listings", async () => {
      const available = await listing("browse-available"), paused = await listing("browse-paused"), deleted = await listing("browse-deleted");
      await act(paused, "pause"); await act(deleted, "delete");
      const publicRows = await observe((next, error) => service(borrower, "listing-service.ts").subscribeToAvailableListings(next, error, owner), rows => rows.some(row => row.listingId === available));
      assert(publicRows.every(row => row.status === "available"));
      const ownRows = await observe((next, error) => service(owner).subscribeToOwnerListings(owner, next, error), rows => rows.some(row => row.listingId === paused));
      assert(!ownRows.some(row => row.listingId === deleted));
      await assert.rejects(observe((next, error) => service("anonymous").subscribeToOwnerListings(owner, next, error), () => true), error => error.code === "permission-denied");
    });
    await t.test("legacy document IDs remain canonical and Save Changes persists through the real service", async () => {
      const key = await listing("legacy-cached-id");
      await db.doc(`listings/${key}`).update({ listingId: "outdated-cache" });
      const current = await service(owner, "listing-service.ts").getListing(key);
      assert.equal(current.listingId, key); assert.equal(current.managementVersion, undefined);
      const result = await service(owner).saveListingEdit(current, {
        title: "Persisted title", description: "Saved through the actual listing edit service.", category: "power_tools", condition: "Good",
        ratePerDay: "22", deposit: "50", lockerOnly: false,
      }, current.imageUrls.map(uri => ({ uri, storageUrl: uri })), []);
      assert.equal(result.listingId, key); assert.equal(result.managementVersion, 1);
      const reloaded = await service(owner, "listing-service.ts").getListing(key);
      assert.equal(reloaded.title, "Persisted title"); assert.equal(reloaded.ratePerDay, 22);
      assert.equal(reloaded.reservationSnapshotVersion, 1);
      await service(owner).manageListing(reloaded, "pause");
      assert.equal((await row(key)).status, "paused");
      await service(owner).manageListing(await service(owner, "listing-service.ts").getListing(key), "make_available");
      const rid = await service(borrower, "reservation-service.ts").requestListingDates(key, "2026-12-20", "2026-12-21", "in_person");
      assert.equal((await read(`reservations/${rid}`)).listingSnapshot.listingId, key);
    });
    await t.test("deployed legacy in-person listings and reservations without lockerId remain usable", async () => {
      const key = await listing("deployed-legacy-policy");
      await db.doc(`listings/${key}`).update({ lockerOnly: AF.FieldValue.delete(), pickupMethod: "in_person" });
      const rid = await service(borrower, "reservation-service.ts").requestListingDates(key, "2026-12-20", "2026-12-21", "in_person");
      // Existing Stripe rules require an already-paid fixture before handoff.
      await db.doc(`reservations/${rid}`).update({ lockerId: AF.FieldValue.delete(), paymentStatus: "paid" });
      await service(owner, "reservation-service.ts").respondToReservation(rid, "approved");
      assert.equal((await read(`reservations/${rid}`)).status, "approved");
      await F.updateDoc(F.doc(clients[owner], "reservations", rid), { status: "checked_out", updatedAt: F.serverTimestamp() });
      await F.updateDoc(F.doc(clients[borrower], "reservations", rid), { status: "ready_to_return", updatedAt: F.serverTimestamp() });
      assert.equal((await read(`reservations/${rid}`)).lockerId, undefined);
      await act(key, "edit", { details: details(await row(key), { lockerOnly: false }) });
      assert.equal((await row(key)).lockerOnly, false);
      assert.equal((await read(`reservations/${rid}`)).status, "ready_to_return");
    });
    await t.test("missing or malformed pickup policies fail closed instead of granting new requests", async () => {
      const key = await listing("invalid-legacy-policy");
      await db.doc(`listings/${key}`).update({ lockerOnly: AF.FieldValue.delete() });
      await assert.rejects(service(borrower, "reservation-service.ts").requestListingDates(key, "2026-12-20", "2026-12-21", "in_person"), /Reload the listing and confirm/);
      assert.equal((await db.collection("reservations").where("listingId", "==", key).get()).size, 0);
    });
    await t.test("participant conversation queries survive deployment without exposing other conversations", async () => {
      const cid = id("existing-conversation");
      await db.doc(`conversations/${cid}`).set({ participantUids: [owner, borrower], ownerUid: owner, borrowerUid: borrower });
      for (const uid of [owner, borrower]) {
        const rows = await F.getDocs(F.query(F.collection(clients[uid], "conversations"), F.where("participantUids", "array-contains", uid)));
        assert(rows.docs.some(doc => doc.id === cid));
      }
      await denied(F.getDocs(F.collection(clients[owner], "conversations")));
      await denied(F.getDoc(F.doc(clients[stranger], "conversations", cid)));
      await denied(F.getDocs(F.query(F.collection(clients[stranger], "conversations"), F.where("participantUids", "array-contains", owner))));
    });
    await t.test("deployed condition reports retain participant access, role restrictions, and immutability", async () => {
      const key = await listing("existing-condition-reports");
      const rid = await reservation(key, "approved");
      const report = (stage, uid) => ({ reservationId: rid, listingId: key, stage, createdByUid: uid,
        condition: "good", notes: "Condition recorded before the handoff.", photos: ["existing-photo"], createdAt: F.serverTimestamp() });
      const ref = (uid, stage) => F.doc(clients[uid], "reservations", rid, "conditionLogs", stage);
      await denied(F.setDoc(ref(borrower, "before_handoff"), report("before_handoff", borrower)));
      await F.setDoc(ref(owner, "before_handoff"), report("before_handoff", owner));
      assert((await F.getDoc(ref(borrower, "before_handoff"))).exists());
      await denied(F.getDoc(ref(stranger, "before_handoff")));
      await denied(F.updateDoc(ref(owner, "before_handoff"), { notes: "Overwritten" }));
      await denied(F.deleteDoc(ref(owner, "before_handoff")));
      await denied(F.setDoc(ref(owner, "invalid-stage"), report("invalid-stage", owner)));
      await db.doc(`reservations/${rid}`).update({ status: "checked_out" });
      await denied(F.setDoc(ref(owner, "before_return"), report("before_return", owner)));
      await F.setDoc(ref(borrower, "before_return"), report("before_return", borrower));
      assert((await F.getDoc(ref(owner, "before_return"))).exists());
      await denied(F.getDoc(ref("anonymous", "before_return")));
    });
    await t.test("deployed condition-photo upload and read permissions remain available", async () => {
      const location = `condition-logs/${owner}/${id("existing-report")}/before_handoff/photo.jpg`;
      const photo = S.ref(stores[owner], location);
      await S.uploadBytes(photo, new Uint8Array([1, 2, 3]), { contentType: "image/jpeg" });
      assert.equal((await S.getBytes(S.ref(stores[borrower], location))).byteLength, 3);
      await denied(S.updateMetadata(photo, { customMetadata: { changed: "true" } }));
      await denied(S.uploadBytes(S.ref(stores[stranger], location.replace("photo.jpg", "other.jpg")), new Uint8Array([1]), { contentType: "image/jpeg" }));
      await denied(S.uploadBytes(S.ref(stores[owner], location.replace("before_handoff", "invalid")), new Uint8Array([1]), { contentType: "image/jpeg" }));
      await denied(S.getBytes(S.ref(stores.anonymous, location)));
      await S.deleteObject(photo); // Preserve the existing deployed deletion policy for this unrelated image type.
    });
    await t.test("7fa2114 rules still permit legacy requests and responses while denied snapshots remain non-blocking", async () => {
      const root = path.resolve(__dirname, "../..");
      const baseline = execFileSync("git", ["show", "7fa2114:firestore.rules"], { cwd: root, encoding: "utf8" });
      const restored = fs.readFileSync(path.join(root, "firestore.rules"), "utf8");
      async function setRules(content) {
        assert.match(process.env.FIRESTORE_EMULATOR_HOST, /^(127\.0\.0\.1|localhost):\d+$/);
        assert(projectId.startsWith("demo-"));
        const response = await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${projectId}:securityRules`, {
          method: "PUT", headers: { "Content-Type": "application/json", Authorization: "Bearer owner" },
          body: JSON.stringify({ rules: { files: [{ name: "security.rules", content }] } }),
        });
        assert(response.ok, await response.text());
      }
      try {
        await setRules(baseline);
        const key = await listing("baseline-requests");
        const rid = await service(borrower, "reservation-service.ts").requestListingDates(key, "2026-12-20", "2026-12-21", "in_person");
        const data = await read(`reservations/${rid}`); assert.equal(data.listingSnapshot, undefined);
        await denied(F.getDoc(F.doc(clients[borrower], "reservationListingSnapshots", rid)));
        for (const uid of [owner, borrower]) {
          const display = await observe(next => service(uid, "reservation-listing-service.ts").subscribeToReservationListing(data, next),
            state => state.listing?.title === "Original drill" && state.notice?.includes("could not be verified"));
          assert.equal(display.source, "current_listing");
        }
        await service(owner, "reservation-service.ts").respondToReservation(rid, "approved");
        assert.equal((await read(`reservations/${rid}`)).status, "approved");
        const declined = await service(borrower, "reservation-service.ts").requestListingDates(key, "2026-12-22", "2026-12-23", "in_person");
        await service(owner, "reservation-service.ts").respondToReservation(declined, "declined");
        assert.equal((await read(`reservations/${declined}`)).status, "declined");
      } finally { await setRules(restored); }
    });
  } finally {
    await Promise.all(apps.map(deleteApp)); await db.terminate(); await A.deleteApp(adminApp);
  }
});
