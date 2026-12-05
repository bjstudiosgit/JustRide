// Local adapter for running the emitted Vercel routes and function in a separate process.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve('.vercel/output');
const { routes } = JSON.parse(await readFile(root + '/config.json'));
const fn = root + '/functions/__directride_api.func';
const { handler } = JSON.parse(await readFile(fn + '/.vc-config.json'));
const api = (await import(pathToFileURL(fn + '/' + handler))).default;
const staticDir = resolve(root, 'static');
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
};
async function serve(req, res) {
  const url = new URL(req.url, 'http://localhost');
  let errorPhase = false;
  for (const route of routes) {
    if (route.handle) errorPhase = route.handle === 'error';
    if (errorPhase) continue;
    if (route.handle === 'filesystem') {
      const path = resolve(staticDir, '.' + url.pathname);
      if (path.startsWith(staticDir + sep)) {
        const bytes = await readFile(path).catch(() => null);
        if (bytes) {
          res.setHeader('Content-Type', types[extname(path)] || 'application/octet-stream');
          res.end(bytes);
          return;
        }
      }
      continue;
    }
    const match = new RegExp(route.src);
    if (!match.test(url.pathname)) continue;
    for (const [key, value] of Object.entries(route.headers || {})) res.setHeader(key, value);
    if (route.continue) continue;
    if (route.status && !route.dest) {
      res.writeHead(route.status).end();
      return;
    }
    const dest = new URL(url.pathname.replace(match, route.dest), url);
    if (dest.pathname === '/__directride_api') {
      for (const [key, value] of url.searchParams)
        if (!dest.searchParams.has(key)) dest.searchParams.append(key, value);
      req.url = dest.pathname + dest.search;
      return api(req, res);
    }
    if (dest.pathname === '/index.html') {
      res.setHeader('Content-Type', 'text/html');
      res.end(await readFile(staticDir + '/index.html'));
      return;
    }
  }
  res.writeHead(404).end();
}
const server = createServer((req, res) =>
  serve(req, res).catch((err) => {
    console.error(err);
    res.writeHead(500).end();
  }),
);
server.listen(0, '127.0.0.1', () => process.send(server.address().port));
