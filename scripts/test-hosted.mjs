// Requires a disposable, empty PostgreSQL database. All fixtures remain there for inspection.
import assert from 'node:assert/strict';
import { fork, spawn } from 'node:child_process';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import pg from 'pg';

const database = process.env.DIRECTRIDE_TEST_DATABASE_URL;
assert(database, 'Set DIRECTRIDE_TEST_DATABASE_URL to an empty test database.');
const preflight = new pg.Client({ connectionString: database });
await preflight.connect();
try {
  const tables = await preflight.query(
    'SELECT tablename FROM pg_tables WHERE schemaname=current_schema()',
  );
  assert.equal(tables.rowCount, 0, 'Use an empty, dedicated PostgreSQL database for this test.');
} finally {
  await preflight.end();
}
const key = randomBytes(32).toString('hex'),
  cron = randomBytes(32).toString('hex');
const workers = new Set();
async function start(config = {}) {
  const worker = fork(new URL('hosted-worker.mjs', import.meta.url), [], {
    stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
    env: {
      ...process.env,
      DATABASE_URL: database,
      DEMO_ACCESS_KEY: key,
      APP_MODE: 'demo',
      CRON_SECRET: cron,
      ...config,
    },
  });
  workers.add(worker);
  const [port] = await Promise.race([
    once(worker, 'message', { signal: AbortSignal.timeout(30000) }),
    once(worker, 'exit').then(([code]) => {
      throw Error('Worker stopped during startup: ' + code);
    }),
  ]);
  return { base: 'http://127.0.0.1:' + port, worker };
}
async function stop(worker) {
  if (worker.exitCode === null && worker.signalCode === null) {
    const exit = once(worker, 'exit');
    worker.kill();
    await exit;
  }
  workers.delete(worker);
}
async function request(worker, path, { token = '', data, headers = {} } = {}) {
  return fetch(worker.base + '/api/' + path, {
    method: data === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, ...headers },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
}
async function json(worker, path, options) {
  const r = await request(worker, path, options),
    body = await r.json();
  assert.equal(r.status, 200, path + ' ' + JSON.stringify(body).slice(0, 250));
  return body;
}
try {
  const missing = await start({ DATABASE_URL: '' });
  assert.equal((await request(missing, 'health')).status, 503);
  await stop(missing.worker);
  const [one, two] = await Promise.all([start(), start()]);
  await Promise.all([one, two].map((w) => json(w, 'health')));
  assert.equal((await request(two, 'auth/demo', { data: { persona: 'control' } })).status, 403);
  const unlock = await request(one, 'auth/demo', {
    data: { persona: 'rider' },
    headers: { 'X-Demo-Key': key },
  });
  assert.equal(unlock.status, 200);
  const cookie = unlock.headers.get('set-cookie');
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /Secure/);
  const rider = (await unlock.json()).token;
  const persona = async (w, id) =>
    (
      await json(w, 'auth/demo', {
        data: { persona: id },
        headers: { Cookie: cookie.split(';')[0] },
      })
    ).token;
  const [a, b] = await Promise.all([persona(one, 'driver-a'), persona(two, 'driver-b')]);
  const who = [a, b],
    hosts = [one, two];
  const before = await json(two, 'events', { token: a });
  assert.equal(before.transport, 'poll');
  const [ashton] = await json(one, 'places?ids=ashton');
  const pin = await json(one, 'actions/pin-place', {
    token: rider,
    data: { lat: ashton.coord[0], lon: ashton.coord[1], name: 'Test entrance' },
  });
  assert.equal((await json(two, 'places?ids=' + pin.id, { token: rider }))[0].id, pin.id);
  assert.deepEqual(await json(two, 'places?ids=' + pin.id, { token: a }), []);
  const q = await json(two, 'actions/quote', {
    token: rider,
    data: { origin: pin.id, destination: 'stalybridge', category: 'standard' },
  });
  const booking = (await json(one, 'actions/book', { token: rider, data: { quote: q.id } })).id;
  const after = await json(two, 'events', { token: a });
  assert(BigInt(after.revision) > BigInt(before.revision));
  const offers = await Promise.all(
    hosts.map(async (w, i) => (await json(w, 'state', { token: who[i] })).offers[0]),
  );
  assert(offers.every((o) => o.earnings + o.commission === q.fare));
  const race = await Promise.all(
    hosts.map((w, i) =>
      request(w, 'actions/accept', { token: who[i], data: { offer: offers[i].id } }),
    ),
  );
  assert.deepEqual(race.map((r) => r.status).sort(), [200, 409]);
  const winner = race.findIndex((r) => r.ok),
    driver = who[winner];
  assert.equal(
    (await json(hosts[1 - winner], 'state', { token: who[1 - winner] })).offers.length,
    0,
  );
  assert.equal((await request(two, 'dispatch-tick')).status, 403);
  await json(two, 'dispatch-tick', { token: cron });
  for (const step of [
    'approaching',
    'arrived',
    'waiting',
    'collected',
    'riding',
    'destination',
    'payment_due',
  ])
    await json(two, 'actions/advance', { token: driver, data: { booking, step } });
  await json(one, 'actions/pay', {
    token: rider,
    data: { booking, attempt: 'host-test', outcome: 'success' },
  });
  await stop(one.worker);
  const fresh = await start();
  const receipt = await request(fresh, 'bookings/' + booking + '/receipt', { token: rider });
  assert.equal(receipt.status, 200);
  assert.match(await receipt.text(), /Demonstration receipt/);
  console.log(
    'PASS: two cold starts, access cookie, private pins, database revision, competing drivers, payment and receipt after restart.',
  );
  if (process.argv.includes('--browser')) {
    const browser = spawn('python', ['scripts/test-browser.py'], {
      stdio: 'inherit',
      env: { ...process.env, DIRECTRIDE_TEST_BASE_URL: fresh.base, DIRECTRIDE_TEST_DEMO_KEY: key },
    });
    assert.equal((await once(browser, 'exit'))[0], 0, 'Hosted browser walkthrough failed.');
  }
} finally {
  await Promise.all([...workers].map(stop));
}
