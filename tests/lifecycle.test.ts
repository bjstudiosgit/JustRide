import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
test('shared database, real dispatch, money and recovery', { timeout: 200000 }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'directride-test-'));
  const port = 42000 + Math.floor(Math.random() * 8000),
    url = 'http://127.0.0.1:' + port + '/api/';
  let server: ChildProcess | undefined;
  async function stop() {
    if (server && server.exitCode === null) {
      const exited = once(server, 'exit');
      server.kill('SIGTERM');
      await exited;
    }
    server = undefined;
  }
  async function start() {
    server = spawn(process.execPath, ['services/server.ts'], {
      env: {
        ...process.env,
        PORT: String(port),
        DATA_DIR: dir,
        DATABASE_URL: '',
        APP_MODE: 'demo',
        HOST: '127.0.0.1',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let log = '';
    server.stderr!.on('data', (c) => (log += c));
    for (let i = 0; i < 400; i++) {
      if (server.exitCode !== null) throw Error(log);
      if ((await fetch(url + 'health').catch(() => null))?.ok) return;
      await delay(150);
    }
    throw Error('Server failed to start ' + log);
  }
  async function api(path: string, token = '', data?: any, expected = 200) {
    const r = await fetch(url + path, {
      method: data === undefined ? 'GET' : 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
    const v = await r.json();
    assert.equal(r.status, expected, path + ' ' + JSON.stringify(v).slice(0, 320));
    return v;
  }
  const action = (name: string, key: string, body: any, expected = 200) =>
    api('actions/' + name, key, body, expected);
  const persona = async (id: string) => (await api('auth/demo', '', { persona: id })).token;
  let passenger = '',
    other = '',
    a = '',
    b = '',
    admin = '',
    booking = '',
    quoteId = '',
    fare = 0,
    assigned = '',
    who = '',
    share = '',
    currentOffer = '';
  const q = async (k: string, destination = 'stalybridge') =>
    action('quote', k, { origin: 'ashton', destination, category: 'standard', usePin: true });
  try {
    await start();
    await t.test('sign-up, login, session and permissions', async () => {
      const info = {
        login: 'rider@example.invalid',
        password: 'Fictional-long-pass-01',
        name: 'Test Rider',
      };
      await api('auth/register', '', info);
      passenger = (await api('auth/login', '', info)).token;
      other = await persona('rider');
      a = await persona('driver-a');
      b = await persona('driver-b');
      admin = await persona('control');
      await action('price', passenger, {}, 403);
      await api('state', '', undefined, 401);
      await action('availability', a, { online: false });
      await action('availability', a, { online: true });
    });
    await t.test(
      'all nine launch towns can route and all ten destination boroughs are represented',
      async () => {
        const catalog = await api('catalog');
        assert.equal(catalog.areas.length, 10);
        assert.deepEqual(
          catalog.areas.filter((x: any) => x.pickups).map((x: any) => x.id),
          ['tameside'],
        );
        for (const id of [
          'ashton',
          'stalybridge',
          'hyde',
          'denton',
          'dukinfield',
          'droylsden',
          'mossley',
          'mottram',
          'audenshaw',
        ]) {
          const qq = await action('quote', passenger, {
            origin: id,
            destination: 'piccadilly',
            category: 'standard',
          });
          assert.ok(qq.route.metres > 1000);
        }
        for (const id of [
          'airport',
          'oldham',
          'stockport',
          'bury',
          'trafford',
          'salford',
          'bolton',
          'wigan',
          'rochdale',
        ]) {
          const qq = await q(passenger, id);
          assert.ok(qq.route.points.length > 10);
        }
        await action(
          'quote',
          passenger,
          { origin: 'piccadilly', destination: 'ashton', category: 'standard' },
          422,
        );
      },
    );
    await t.test(
      'quote snapshot, visible earnings, duplicate request and atomic acceptance',
      async () => {
        const qq = await q(passenger);
        quoteId = qq.id;
        fare = qq.fare;
        assert.ok(qq.route.points.length > 5);
        const bk = await action('book', passenger, { quote: quoteId, fare: 1 });
        booking = bk.id;
        assert.equal((await action('book', passenger, { quote: quoteId })).id, booking);
        const states = await Promise.all([api('state', a), api('state', b)]);
        const offers = states.map((s) => s.offers[0]);
        assert.ok(offers.every((o) => o.earnings + o.commission === fare));
        const result = await Promise.all(
          [a, b].map((token, i) =>
            fetch(url + 'actions/accept', {
              method: 'POST',
              headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
              body: JSON.stringify({ offer: offers[i].id }),
            }),
          ),
        );
        assert.deepEqual(result.map((r) => r.status).sort(), [200, 409]);
        const index = result.findIndex((r) => r.ok);
        assigned = [a, b][index];
        who = ['driver-a', 'driver-b'][index];
        currentOffer = offers[index].id;
        await action('accept', assigned, { offer: currentOffer }, 409);
        await api('bookings/' + booking, other, undefined, 404);
        const assignedBooking = await api('bookings/' + booking, passenger);
        assert.ok(
          assignedBooking.driver_name && assignedBooking.registration && assignedBooking.pin,
        );
        assert.equal(assignedBooking.fare, fare);
        assert.equal((await api('state', index === 0 ? b : a)).offers.length, 0);
      },
    );
    await t.test(
      'invalid transition, trip tracking, pickup PIN and short-lived sharing',
      async () => {
        await action('advance', assigned, { booking, step: 'riding' }, 409);
        share = (await action('share', passenger, { booking })).key;
        assert.ok((await api('share?key=' + share)).location);
        for (const step of ['approaching', 'arrived', 'waiting'])
          await action('advance', assigned, { booking, step });
        await action('advance', assigned, { booking, step: 'collected', pin: '0000' }, 422);
        const { pin } = await api('bookings/' + booking, passenger);
        for (const step of ['collected', 'riding', 'destination', 'payment_due'])
          await action('advance', assigned, { booking, step, pin });
        const record = await api('bookings/' + booking, passenger);
        assert.ok(record.points.length >= 2);
        assert.equal(record.status, 'payment_due');
        await api('share?key=' + share, '', undefined, 404);
      },
    );
    await t.test(
      'failed payment, retry, duplicate protection, receipt and finance reversal',
      async () => {
        assert.equal(
          (await action('pay', passenger, { booking, attempt: 'first', outcome: 'fail' })).status,
          'failed',
        );
        const success = { booking, attempt: 'retry', outcome: 'success', tip: 100 };
        const paid = await action('pay', passenger, success);
        assert.equal((await action('pay', passenger, success)).id, paid.id);
        await action('pay', passenger, { ...success, attempt: 'other' }, 409);
        const r = await fetch(url + 'bookings/' + booking + '/receipt', {
          headers: { Authorization: 'Bearer ' + passenger },
        });
        assert.match(await r.text(), /Demonstration receipt/);
        const ops = await api('state', admin),
          l = ops.ledger.filter((x: any) => x.booking === booking);
        assert.equal(l.length, 3);
        assert.equal(
          l.reduce((s: number, x: any) => s + x.amount, 0),
          0,
        );
        assert.equal(
          l.find((x: any) => x.account === 'platform_commission').amount,
          Math.round(fare * 0.1),
        );
        await action('rate', passenger, { booking, stars: 5 });
        await action('refund-request', passenger, { booking, reason: 'Test refund' });
        await action('refund', admin, { booking });
        await action('refund', admin, { booking }, 409);
        const after = (await api('state', admin)).ledger;
        for (const account of ['platform_commission', 'driver_payable', 'demo_clearing'])
          assert.equal(
            after
              .filter((x: any) => x.account === account)
              .reduce((s: number, x: any) => s + x.amount, 0),
            0,
          );
      },
    );
    await t.test('customer cancellation and driver reassignment', async () => {
      const qq = await q(other),
        newB = (await action('book', other, { quote: qq.id })).id;
      const off = (await api('state', assigned)).offers.find((o: any) => o.booking === newB);
      await action('accept', assigned, { offer: off.id });
      await action('cancel', assigned, { booking: newB });
      assert.equal((await api('bookings/' + newB, other)).status, 'searching');
      await action('cancel', other, { booking: newB });
      assert.equal((await api('bookings/' + newB, other)).status, 'cancelled');
    });
    await t.test('restart keeps accounts, route, booking events, payment and ledger', async () => {
      await stop();
      await start();
      const r = await api('bookings/' + booking, passenger);
      assert.equal(r.status, 'refunded');
      assert.ok(r.events.some((e: any) => e.kind === 'earnings_recorded'));
      assert.equal(r.driver, who);
      assert.equal((await api('state', admin)).ledger.length, 6);
    });
  } finally {
    await stop();
    await rm(dir, { recursive: true, force: true });
  }
});
