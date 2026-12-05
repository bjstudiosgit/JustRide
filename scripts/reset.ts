import { rename, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
if (process.env.DATABASE_URL) throw Error('This reset only supports a local embedded demo.');
const dir = resolve(process.env.DATA_DIR || 'var/demo');
if (!process.argv.includes('--confirm'))
  throw Error(
    'Stop the API, then run npm run reset -- --confirm. Your previous database is kept as a backup.',
  );
const exists = await stat(dir).catch(() => null);
if (exists) {
  const target = dir + '.backup-' + Date.now();
  await rename(dir, target);
  console.log('Previous demo preserved at ' + target);
}
console.log('Start DirectRide to create a fresh demonstration database.');
