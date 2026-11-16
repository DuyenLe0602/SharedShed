const assert = require('node:assert/strict');
const { test } = require('node:test');
const { pickupSubscription, pickupCardText, pickupCard } = require('./helpers/pickup-assignment.cjs');
const now = Date.now();
const reservation = { reservationId: 'pickup', borrowerUid: 'borrower', pickupMethod: 'smart_locker',
  status: 'ready_for_pickup', lockerId: 'locker_1', startDate: '2026-11-01', endDate: '2026-11-02' };
const code = (id = '100001', lockerId = 'locker_1', extra = {}) => ({ passcodeId: id, code: id, lockerId,
  reservationId: 'pickup', userUid: 'borrower', purpose: 'borrower_pickup', status: 'active', usedAt: null,
  validFrom: { toMillis: () => now - 1000 }, expiresAt: { toMillis: () => now + 60000,
    toDate: () => new Date(now + 60000) }, ...extra });

const subscribe = (locker = 'locker_1') => pickupSubscription('pickup', 'borrower', locker);
const confirmation = card => card.buttons.find(button => button.props.disabled !== undefined);

test('Locker 1 reservation / Locker 2 code is withheld by subscription and render guard', () => {
  const wrong = code('100001', 'locker_2'); const sub = subscribe(); sub.emit([wrong]);
  assert.equal(sub.selected(), null); sub.stop();
  const card = pickupCard(reservation, wrong);
  assert.match(card.text, /Assigned Locker Locker 1/); assert(!card.text.includes(wrong.code));
  assert.match(card.text, /Refresh locker access, then recover access/);
  assert.equal(confirmation(card).props.disabled, true);
  confirmation(card).props.onPress(); assert.equal(card.calls.length, 0);
  assert.deepEqual(card.hookArgs, ['pickup', 'borrower_pickup', 0, 'locker_1']);
});

test('one server-confirmed matching code is displayed and existing confirmation still runs', () => {
  const sub = subscribe(); sub.emit([code()]); assert.equal(sub.selected().lockerId, 'locker_1');
  const card = pickupCard(reservation, sub.selected());
  assert.match(card.text, /Pickup Passcode 100001/); assert.equal(confirmation(card).props.disabled, false);
  confirmation(card).props.onPress(); assert.deepEqual(card.calls, ['pickup']); sub.stop();
});

test('missing access is hidden, confirmation disabled and refresh reconnects', () => {
  const sub = subscribe(); sub.emit([]); assert.equal(sub.selected(), null);
  const card = pickupCard(reservation, sub.selected()); assert.equal(confirmation(card).props.disabled, true);
  const refresh = card.buttons.find(button => button.props.accessibilityRole === 'button');
  refresh.props.onPress(); assert.deepEqual(card.stateUpdates, [1]); sub.stop();
});

test('cached or pending access stays hidden until unchanged server metadata confirms it', () => {
  const sub = subscribe();
  for (const metadata of [{ fromCache: true, hasPendingWrites: false }, { fromCache: false, hasPendingWrites: true }]) {
    sub.emit([code()], metadata); assert.equal(sub.selected(), null);
  }
  sub.emit([code()]); assert.equal(sub.selected().code, '100001');
  sub.emit([code()], { fromCache: true, hasPendingWrites: false }); assert.equal(sub.selected(), null); sub.stop();
});

test('conflicting active codes never select a newest winner, even if one matches or is expired', () => {
  const sub = subscribe();
  for (const extra of [code('100002', 'locker_2'), code('100002'),
    code('100002', 'locker_1', { expiresAt: { toMillis: () => now - 1 } })]) {
    sub.emit([code(), extra]); assert.equal(sub.selected(), null);
  }
  sub.emit([code(), code('100002', 'locker_2', { status: 'cancelled' })]);
  assert.equal(sub.selected().code, '100001'); sub.stop();
});

test('expired, future, used, malformed, and superseded pickup records cannot offer access', () => {
  const sub = subscribe();
  const changes = [{ expiresAt: { toMillis: () => now - 1 } }, { validFrom: { toMillis: () => now + 60000 } },
    { usedAt: { toMillis: () => now } }, { status: 'used' }, { status: 'cancelled' }, { status: 'expired' },
    { code: '999999' }, { validFrom: 'invalid timestamp' }, { expiresAt: null }];
  for (const change of changes) { sub.emit([code('100001', 'locker_1', change)]); assert.equal(sub.selected(), null); }
  sub.emit([code('100002')]); assert.equal(sub.selected().code, '100002'); sub.stop();
});

test('a changed or missing reservation locker immediately hides previously selected access', () => {
  const good = code();
  for (const lockerId of [null, undefined, 'locker_2']) {
    const card = pickupCard({ ...reservation, lockerId }, good);
    assert(!card.text.includes(good.code)); assert.equal(confirmation(card).props.disabled, true);
  }
  const sub = subscribe(null); sub.emit([good]); assert.equal(sub.selected(), null); sub.stop();
  assert.match(pickupCardText(reservation, good), /Pickup Passcode 100001/);
});

test('a stale reservation snapshot never reveals a newer code for a different locker', () => {
  const newer = code('100002', 'locker_2');
  assert(!pickupCardText(reservation, newer).includes(newer.code));
  assert.match(pickupCardText({ ...reservation, lockerId: 'locker_2' }, newer), /Pickup Passcode 100002/);
});

test('reservation/purpose/user filters and render checks reject access from another context', () => {
  const sub = subscribe();
  for (const change of [{ reservationId: 'other' }, { purpose: 'borrower_return' }, { userUid: 'other' }]) {
    const wrong = code('100001', 'locker_1', change); sub.emit([wrong]); assert.equal(sub.selected(), null);
    assert(!pickupCardText(reservation, wrong).includes(wrong.code));
  }
  sub.stop();
});
