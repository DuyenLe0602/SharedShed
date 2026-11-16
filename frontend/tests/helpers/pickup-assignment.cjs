const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const frontend = path.resolve(__dirname, '../..');

function load(relative, dependencies) {
  const filename = path.join(frontend, relative);
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    fileName: filename, compilerOptions: { module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2021, jsx: ts.JsxEmit.ReactJSX },
  });
  const exports = {};
  vm.runInNewContext(outputText, { exports, Date, console, setTimeout: () => 1, clearTimeout() {},
    require(name) { assert(name in dependencies, `Unexpected dependency ${name}`); return dependencies[name]; },
  }, { filename });
  return exports;
}

// Execute the actual app query/selector, applying its Firestore constraints.
function pickupSubscription(id, uid = 'borrower', expectedLockerId) {
  let constraints, onData, selected = null;
  const service = load('services/passcode-service.ts', {
    'expo-crypto': {}, '@/lib/firebase': { auth: { currentUser: { uid } }, db: {} },
    'firebase/firestore': {
      collection: (_db, name) => name, where: (...args) => args,
      query: (_collection, ...filters) => { constraints = filters; return filters; },
      onSnapshot: (_query, options, callback) => {
        if (typeof options === 'function') onData = options;
        else { assert.equal(options.includeMetadataChanges, true); onData = callback; }
        return () => {};
      },
    },
  });
  const stop = service.subscribeToActivePasscodeForPurpose(id, 'borrower_pickup', value => { selected = value; }, assert.fail, expectedLockerId);
  return { filters: () => constraints, selected: () => selected, stop,
    emit(codes, metadata = { fromCache: false, hasPendingWrites: false }) { onData({ metadata,
      docs: codes.filter(code => constraints.every(([field, op, value]) => {
      assert.equal(op, '=='); return code[field] === value;
    })).map(code => ({ id: code.passcodeId, data: () => code })) }); },
  };
}

// Render the real pickup card with host components and external hooks stubbed.
// No React Native runtime, Firebase connection, or handoff callback is executed.
function pickupCard(reservation, passcode, options = {}) {
  const element = (type, props) => ({ type, props: props ?? {} });
  const noop = () => null;
  const calls = [], stateUpdates = [];
  let hookArgs;
  const card = load('components/reservations/BorrowingReservationCard.tsx', {
    'react/jsx-runtime': { jsx: element, jsxs: element, Fragment: 'Fragment' },
    react: { useState: initial => [initial, value => stateUpdates.push(typeof value === 'function' ? value(initial) : value)] },
    'react-native': { ActivityIndicator: 'ActivityIndicator', Alert: {}, Pressable: 'Pressable',
      StyleSheet: { create: value => value }, Text: 'Text', View: 'View' },
    'expo-image': { Image: 'Image' }, '@/constants/colors': { COLORS: {} },
    './LockerRecoveryActions': { default: noop }, '@/components/reviews/ReservationReview': { default: noop },
    '@/components/reservations/ListingHistoryNotice': { default: noop },
    '@/hooks/useActivePasscode': { useActivePasscode: (...args) => {
      hookArgs = args; return { passcode, loading: false, error: null, ...options };
    } },
    '@/hooks/useReservationListing': { useReservationListing: () => ({ listing: null, loading: false, notice: null }) },
    '@/services/reservation-service': { confirmBorrowerPickup: async id => calls.push(id) },
    '@/utils/reservation-pricing': { agreedRate: () => '', agreedDeposit: () => '' },
  }).default;
  const text = [], buttons = [];
  function visit(node) {
    if (typeof node === 'string' || typeof node === 'number') text.push(String(node));
    else if (Array.isArray(node)) node.forEach(visit);
    else if (node?.props) {
      if (node.type === 'Pressable') buttons.push(node);
      visit(node.props.children);
    }
  }
  visit(card(reservation ? { reservation } : {}));
  return { text: text.join(' '), buttons, hookArgs, calls, stateUpdates };
}

const pickupCardText = (reservation, passcode) => pickupCard(reservation, passcode).text;
module.exports = { pickupSubscription, pickupCardText, pickupCard, load };
