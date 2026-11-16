/* Configure only this worktree's ignored local Expo environment. */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { config, root, environmentHelpers } = require('./lib/local-firebase.cjs');
function main() {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 2 || args[0] !== '--host')) throw new Error('Use setup:emulator [-- --host YOUR_MAC_LAN_IP].');
  const candidates = [...new Set(Object.values(os.networkInterfaces()).flat().filter(item => item && !item.internal && item.family === 'IPv4').map(item => item.address).filter(address => {
    try { environmentHelpers().resolveFirebaseEnvironment('emulator', address, 'ios'); return true; } catch { return false; }
  }))];
  const host = args[1] || (candidates.length === 1 ? candidates[0] : undefined);
  if (!host || !candidates.includes(host)) throw new Error('Choose an IPv4 address assigned to this Mac: setup:emulator -- --host YOUR_MAC_LAN_IP.');
  environmentHelpers().resolveFirebaseEnvironment('emulator', host, 'ios');
  const file = path.join(root, 'frontend/.env.local');
  const original = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  // Preserve every unrelated local setting; do not log their contents.
  const kept = original.split(/\r?\n/).filter(line => !/^\s*(?:export\s+)?EXPO_PUBLIC_FIREBASE_(MODE|EMULATOR_HOST)\s*=/.test(line));
  const text = kept.join('\n').trimEnd() + `\nEXPO_PUBLIC_FIREBASE_MODE=emulator\nEXPO_PUBLIC_FIREBASE_EMULATOR_HOST=${host}\n`;
  fs.writeFileSync(file, text, { mode: 0o600 });
  console.log(`Local Expo environment configured for ${config.projectId}; production fallback is disabled.`);
  console.log(`Terminal 1: npm run emulators -- --lan --host ${host}`);
  console.log(`Terminal 2: npm run start:emulator -- --lan --port 18081 --emulator-host ${host}`);
  console.log(`iPhone Safari readiness check: http://${host}:${config.ports.hub}/emulators`);
  console.log('Keep both terminals running. Fully close the old Expo Go app and scan the new QR code.');
}
try { main(); } catch (error) { console.error(error.message); process.exitCode = 1; }
