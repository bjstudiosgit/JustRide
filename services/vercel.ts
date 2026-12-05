import type { IncomingMessage, ServerResponse } from 'node:http';

let startup: Promise<typeof import('./http.ts')> | undefined;
function unavailable(res: ServerResponse, message: string) {
  res.writeHead(503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify({ error: message }));
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (!process.env.DATABASE_URL || (process.env.DEMO_ACCESS_KEY || '').length < 20) {
    return unavailable(
      res,
      'Set DATABASE_URL and a DEMO_ACCESS_KEY of at least 20 characters in the hosting settings.',
    );
  }
  if (process.env.APP_MODE && process.env.APP_MODE !== 'demo') {
    return unavailable(res, 'This deployment supports APP_MODE=demo only.');
  }
  const url = new URL(req.url || '/', 'http://localhost');
  if (url.pathname === '/__directride_api') {
    const route = url.searchParams.get('__dr_path') || '';
    if (!/^[a-zA-Z0-9-]+(?:\/[a-zA-Z0-9-]+)*$/.test(route)) {
      res.writeHead(404).end();
      return;
    }
    url.pathname = '/api/' + route;
  }
  if (!url.pathname.startsWith('/api/')) {
    res.writeHead(404).end();
    return;
  }
  url.searchParams.delete('__dr_path');
  req.url = url.pathname + url.search;
  try {
    startup ??= (async () => {
      const runtime = await import('./runtime.ts');
      await runtime.initialiseApp();
      return import('./http.ts');
    })().catch((err) => {
      startup = undefined;
      throw err;
    });
    const app = await startup;
    await app.handle(req, res);
  } catch (err) {
    console.error(
      'DirectRide startup failed',
      (err as NodeJS.ErrnoException).code || 'initialisation',
    );
    unavailable(
      res,
      'DirectRide could not start. Check the database connection and migration permissions.',
    );
  }
}
