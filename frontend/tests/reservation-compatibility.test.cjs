/* global __dirname */
const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
function load(file, resolve) {
  const code = ts.transpileModule(
    fs.readFileSync(path.resolve(__dirname, "..", file), "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
        target: ts.ScriptTarget.ES2021,
      },
    },
  ).outputText;
  const exports = {};
  new Function("exports", "require", code)(exports, resolve);
  return exports;
}
const reservation = {
  reservationId: "booking",
  listingId: "actual-document",
  ownerUid: "owner",
  borrowerUid: "borrower",
  status: "ready_for_pickup",
  pickupMethod: "smart_locker",
  lockerId: "locker-1",
  startDate: "2026-12-10",
  endDate: "2026-12-12",
  ratePerDaySnapshot: 12,
  depositSnapshot: 45,
};
function subscription(record = reservation, options = {}) {
  const events = [],
    listeners = {};
  const service = load("services/reservation-listing-service.ts", (name) => {
    if (name === "@/lib/firebase") return { db: {} };
    if (name === "@/services/listing-service")
      return {
        subscribeToListing: (id, next, error) => {
          assert.equal(id, record.listingId);
          listeners.live = next;
          listeners.liveError = error;
          if (options.liveThrows) throw new Error("internal");
          return () => {
            listeners.liveStopped = true;
          };
        },
      };
    if (name === "firebase/firestore")
      return {
        doc: (_db, collection, id) => {
          assert.equal(collection, "reservationListingSnapshots");
          assert.equal(id, record.reservationId);
          return {};
        },
        onSnapshot: (_ref, next, error) => {
          listeners.history = (data) => next({ data: () => data });
          listeners.historyError = error;
          if (options.historyThrows) throw new Error("permission denied");
          return () => {
            listeners.historyStopped = true;
          };
        },
      };
    throw new Error(name);
  });
  const stop = service.subscribeToReservationListing(record, (state) =>
    events.push(state),
  );
  return { events, listeners, stop, latest: () => events.at(-1) };
}
test("legacy snapshot permission failures preserve loaded listing information", () => {
  const store = subscription();
  store.listeners.live({
    listingId: reservation.listingId,
    title: "Live item",
    imageUrls: ["photo"],
  });
  assert.equal(
    store.latest().listing.title,
    "Live item",
    "do not wait for snapshot permission",
  );
  store.listeners.historyError({
    code: "permission-denied",
    message: "sensitive trace",
  });
  assert.equal(store.latest().listing.title, "Live item");
  assert.equal(store.latest().source, "current_listing");
  assert.match(store.latest().notice, /could not be verified/);
  assert(!store.latest().notice.includes("sensitive"));
  store.stop();
  assert(store.listeners.liveStopped && store.listeners.historyStopped);
});
test("missing snapshot documents use a labelled current listing, including paused and deleted listings", () => {
  for (const status of ["available", "paused", "deleted"]) {
    const store = subscription();
    store.listeners.history(undefined);
    store.listeners.live({
      listingId: reservation.listingId,
      title: "Retained item",
      imageUrls: [],
      status,
    });
    assert.equal(store.latest().listing.title, "Retained item");
    assert.match(store.latest().notice, /Original item details were not saved/);
    store.stop();
  }
});
test("a later historical reference is never labelled as original agreed details", () => {
  const store = subscription();
  store.listeners.live({
    listingId: reservation.listingId,
    title: "Edited item",
    imageUrls: [],
  });
  store.listeners.history({
    source: "legacy_listing_at_first_edit",
    listing: {
      listingId: reservation.listingId,
      title: "Earlier reference",
      imageUrls: [],
    },
  });
  assert.equal(store.latest().listing.title, "Earlier reference");
  assert.equal(store.latest().source, "historical_reference");
  assert.match(
    store.latest().notice,
    /Original requested details were not recorded/,
  );
  store.stop();
});
test("valid request snapshots need no Firestore reads and survive a missing live listing", () => {
  const store = subscription({
    ...reservation,
    listingSnapshot: {
      listingId: reservation.listingId,
      ownerUid: "owner",
      title: "Agreed item",
      imageUrls: [],
    },
  });
  assert.equal(store.latest().source, "request_snapshot");
  assert.equal(store.latest().listing.title, "Agreed item");
  assert.equal(store.listeners.live, undefined);
  assert.equal(store.listeners.history, undefined);
});
test("partial and mismatched snapshots do not crash or show another listing", () => {
  for (const snapshot of [
    {},
    { listingId: "another-document", title: "Wrong item" },
    { ownerUid: "another-owner", title: "Wrong owner" },
  ]) {
    const store = subscription({ ...reservation, listingSnapshot: snapshot });
    store.listeners.live({
      listingId: reservation.listingId,
      title: "Correct item",
      imageUrls: null,
    });
    store.listeners.history(undefined);
    assert.equal(store.latest().listing.title, "Correct item");
    assert.deepEqual(store.latest().listing.imageUrls, []);
    store.stop();
  }
});
test("missing live documents and failures remain explicit without inventing listing data", () => {
  const store = subscription();
  store.listeners.live(null);
  store.listeners.history(undefined);
  assert.equal(store.latest().listing, null);
  assert.equal(store.latest().loading, false);
  assert.match(store.latest().notice, /unavailable/);
  store.listeners.liveError({ code: "unavailable" });
  assert.match(store.latest().notice, /could not be loaded/);
  store.stop();
  const syncFailure = subscription(reservation, {
    liveThrows: true,
    historyThrows: true,
  });
  assert.equal(syncFailure.latest().loading, false);
  assert.equal(syncFailure.latest().listing, null);
  syncFailure.stop();
});
test("subscriptions for separate reservations sharing one listing do not share historical details", () => {
  const first = subscription(),
    second = subscription({ ...reservation, reservationId: "second-booking" });
  first.listeners.history({
    listing: {
      listingId: reservation.listingId,
      title: "First reference",
      imageUrls: [],
    },
  });
  second.listeners.history({
    listing: {
      listingId: reservation.listingId,
      title: "Second reference",
      imageUrls: [],
    },
  });
  assert.equal(first.latest().listing.title, "First reference");
  assert.equal(second.latest().listing.title, "Second reference");
  first.stop();
  const count = first.events.length;
  first.listeners.historyError({ code: "unavailable" });
  assert.equal(first.events.length, count);
  second.stop();
});
test("listing reads use the Firestore document ID even if cached IDs are missing or stale", async () => {
  for (const cached of [
    { title: "Legacy" },
    { listingId: "stale-cache", title: "Legacy" },
  ]) {
    const snapshot = {
      id: "actual-document",
      exists: () => true,
      data: () => cached,
    };
    const service = load("services/listing-service.ts", (name) => {
      if (name === "@/lib/firebase") return {};
      if (name === "firebase/storage") return {};
      if (name === "firebase/firestore")
        return {
          doc: () => ({}),
          getDoc: async () => snapshot,
          onSnapshot: (_ref, next) => {
            next(snapshot);
            return () => {};
          },
        };
      throw new Error(name);
    });
    assert.equal(
      (await service.getListing("actual-document")).listingId,
      "actual-document",
    );
    service.subscribeToListing(
      "actual-document",
      (listing) => assert.equal(listing.listingId, "actual-document"),
      assert.fail,
    );
  }
});
function management(response, failure) {
  return load("services/listing-management.ts", (name) => {
    if (name === "@/lib/firebase")
      return { auth: { currentUser: { uid: "owner" } } };
    if (
      name === "@/services/listing-service" ||
      name === "expo-crypto" ||
      name === "firebase/firestore" ||
      name === "firebase/storage"
    )
      return {};
    if (name === "firebase/functions")
      return {
        getFunctions: () => ({}),
        httpsCallable: () => async () => {
          if (failure) throw failure;
          return { data: response };
        },
      };
    throw new Error(name);
  });
}
test("an undeployed callable is distinguished from a backend-confirmed missing listing", async () => {
  const item = {
    listingId: "actual-document",
    ownerUid: "owner",
    status: "available",
  };
  await assert.rejects(
    management(null, { code: "functions/not-found" }).manageListing(
      item,
      "pause",
    ),
    /not available on the server/,
  );
  await assert.rejects(
    management(null, {
      code: "functions/not-found",
      details: { reason: "listing_missing" },
    }).manageListing(item, "pause"),
    /document no longer exists/,
  );
});
test("management success requires a matching persisted-mutation acknowledgement", async () => {
  const item = {
    listingId: "actual-document",
    ownerUid: "owner",
    status: "available",
  };
  for (const response of [
    undefined,
    { status: "paused" },
    {
      listingId: "wrong",
      action: "pause",
      status: "paused",
      managementVersion: 1,
    },
    {
      listingId: item.listingId,
      action: "pause",
      status: "paused",
      managementVersion: 0,
    },
  ]) {
    await assert.rejects(
      management(response).manageListing(item, "pause"),
      /temporarily unavailable/,
    );
  }
  const result = {
    listingId: item.listingId,
    action: "pause",
    status: "paused",
    managementVersion: 1,
  };

  assert.deepEqual(
    await management(result).manageListing(item, "pause"),
    result,
  );
});
test("a missing management deployment fails before any new photo is read or uploaded", async () => {
  let photoReads = 0;
  const client = load("services/listing-management.ts", (name) => {
    if (name === "@/lib/firebase")
      return { auth: { currentUser: { uid: "owner" } } };
    if (name === "@/services/listing-service")
      return { validateListingDraft: (value) => value };
    if (name === "expo-crypto" || name === "firebase/firestore") return {};
    if (name === "firebase/storage")
      return {
        ref: () => {
          photoReads++;
        },
      };
    if (name === "firebase/functions")
      return {
        getFunctions: () => ({}),
        httpsCallable: () => async () => {
          throw { code: "functions/not-found" };
        },
      };
    throw new Error(name);
  });
  await assert.rejects(
    client.saveListingEdit(
      { listingId: "actual-document", ownerUid: "owner", status: "available" },
      {},
      [{ uri: "new-photo" }],
      [],
    ),
    /not available on the server/,
  );
  assert.equal(photoReads, 0);
});
function renderCard(component, state, booking) {
  const native = (tag) =>
    function Native({ children }) {
      return React.createElement(tag, null, children);
    };
  const pricing = load("utils/reservation-pricing.ts", require);
  const resolve = (name) => {
    if (name === "react" || name === "react/jsx-runtime") return require(name);
    if (name === "react-native")
      return {
        Text: native("span"),
        View: native("div"),
        Pressable: native("button"),
        ActivityIndicator: native("i"),
        Modal: ({ visible, children }) => (visible ? children : null),
        StyleSheet: { create: (value) => value },
        Platform: { OS: "ios" },
        Alert: { alert() {} },
      };
    if (name === "expo-image") return { Image: native("i") };
    if (name === "@/constants/colors") return { COLORS: {} };
    if (name === "@/hooks/useReservationListing")
      return { useReservationListing: () => state };
    if (name === "@/hooks/useActivePasscode")
      return {
        useActivePasscode: () => ({
          passcode: null,
          loading: false,
          error: null,
        }),
      };
    if (name === "@/hooks/useConditionLogs")
      return {
        useConditionLog: () => ({
          conditionLog: null,
          loading: false,
          error: null,
        }),
      };

    if (name === "@/hooks/useReservationDispute")
      return {
        useReservationDispute: () => ({
          hasDispute: false,
          loading: false,
          error: null,
        }),
      };

    if (name === "expo-router")
      return {
        router: {
          push: () => {},
        },
      };
    if (name === "@/services/reservation-service") return {};
    if (name === "@/services/stripe-service")
      return { describeDeposit: () => null };
    if (name === "@/components/reservations/ReservationPaymentHistory")
      return { __esModule: true, default: () => null };
    if (name === "@/utils/reservation-pricing") return pricing;
    if (name === "@/components/reservations/ListingHistoryNotice")
      return load("components/reservations/ListingHistoryNotice.tsx", resolve);
    if (name === "./LockerRecoveryActions")
      return load("components/reservations/LockerRecoveryActions.tsx", resolve);
    if (name.startsWith("@/components/reviews/"))
      return { __esModule: true, default: () => null };
    throw new Error(name);
  };
  const Card = load(
    `components/reservations/${component}.tsx`,
    resolve,
  ).default;
  return renderToStaticMarkup(
    React.createElement(Card, { reservation: booking }),
  );
}

