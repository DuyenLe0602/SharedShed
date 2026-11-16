const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { prepareEmulators, config, root } = require('./lib/local-firebase.cjs');
const staged = prepareEmulators();
const quote = value => `'${value.replaceAll("'", "'\\''")}'`;
console.log(`Isolated demo-project callable build: ${staged.temporary}`);
const tests = ['listing-publishing.test.cjs', 'locker-callables.test.cjs'].map(file => quote(path.join(root, 'frontend/tests', file))).join(' ');
const result = spawnSync('firebase', ['emulators:exec', '--only', 'auth,functions,firestore,storage', '--project', config.projectId, '--config', staged.configFile,
  `node --test --test-concurrency=1 ${tests}`], { cwd: staged.temporary, stdio: 'inherit',
  env: { ...process.env, SHAREDSHED_TEST_PROJECT: config.projectId, FUNCTIONS_EMULATOR_HOST: `127.0.0.1:${config.ports.functions}` } });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
