const { spawnSync } = require('node:child_process');
const role = process.argv[2];
if (!['driver', 'customer'].includes(role)) throw Error('Choose driver or customer');
const args =
  process.argv[3] === 'export'
    ? ['export', '--max-workers', '2', '--platform', 'all', '--output-dir', 'bundle-' + role]
    : ['start', '--port', role === 'driver' ? '8082' : '8081'];
const p = spawnSync(process.execPath, [require.resolve('expo/bin/cli'), ...args], {
  stdio: 'inherit',
  env: { ...process.env, EXPO_PUBLIC_APP_ROLE: role },
});
process.exit(p.status ?? 1);
