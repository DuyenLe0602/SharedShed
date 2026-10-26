/* global __dirname */
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

// Exercise the real service code with controlled Firestore events and callables.
function loadService(filename, dependencies, globals = {}) {
  const source = readFileSync(path.join(__dirname, '../services', filename), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021 },
    fileName: filename,
  });
  const exports = {};
  vm.runInNewContext(outputText, {
    exports,
    console: { error() {} },
    setTimeout: () => 1,
    clearTimeout() {},
    require(name) {
      assert.ok(name in dependencies, `Unexpected dependency: ${name}`);
      return dependencies[name];
    },
    ...globals,
  }, { filename });
  return exports;
}

function passcodeService(user = { uid: 'lender' }) {
  let listener;
  let errorListener;
  let subscribed = false;
  let constraints;
  let now = Date.now();
  let expirationTask;
  const service = loadService('passcode-service.ts', {
    'expo-crypto': {},
    '@/lib/firebase': { auth: { currentUser: user }, db: {} },
    'firebase/firestore': {
      collection: (_db, name) => name,
      where: (...args) => args,
      query: (_collection, ...filters) => { constraints = filters; return filters; },
      onSnapshot: (_query, onData, onError) => {
        listener = onData;
        errorListener = onError;
        subscribed = true;
        return () => { subscribed = false; };
      },
    },
  }, {
    Date: class extends Date { static now() { return now; } },
    setTimeout(callback) { expirationTask = callback; return 1; },
    clearTimeout() { expirationTask = undefined; },
  });
  return {
    service,
    now: () => now,
    timerPending: () => Boolean(expirationTask),
    advance(ms) { now += ms; expirationTask?.(); },
    filters: () => JSON.parse(JSON.stringify(constraints)),
    emit(docs) { if (subscribed) listener({ docs }); },
    fail(error) { errorListener(error); },
  };
}

test('a code created after the initial empty snapshot appears without reopening the card', () => {
  const store = passcodeService();
  const received = [];
  const stop = store.service.subscribeToActivePasscodeForPurpose(
    'same-day', 'lender_dropoff', value => received.push(value), assert.fail,
  );
  store.emit([]); // Approval and locker assignment are already visible.
  assert.equal(received[0], null);
  store.emit([{ id: '123456', data: () => ({ code: '123456', validFrom: { toMillis: () => Date.now() - 1000 }, expiresAt: { toMillis: () => Date.now() + 60000 } }) }]);
  assert.equal(received[1].code, '123456');
  assert.equal(received[1].passcodeId, '123456');
  assert.deepEqual(store.filters(), [
    ['userUid', '==', 'lender'],
    ['reservationId', '==', 'same-day'],
    ['purpose', '==', 'lender_dropoff'],
    ['status', '==', 'active'],
  ]);
  stop();
  store.emit([]);
  assert.equal(received.length, 2, 'unmounted cards must stop receiving updates');
});

test('borrower cards receive replacement codes and removal of consumed codes', () => {
  const store = passcodeService({ uid: 'borrower' });
  const received = [];
  store.service.subscribeToActivePasscodeForPurpose(
    'reservation', 'borrower_pickup', value => received.push(value?.code ?? null), assert.fail,
  );
  store.emit([{ id: '123456', data: () => ({ code: '123456', validFrom: { toMillis: () => Date.now() - 1000 }, expiresAt: { toMillis: () => Date.now() + 60000 } }) }]);
  store.emit([{ id: '654321', data: () => ({ code: '654321', validFrom: { toMillis: () => Date.now() - 1000 }, expiresAt: { toMillis: () => Date.now() + 60000 } }) }]);
  store.emit([]);
  assert.deepEqual(received, ['123456', '654321', null]);
});

test('subscription errors reach the card and signed-out subscriptions are rejected', () => {
  const store = passcodeService();
  const failure = new Error('permission-denied');
  let received;
  store.service.subscribeToActivePasscodeForPurpose('reservation', 'lender_dropoff', assert.fail, error => { received = error; });
  store.fail(failure);
  assert.equal(received, failure);
  assert.throws(() => passcodeService(null).service.subscribeToActivePasscodeForPurpose(
    'reservation', 'lender_dropoff', assert.fail, assert.fail,
  ), /signed in/);
});

function reservationService({ pickupMethod = 'smart_locker', notificationFails = false, setupFails = false, startDate, setupResult = { lockerId: 'locker', passcode: '123456' } }) {
  const events = [];
  const reservation = {
    status: 'pending', ownerUid: 'lender', borrowerUid: 'borrower',
    listingId: 'listing', pickupMethod, startDate, endDate: startDate,
  };
  const service = loadService('reservation-service.ts', {
    '@/lib/firebase': { auth: { currentUser: { uid: 'lender' } }, db: {} },
    '@/services/notifications-service': {
      createNotification: async () => {
        events.push('notification');
        if (notificationFails) throw new Error('Notification unavailable');
      },
    },
    'firebase/firestore': {
      doc: (_db, collection, id) => ({ collection, id }),
      serverTimestamp: () => 'now',
      runTransaction: async (_db, action) => action({
        get: async ref => ({
          id: ref.id, exists: () => true,
          data: () => ref.collection === 'reservations' ? reservation : { unavailableDateRanges: [] },
        }),
        update: (ref, data) => {
          if (ref.collection === 'reservations') events.push(data.status);
        },
      }),
    },
    'firebase/functions': {
      getFunctions: () => ({}),
      httpsCallable: (_functions, name) => async input => {
        assert.equal(name, 'assignLockerAndCreateDropoffPasscode');
        assert.equal(input.reservationId, 'reservation');
        events.push('locker-and-code');
        if (setupFails) throw { code: 'functions/resource-exhausted', message: 'sensitive backend details' };
        return { data: setupResult };
      },
    },
  });
  return { service, events };
}

