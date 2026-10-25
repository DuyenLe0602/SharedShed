/* global __dirname */
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const source = fs.readFileSync(path.resolve(__dirname, '../services/listing-service.ts'), 'utf8');
const exportsObject = {};
new Function('exports', 'require', ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText)(exportsObject, name => {
  assert(['@/lib/firebase', 'firebase/firestore', 'firebase/storage'].includes(name));
  return {};
});
const draft = { title: 'Test drill', description: 'A drill with case and charger.', category: 'power_tools', condition: 'Good', ratePerDay: '10', deposit: '', lockerOnly: false };
const validate = extra => exportsObject.validateListingDraft({ ...draft, ...extra }, [{ uri: 'test.jpg' }]);
test('listing fit accepts each supported category and rejects invalid values', () => {
  for (const lockerFit of ['standard', 'large', 'oversized']) assert.equal(validate({ lockerFit }).lockerFit, lockerFit);
  assert.throws(() => validate({ lockerFit: 'tiny' }), /valid locker size/);
});
test('oversized locker-only listings are rejected while legacy drafts remain editable', () => {
  assert.throws(() => validate({ lockerFit: 'oversized', lockerOnly: true }), /in-person/);
  assert.equal(validate({}).lockerFit, undefined);
});
