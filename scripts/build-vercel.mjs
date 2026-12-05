import { build } from 'esbuild';
import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const output = '.vercel/output';
const fn = join(output, 'functions/__justride_api.func');
const staticDir = join(output, 'static');
await rm(output, { recursive: true, force: true });
await mkdir(fn, { recursive: true });
await cp('dist', staticDir, { recursive: true });
await cp('public', staticDir, { recursive: true });
await build({
  entryPoints: ['services/vercel.ts'],
  outfile: join(fn, 'services/handler.mjs'),
  format: 'esm',
  platform: 'node',
  target: 'node24',
  bundle: true,
  define: { 'process.env.JUSTRIDE_HOSTED': '"1"' },
  external: ['@electric-sql/pglite', 'pg-native', 'cloudflare:sockets'],
  banner: {
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
  },
});
for (const path of [
  'database/migrations',
  'database/network.json.gz',
  'database/places.json',
  'public/data/boroughs.json',
]) {
  await cp(path, join(fn, path), { recursive: true });
}
const json = (p, v) => writeFile(p, JSON.stringify(v, null, 2) + '\n');
await json(join(fn, '.vc-config.json'), {
  runtime: 'nodejs24.x',
  handler: 'services/handler.mjs',
  launcherType: 'Nodejs',
  shouldAddHelpers: false,
  maxDuration: 60,
});
const config = {
  version: 3,
  routes: [
    {
      src: '/(.*)',
      headers: {
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy':
          "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
      },
      continue: true,
    },
    { src: '^/api/(.+)$', dest: '/__justride_api?__jr_path=$1' },
    { src: '^/api/?$', status: 404 },
    { src: '^/(?:[a-zA-Z0-9-]+/?)?$', dest: '/index.html' },
    { handle: 'filesystem' },
    { src: '/.*', status: 404 },
  ],
};
if ((process.env.JUSTRIDE_DISPATCH_CRON ?? process.env.DIRECTRIDE_DISPATCH_CRON) === '1') {
  if (!process.env.CRON_SECRET) throw Error('Set CRON_SECRET before enabling scheduled dispatch.');
  config.crons = [{ path: '/api/dispatch-tick', schedule: '* * * * *' }];
}
await json(join(output, 'config.json'), config);
console.log('Packaged the JUST RIDE website, regional maps and PostgreSQL API in .vercel/output.');