for (const startDate of ['2026-10-22', '2026-10-23']) {
  test(`approval starts locker/code setup for ${startDate} even if notification delivery fails`, async () => {
    const { service, events } = reservationService({ startDate, notificationFails: true });
    await service.respondToReservation('reservation', 'approved');
    assert.deepEqual(events, ['approved', 'locker-and-code', 'notification']);
  });
}

test('declines and in-person approvals do not assign lockers', async () => {
  for (const [decision, pickupMethod] of [['declined', 'smart_locker'], ['approved', 'in_person']]) {
    const { service, events } = reservationService({ pickupMethod });
    await service.respondToReservation('reservation', decision);
    assert.deepEqual(events, [decision, 'notification']);
  }
});

test('locker setup failures remain visible to the caller', async () => {
  const { service, events } = reservationService({ setupFails: true });
  await assert.rejects(service.respondToReservation('reservation', 'approved'), /No Smart Lockers are currently available/);
  assert.deepEqual(events, ['approved', 'locker-and-code', 'notification']);
});


test('already-approved setup recovery does not approve again or send a duplicate notification', async () => {
  const { service, events } = reservationService({});
  const result = await service.retrySmartLockerSetup('reservation');
  assert.equal(result.lockerId, 'locker');
  assert.deepEqual(events, ['locker-and-code']);
});

test('backend error messages and details are never echoed to users', () => {
  const { service } = reservationService({});
  for (const code of ['internal', 'unavailable', 'not-found', 'permission-denied', 'failed-precondition', 'deadline-exceeded', 'unauthenticated', 'unexpected']) {
    const message = service.lockerSetupErrorMessage({ code: `functions/${code}`, message: 'secret backend trace', details: { passcode: '123456' } });
    assert(message.length > 20);
    assert(!message.includes('secret'));
    assert(!message.includes('123456'));
  }
});

test('capacity reasons distinguish size and configuration; unknown details stay private', () => {
  const { service } = reservationService({});
  assert.match(service.lockerSetupErrorMessage({ code: 'functions/resource-exhausted', details: { reason: 'no_standard_locker' } }), /Lockers 2–4/);
  assert.match(service.lockerSetupErrorMessage({ code: 'functions/resource-exhausted', details: { reason: 'no_large_locker' } }), /Locker 1/);
  assert.match(service.lockerSetupErrorMessage({ code: 'functions/failed-precondition', details: { reason: 'locker_configuration_required' } }), /configuration/);
  for (const reason of ['__proto__', 'toString', 'secret backend details']) {
    const message = service.lockerSetupErrorMessage({ code: 'functions/unavailable', details: { reason } });
    assert.equal(typeof message, 'string'); assert.doesNotMatch(message, /secret backend details|__proto__|toString/);
  }
});

test('expired and future codes remain hidden even when their stored status is active', () => {
  const store = passcodeService();
  const received = [];
  const stop = store.service.subscribeToActivePasscodeForPurpose('reservation', 'lender_dropoff', value => received.push(value), assert.fail);
  store.emit([{ id: '123456', data: () => ({ code: '123456', validFrom: { toMillis: () => 0 }, expiresAt: { toMillis: () => store.now() - 1 } }) }]);
  store.emit([{ id: '654321', data: () => ({ code: '654321', validFrom: { toMillis: () => Date.now() + 60000 }, expiresAt: { toMillis: () => Date.now() + 120000 } }) }]);
  assert.deepEqual(received, [null, null]);
  stop();
});


test('a displayed code disappears exactly at expiration without another Firestore event', () => {
  const store = passcodeService();
  const received = [];
  const start = store.now();
  const stop = store.service.subscribeToActivePasscodeForPurpose('reservation', 'lender_dropoff', code => received.push(code?.code ?? null), assert.fail);
  store.emit([{ id: '123456', data: () => ({ code: '123456', validFrom: { toMillis: () => start - 1000 }, expiresAt: { toMillis: () => start + 10 } }) }]);
  assert.deepEqual(received, ['123456']);
  store.advance(10);
  assert.deepEqual(received, ['123456', null]);
  stop();
});

test('unsubscribing from a data callback does not leave an expiration timer running', () => {
  const store = passcodeService();
  const received = [];
  const start = store.now();
  const stop = store.service.subscribeToActivePasscodeForPurpose('reservation', 'lender_dropoff', code => {
    received.push(code?.code ?? null);
    if (code) stop();
  }, assert.fail);
  store.emit([{ id: '123456', data: () => ({ code: '123456', validFrom: { toMillis: () => start - 1 }, expiresAt: { toMillis: () => start + 10 } }) }]);
  assert.equal(store.timerPending(), false);
  store.advance(10);
  assert.deepEqual(received, ['123456']);
});


test('an incomplete response from an older backend is never reported as setup success', async () => {
  const { service, events } = reservationService({ setupResult: { lockerId: null, passcode: null } });
  await assert.rejects(service.respondToReservation('reservation', 'approved'), /temporarily unavailable/);
  assert.deepEqual(events, ['approved', 'locker-and-code', 'notification']);
});
