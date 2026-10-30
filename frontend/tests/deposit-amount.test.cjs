/* global __dirname */
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
function load(file, resolve) {
  const code = ts.transpileModule(fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2021 },
  }).outputText;
  const exports = {};
  new Function('exports', 'require', code)(exports, resolve);
  return exports;
}
const validate = load('services/listing-service.ts', name => {
  assert(['@/lib/firebase', 'firebase/firestore', 'firebase/storage'].includes(name)); return {};
}).validateListingDraft;
const draft = { title: 'Shared drill', description: 'Drill with a battery and charger.', category: 'power_tools', condition: 'Good',
  ratePerDay: '10', deposit: '', lockerOnly: false, lockerFit: 'standard' };
for (const [input, expected] of [['', null], ['   ', null], ['0', 0], ['0.00', 0], ['.01', 0.01], ['0.29', 0.29],
  ['1.15', 1.15], [' 12.34 ', 12.34], ['1.', 1], ['00012.30', 12.3], ['100000.00', 100000]]) {
  test(`DEP1 accepts USD deposit ${JSON.stringify(input)}`, () => {
    assert.equal(validate({ ...draft, deposit: input }, [{ uri: 'photo.jpg' }]).deposit, expected);
  });
}
for (const input of ['-1', '-0.01', '1.001', '0.000001', '100000.01', '1e2', '0x10', 'NaN', 'Infinity', '12..34', '$12.00', '1,000.00']) {
  test(`DEP1 rejects invalid deposit ${JSON.stringify(input)}`, () => {
    assert.throws(() => validate({ ...draft, deposit: input }, [{ uri: 'photo.jpg' }]), /deposit.*two decimal places/);
  });
}
const pricing = load('utils/reservation-pricing.ts', require);
const native = tag => function Native({ children }) { return React.createElement(tag, null, children); };
const rn = { Text: native('span'), View: native('div'), ScrollView: native('main'), Pressable: native('button'),
  ActivityIndicator: native('i'), StyleSheet: { create: x => x } };
for (const [deposit, expected] of [[null, 'No deposit'], [0, '$0.00'], [12.3, '$12.30'], [100000, '$100000.00'], [undefined, 'Not recorded']]) {
  test(`DEP1 listing details display ${expected}`, () => {
    const resolve = name => {
      if (name === 'react' || name === 'react/jsx-runtime') return require(name);
      if (name === 'react-native') return rn;
      if (name === 'expo-router') return { useLocalSearchParams: () => ({ id: 'listing' }) };
      if (name === 'expo-image') return { Image: native('img') };
      if (name === '@expo/vector-icons/Ionicons') return { __esModule: true, default: () => null };
      if (name === '@/constants/colors') return { COLORS: {} };
      if (name === '@/constants/listings') return { listingCategoryLabel: x => x };
      if (name === '@/context/ProfileContext') return { useProfileContext: () => ({ user: { uid: 'owner' } }) };
      if (name === '@/hooks/useListing') return { useListing: () => ({ listing: { listingId: 'listing', ownerUid: 'owner', title: 'Shared drill',
        description: 'Drill and charger', category: 'tools', condition: 'Good', ratePerDay: 10, deposit, imageUrls: [], status: 'available' }, loading: false }) };
      if (name === '@/utils/reservation-pricing') return pricing;
      if (name === '@/utils/format-listing-posted') return { formatListingPosted: () => 'Today' };
      if (name.startsWith('@/components/')) return { __esModule: true, default: () => null };
      if (name.startsWith('@/services/')) return {};
      throw new Error(name);
    };
    const Screen = load('app/item/[id].tsx', resolve).default;
    const html = renderToStaticMarkup(React.createElement(Screen));
    assert(html.includes('Deposit')); assert(html.includes(expected)); assert(!html.includes('NaN'));
  });
}
test('DEP1 form preserves invalid pasted amounts for validation and prepopulates the saved deposit', () => {
  let state;
  const Input = () => null;
  const resolve = name => {
    if (name === 'react') return { useState: value => {
      const initial = value;
      return [initial, update => { state = typeof update === 'function' ? update(initial) : update; }];
    } };
    if (name === 'react/jsx-runtime') return require(name);
    if (name === 'react-native') return rn;
    if (name === '@/components/CustomInput') return { __esModule: true, default: Input };
    if (name === '@/constants/colors') return { COLORS: {} };
    if (name === '@/constants/listings') return { LISTING_CATEGORIES: [], LISTING_CONDITIONS: [] };
    return { __esModule: true, default: () => null };
  };
  const Form = load('components/listings/ListingForm.tsx', resolve).default;
  const tree = Form({ publishing: false, onPublish() {}, initialListing: { ...draft, ratePerDay: 10, deposit: 12.34, imageUrls: [] } });
  const find = node => {
    if (node?.type === Input && node.props.accessibilityLabel?.startsWith('Deposit amount')) return node;
    for (const child of React.Children.toArray(node?.props?.children)) { const match = find(child); if (match) return match; }
  };
  const input = find(tree); assert(input); assert.equal(input.props.value, '12.34');
  input.props.onChangeText('-5'); assert.equal(state.deposit, '-5', 'A negative deposit must not silently become positive.');
  input.props.onChangeText('1e2'); assert.equal(state.deposit, '1e2');
});
