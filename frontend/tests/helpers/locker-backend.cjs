/* global __dirname */
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const ts = require('typescript');
const adminRequire = createRequire(path.resolve(__dirname, '../../../functions/package.json'));

// Execute actual source exports against a local emulator, never deployed functions.
function loadLockerBackend(db, adminApp) {
  const cache = new Map();
  const load = file => {
    if (cache.has(file)) return cache.get(file);
    const exports = {};
    cache.set(file, exports);
    const source = fs.readFileSync(path.resolve(__dirname, '../../../functions/src', file), 'utf8');
    const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021 } }).outputText;
    new Function('exports', 'require', compiled)(exports, name => {
      if (name.startsWith('./')) return load(`${name.slice(2)}.ts`);
      if (name === 'firebase-admin/app') return { initializeApp: () => adminApp };
      if (name === 'firebase-admin/firestore') return { ...adminRequire(name), getFirestore: () => db };
      if (name === 'firebase-admin/storage') return { getStorage: () => ({ bucket: () => ({ name: 'demo-sharedshed-deferred.firebasestorage.app' }) }) };
      return adminRequire(name);
    });
    return exports;
  };
  return { functions: load('index.ts'), lifecycle: load('locker-lifecycle.ts') };
}
module.exports = { loadLockerBackend, adminRequire };
