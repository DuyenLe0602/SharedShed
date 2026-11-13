/* global __dirname */
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

// Render the real card, review action, and React Native Web controls without Firebase.
const stubs = {
  'react-native': require('react-native-web'),
  'expo-image': { Image: ({ source }) => React.createElement('img', { src: source.uri, alt: '' }) },
  '@expo/vector-icons/Ionicons': { __esModule: true, default: () => null },
  '@/hooks/useReviews': { useReviews: () => ({ averageRating: null, reviewCount: 0, loading: false, error: null }) },
  'expo-router': { router: { push() {} } },
};
const cache = new Map();
function load(name) {
  if (Object.hasOwn(stubs, name)) return stubs[name];
  if (!name.startsWith('@/')) return require(name);
  if (cache.has(name)) return cache.get(name);
  const base = path.resolve(__dirname, '..', name.slice(2));
  const file = ['.tsx', '.ts'].map(ext => base + ext).find(file => fs.existsSync(file));
  assert(file, `Missing test module ${name}`);
  const exportsObject = {};
  cache.set(name, exportsObject);
  const { outputText } = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  });
  new Function('exports', 'require', outputText)(exportsObject, load);
  return exportsObject;
}

test('listing and reviews remain separate accessible controls with no nested HTML buttons', () => {
  const ListingCard = load('@/components/listings/ListingCard').default;
  const html = renderToStaticMarkup(React.createElement(ListingCard, {
    onPress() {},
    listing: { listingId: 'synthetic-listing', title: 'Synthetic drill', ownerUid: 'synthetic-owner',
      ownerDisplayName: 'Test Owner', ownerUsername: 'test_owner', ownerProfilePhoto: null,
      imageUrls: ['https://example.test/synthetic.png'], ratePerDay: 5, condition: 'Good',
      category: 'power_tools', createdAt: new Date('2020-01-01T00:00:00Z'), lockerOnly: true },
  }));
  let depth = 0, buttons = 0;
  for (const match of html.matchAll(/<\/?button\b[^>]*>/g)) {
    if (match[0].startsWith('</')) depth--;
    else { assert.equal(depth, 0, 'A listing action must not contain the reviews button'); depth++; buttons++; }
  }
  assert.equal(depth, 0);
  assert.equal(buttons, 2);
  assert.match(html, /aria-label="View Synthetic drill"/);
  assert.match(html, /aria-label="Member: No reviews yet. View profile and reviews."/);
});
