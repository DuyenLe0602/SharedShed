/* global __dirname */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createRequire } = require('node:module');
const { parseEnv } = require('node:util');
const config = require('../../lib/firebase-emulator-config.json');
const root = path.resolve(__dirname, '../../..');
const adminRequire = createRequire(path.join(root, 'functions/package.json'));
function environmentHelpers() {
  const ts = require('typescript');
  const source = fs.readFileSync(path.join(root, 'frontend/lib/firebase-environment.ts'), 'utf8');
  const exports = {};
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true, target: ts.ScriptTarget.ES2021 } }).outputText;
  new Function('exports', 'require', compiled)(exports, name => {
    if (name !== './firebase-emulator-config.json') throw new Error(`Unexpected helper dependency: ${name}`);
    return config;
  });
  return exports;
}
function prepareEmulators({ lan = false, ui = false, stripeSandbox = false } = {}) {
  const localSecrets = path.join(root, 'functions/.secret.local');
  if (stripeSandbox) {
    let secrets;
    try { secrets = parseEnv(fs.readFileSync(localSecrets, 'utf8')); }
    catch { throw new Error('Stripe Sandbox needs a readable functions/.secret.local. See docs/deposits-dep2.md; no cloud secret lookup is allowed.'); }
    for (const [name, prefix] of [['STRIPE_SECRET_KEY', 'sk_test_'], ['STRIPE_WEBHOOK_SECRET', 'whsec_']]) {
      if (!secrets[name]?.startsWith(prefix) || secrets[name].length <= prefix.length) {
        throw new Error(`Configure ${name} in functions/.secret.local before starting Stripe Sandbox emulators; expected ${prefix} prefix. Secret values are never logged.`);
      }
    }
  }
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'sharedshed-local-firebase-'));
  const staged = path.join(temporary, 'functions'); fs.mkdirSync(staged);
  const result = spawnSync(process.execPath, [path.join(root, 'functions/node_modules/typescript/bin/tsc'), '--project', path.join(root, 'functions/tsconfig.json'), '--outDir', path.join(staged, 'lib')], { cwd: root, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error('Functions compilation failed; emulators were not started.');
  fs.copyFileSync(path.join(root, 'functions/package.json'), path.join(staged, 'package.json'));
  // Never ask Secret Manager for a demo project or silently use production secrets.
  if (stripeSandbox) {
    fs.copyFileSync(localSecrets, path.join(staged, '.secret.local'));
  } else {
    fs.writeFileSync(path.join(staged, '.secret.local'), 'STRIPE_SECRET_KEY=emulator-stripe-disabled\nSTRIPE_WEBHOOK_SECRET=emulator-webhook-disabled\n');
  }
  fs.chmodSync(path.join(staged, '.secret.local'), 0o600);
  const localEnvironment = path.join(root, 'functions/.env.local');
  if (stripeSandbox && fs.existsSync(localEnvironment)) {
    fs.copyFileSync(localEnvironment, path.join(staged, '.env.local'));
    fs.chmodSync(path.join(staged, '.env.local'), 0o600);
  }

  fs.symlinkSync(path.join(root, 'functions/node_modules'), path.join(staged, 'node_modules'), 'dir');
  for (const name of ['firestore.rules', 'storage.rules']) fs.copyFileSync(path.join(root, name), path.join(temporary, name));
  const host = lan ? '0.0.0.0' : '127.0.0.1';
  const services = Object.fromEntries(['auth', 'firestore', 'storage', 'functions', 'hub'].map(name => [name, { host, port: config.ports[name] }]));
  services.firestore.websocketPort = config.ports.firestoreWebsocket ?? 9150;
  const json = { functions: { source: 'functions' }, firestore: { rules: 'firestore.rules' }, storage: { rules: 'storage.rules' },
    emulators: { ...services, ui: { enabled: ui, host: '127.0.0.1', port: config.ports.ui }, eventarc: { host: '127.0.0.1', port: config.ports.eventarc ?? 9300 },
      tasks: { host: '127.0.0.1', port: config.ports.tasks ?? 9499 },
      logging: { host: '127.0.0.1', port: config.ports.logging ?? 4500 }, singleProjectMode: true } };
  const configFile = path.join(temporary, 'firebase.json'); fs.writeFileSync(configFile, JSON.stringify(json, null, 2));
  return { temporary, configFile };
}
function localAdminEnvironment() {
  if (!config.projectId.startsWith('demo-')) throw new Error('Only a demo project is permitted.');
  const required = { FIRESTORE_EMULATOR_HOST: `127.0.0.1:${config.ports.firestore}`, FIREBASE_AUTH_EMULATOR_HOST: `127.0.0.1:${config.ports.auth}`,
    FIREBASE_STORAGE_EMULATOR_HOST: `127.0.0.1:${config.ports.storage}` };
  for (const [name, value] of Object.entries(required)) {
    if (process.env[name] && process.env[name] !== value) throw new Error(`Refusing unexpected ${name}; fixtures only target localhost.`);
    process.env[name] = value;
  }
  process.env.STORAGE_EMULATOR_HOST = `http://${required.FIREBASE_STORAGE_EMULATOR_HOST}`;
  return config;
}
module.exports = { config, root, adminRequire, prepareEmulators, environmentHelpers, localAdminEnvironment };

// Refuse to reuse occupied ports; this must never seed another worktree's session.
async function assertEmulatorPortsAvailable(lan) {
  const net = require('node:net'), sockets = [];
  try {
    for (const [service, port] of Object.entries(config.ports)) {
      const socket = net.createServer(); sockets.push(socket);
      await new Promise((resolve, reject) => {
        socket.once('error', () => reject(new Error(`${service} port ${port} is occupied. Leave the existing session alone and choose dedicated ports in this worktree's firebase-emulator-config.json.`)));
        socket.listen(port, lan ? '0.0.0.0' : '127.0.0.1', resolve);
      });
    }
  } finally { await Promise.all(sockets.filter(socket => socket.listening).map(socket => new Promise(resolve => socket.close(resolve)))); }
}
module.exports.assertEmulatorPortsAvailable = assertEmulatorPortsAvailable;
