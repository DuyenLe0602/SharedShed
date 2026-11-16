/* Local-only Terms rules and Firebase native Auth persistence tests. */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const root = path.resolve(__dirname, '../..');
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'sharedshed-terms-tests-'));
const projectId = `demo-terms-${randomUUID().slice(0, 8)}`;
const quote = value => `'${value.replaceAll("'", "'\\''")}'`;
async function main() {
  const sockets = [];
  try {
    const services = {};
    for (const name of ['auth', 'firestore', 'storage', 'hub', 'logging', 'websocket']) {
      const socket = net.createServer(); sockets.push(socket);
      await new Promise((resolve, reject) => { socket.once('error', reject); socket.listen(0, '127.0.0.1', resolve); });
      services[name] = { host: '127.0.0.1', port: socket.address().port };
    }
    services.firestore.websocketPort = services.websocket.port;
    delete services.websocket;
    for (const name of ['firestore.rules', 'storage.rules']) fs.copyFileSync(path.join(root, name), path.join(temporary, name));
    const config = path.join(temporary, 'firebase.json');
    fs.writeFileSync(config, JSON.stringify({ firestore: { rules: 'firestore.rules' }, storage: { rules: 'storage.rules' },
      emulators: { ...services, ui: { enabled: false }, singleProjectMode: true } }, null, 2));
    const env = { ...process.env, SHAREDSHED_TEST_PROJECT: projectId, FIREBASE_CLI_DISABLE_USAGE: 'true', DEBUG: '' };
    for (const key of Object.keys(env)) {
      if (/EMULATOR|GOOGLE_APPLICATION_CREDENTIALS|FIREBASE_TOKEN|FIREBASE_CONFIG|GCLOUD_PROJECT|GOOGLE_CLOUD_PROJECT/.test(key)) delete env[key];
    }
    await Promise.all(sockets.map(socket => new Promise(resolve => socket.close(resolve))));
    console.log(`Disposable local rules tests: ${projectId}; artifacts: ${temporary}`);
    const test = `${quote(process.execPath)} --test --test-concurrency=1 ${['terms-rules.test.cjs','native-auth-terms.test.cjs'].map(file => quote(path.join(root, 'frontend/tests', file))).join(' ')}`;
    const child = spawn('firebase', ['emulators:exec', '--only', 'auth,firestore,storage', '--project', projectId, '--config', config, test], { cwd: temporary, env, stdio: 'inherit' });
    for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => child.kill(signal));
    const code = await new Promise((resolve, reject) => { child.once('error', reject); child.once('close', resolve); });
    process.exitCode = code ?? 1;
  } finally { for (const socket of sockets) if (socket.listening) await new Promise(resolve => socket.close(resolve)); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