test("cancelled borrowing retains lender retrieval controls only while a physical obligation remains", () => {
  const state = { listing: null, loading: false, notice: null };
  const reservation = {
    reservationId: "cancelled-pickup",
    listingId: "item",
    status: "cancelled",
    pickupMethod: "smart_locker",
    lockerId: "locker_2",
    lockerRecoveryState: "lender_retrieval_required",
    startDate: "2026-12-01",
    endDate: "2026-12-02",
    ratePerDaySnapshot: 10,
    depositSnapshot: 20,
  };
  const unresolved = renderCard("IncomingReservationCard", state, reservation);
  assert.match(unresolved, /Item Ready for Retrieval/);
  assert.match(unresolved, /Recover locker access/);
  const resolved = renderCard("IncomingReservationCard", state, {
    ...reservation,
    lockerRecoveryState: "resolved",
  });
  assert.doesNotMatch(resolved, /Item Ready for Retrieval/);
});

test("unsized legacy reservations expose owner confirmation without changing historical details", () => {
  const output = renderCard(
    "IncomingReservationCard",
    { listing: null, loading: false, notice: null },
    {
      reservationId: "legacy",
      listingId: "item",
      status: "approved",
      pickupMethod: "smart_locker",
      lockerId: null,
      startDate: "2026-12-01",
      endDate: "2026-12-02",
      ratePerDaySnapshot: 10,
      depositSnapshot: 20,
    },
  );
  assert.match(output, /Confirm standard locker fit/);
  assert.match(output, /Confirm large locker fit/);
  assert.match(
    output,
    /does not change the original listing or reservation terms/,
  );
});
for (const component of [
  "BorrowingReservationCard",
  "IncomingReservationCard",
]) {
  test(`${component} keeps dates, recorded prices and locker controls when item reads fail or are pending`, () => {
    for (const loading of [false, true]) {
      const booking = {
        ...reservation,
        status: component.startsWith("Incoming")
          ? "approved"
          : "ready_for_pickup",
      };
      const html = renderCard(
        component,
        { listing: null, loading, notice: "Item details could not be loaded." },
        booking,
      );
      assert(html.includes("2026-12-10"));
      assert(html.includes("12.00"));
      assert(html.includes("45.00"));
      assert(html.includes("Item details could not be loaded"));

      if (component === "IncomingReservationCard") {
        // Lender must complete the condition log before locker drop-off.
        assert(html.includes("Complete Condition Log"));
      } else {
        assert(html.includes("Locker"));
      }
    }
    const missingMoney = renderCard(
      component,
      { listing: null, loading: false, notice: "Item details unavailable" },
      {
        ...reservation,
        ratePerDaySnapshot: undefined,
        depositSnapshot: undefined,
      },
    );
    assert(missingMoney.includes("Not recorded"));
    assert(!missingMoney.includes("NaN"));
  });
}

for (const component of [
  "BorrowingReservationCard",
  "IncomingReservationCard",
]) {
  test(`DEP1 ${component} displays the agreed deposit instead of an edited listing amount`, () => {
    for (const [depositSnapshot, expected] of [
      [null, "No deposit"],
      [0, "$0.00"],
      [12.34, "$12.34"],
      [undefined, "Not recorded"],
    ]) {
      const html = renderCard(
        component,
        {
          listing: { title: "Edited drill", deposit: 999, imageUrls: [] },
          loading: false,
          notice: null,
        },
        { ...reservation, paymentStatus: "paid", depositSnapshot },
      );
      assert(html.includes(expected));
      assert(!html.includes("$999.00"));
    }
  });
}
