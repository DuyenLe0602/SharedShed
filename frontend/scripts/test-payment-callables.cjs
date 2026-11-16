const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawnSync } = require('node:child_process');
const { prepareEmulators, config, root } = require('./lib/local-firebase.cjs');
async function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer(); server.once('error', reject);
    server.listen(0, '127.0.0.1', () => { const port = server.address().port; server.close(() => resolve(port)); });
  });
}
async function main() {
  // Offline by construction: never copy or contact configured Stripe credentials.
  const staged = prepareEmulators({ stripeSandbox: false });
  const json = JSON.parse(fs.readFileSync(staged.configFile));
  for (const name of ['auth', 'functions', 'firestore', 'storage', 'hub', 'logging', 'eventarc']) {
    json.emulators[name] = { host: '127.0.0.1', port: await freePort() };
  }
  fs.writeFileSync(staged.configFile, JSON.stringify(json, null, 2));
  const origin = `http://127.0.0.1:${json.emulators.functions.port}`;
  console.log(`Offline DEP2 callable validation: ${staged.temporary}`);
  const quote = value => `'${value.replaceAll("'", "'\\''")}'`;
  const tests = quote(path.join(root, 'frontend/tests/payment-callables.test.cjs'));
  // Firebase worker socket names must fit macOS's 103-byte Unix socket limit.
  // Keep runtime sockets and hub discovery isolated from potentially long build paths.
  const runtime = fs.mkdtempSync(path.join(process.platform === 'win32' ? os.tmpdir() : '/tmp', 'ss-dep2-'));
  const result = spawnSync('firebase', ['emulators:exec', '--only', 'auth,functions,firestore,storage', '--project', config.projectId,
    '--config', staged.configFile, `node --test ${tests}`], { cwd: staged.temporary, stdio: 'inherit',
    // Firebase also discovers a hub by project ID in TMPDIR, independently of ports.
    env: { ...process.env, TMPDIR: runtime, SHAREDSHED_TEST_FUNCTIONS_ORIGIN: origin } });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
