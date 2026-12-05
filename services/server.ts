import { createServer } from 'node:http';
import { handle, broadcast, pruneLocalConnections, closeStreams } from './http.ts';
import { initialiseApp } from './runtime.ts';
import { tx, closeDB } from './db.ts';
import { tick } from './engine.ts';
const host = process.env.HOST || '127.0.0.1',
  port = Number(process.env.PORT || 4180);
if (process.env.APP_MODE && process.env.APP_MODE !== 'demo')
  throw Error('This release supports APP_MODE=demo only.');
if (
  !['127.0.0.1', 'localhost', '::1'].includes(host) &&
  (process.env.DEMO_ACCESS_KEY || '').length < 20
)
  throw Error('For LAN testing set a DEMO_ACCESS_KEY of 20 or more characters.');
await initialiseApp();
let ticking = false;
const timer = setInterval(async () => {
  if (ticking) return;
  ticking = true;
  try {
    if (await tx(tick)) broadcast();
  } catch (e) {
    console.error('Dispatch worker:', e instanceof Error ? e.message : 'failed');
  } finally {
    ticking = false;
  }
}, 4000);
timer.unref();
const cleanup = setInterval(pruneLocalConnections, 20000);
cleanup.unref();
const server = createServer(handle);
server.listen(port, host, () =>
  console.log('DirectRide demonstration ready at http://' + host + ':' + port),
);
async function stop() {
  clearInterval(timer);
  clearInterval(cleanup);
  closeStreams();
  server.closeAllConnections();
  server.close();
  await closeDB();
  process.exit(0);
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
