const { spawn } = require('node:child_process');
const { environmentHelpers } = require('./lib/local-firebase.cjs');
async function main() {
  const args = process.argv.slice(2), index = args.indexOf('--emulator-host');
  const host = index >= 0 ? args[index + 1] : '127.0.0.1';
  if (index >= 0) args.splice(index, 2);
  const helpers = environmentHelpers();
  const environment = helpers.resolveFirebaseEnvironment('emulator', host, args.includes('--web') ? 'web' : 'ios');
  await helpers.checkFirebaseEmulators(environment);
  console.log(`LOCAL EMULATORS: ${environment.projectId} at ${host}. No production fallback.`);
  const child = spawn('expo', ['start', '--clear', ...args], { stdio: 'inherit', env: { ...process.env,
    EXPO_PUBLIC_FIREBASE_MODE: 'emulator', EXPO_PUBLIC_FIREBASE_EMULATOR_HOST: host } });
  child.on('error', error => { console.error(error.message); process.exitCode = 1; });
  child.on('exit', code => { process.exitCode = code ?? 0; });
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => child.kill(signal));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
