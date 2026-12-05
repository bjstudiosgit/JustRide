import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { newTOTP, otp, validStep } from '../services/mfa.ts';
test('staff authenticator verifies fresh TOTP and rejects replay', () => {
  const key = newTOTP(),
    code = otp(key),
    step = validStep(key, code, 0);
  assert.ok(step > 0);
  assert.equal(validStep(key, code, step), 0);
  assert.equal(validStep(key, 'abcdef', 0), 0);
});
test(
  'operating boundaries, dispatch exceptions, configuration and privacy',
  { timeout: 120000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'directride-ops-'));
    process.env.DATA_DIR = dir;
    delete process.env.DATABASE_URL;
    const { db, one, tx, rows, initialise, closeDB } = await import('../services/db.ts');
    const { act } = await import('../services/actions.ts');
    const { seed } = await import('../services/seed.ts');
    const { tick } = await import('../services/engine.ts');
    const { areaAt } = await import('../services/routing.ts');
    await initialise();
    await seed();
    const rider = await one(db, "SELECT * FROM users WHERE id='rider'"),
      admin = await one(db, "SELECT * FROM users WHERE id='control'"),
      driver = await one(db, "SELECT * FROM users WHERE id='driver-a'");
    const run = (u: any, a: string, b: any) => tx((d) => act(d, u, a, b));
    const qq = (p: any = {}) =>
      run(rider, 'quote', {
        origin: 'ashton',
        destination: 'stalybridge',
        category: 'standard',
        ...p,
      });
    try {
      await t.test(
        'pin ownership, borough polygon membership and out-of-region rejection',
        async () => {
          assert.equal(areaAt([53.490343, -2.097191]), 'tameside');
          assert.equal(areaAt([51.5074, -0.1278]), null);
          const pin = await run(rider, 'pin-place', {
            lat: 53.490343,
            lon: -2.097191,
            name: 'My entrance',
          });
          assert.equal(pin.area, 'tameside');
          assert.ok((await qq({ origin: pin.id })).route.metres > 1000);
          await assert.rejects(
            run(rider, 'pin-place', { lat: 51.5, lon: -0.12, name: 'Outside' }),
            /Greater Manchester/,
          );
          await db.query(
            "INSERT INTO users(id,role,name,login) VALUES('extra','customer','Extra','extra@example.invalid')",
          );
          await assert.rejects(
            run({ id: 'extra', role: 'customer' }, 'quote', {
              origin: pin.id,
              destination: 'hyde',
              category: 'standard',
            }),
            /Stop unavailable/,
          );
        },
      );
      await t.test('borough activation, quote freeze, area closure and quote expiry', async () => {
        await run(admin, 'area', { area: 'manchester', enabled: true });
        const inter = await qq({ origin: 'piccadilly' });
        assert.equal(inter.area, 'manchester');
        await run(admin, 'area', { area: 'manchester', enabled: false });
        await assert.rejects(run(rider, 'book', { quote: inter.id }), /closed/);
        const first = await qq();
        await run(admin, 'price', {
          area: 'tameside',
          category: 'standard',
          base: 950,
          minimum: 1000,
          per_mile: 220,
          per_minute: 23,
          fee: 55,
          commission: 1500,
        });
        const next = await qq();
        assert.ok(next.fare > first.fare);
        const stored = await one(db, 'SELECT * FROM quotes WHERE id=$1', [first.id]);
        assert.equal(stored.fare, first.fare);
        assert.equal(stored.rules.commission, 1000);
        await db.query("UPDATE quotes SET expires=now()-interval '1 second' WHERE id=$1", [
          first.id,
        ]);
        await assert.rejects(run(rider, 'book', { quote: first.id }), /expired/);
      });
      await t.test(
        'scheduled quote binds departure time and worker activates a due booking',
        async () => {
          const when = new Date(Date.now() + 2 * 86400000).toISOString(),
            q = await qq({ scheduled: when });
          await assert.rejects(run(rider, 'book', { quote: q.id }), /departure time/);
          const b = await run(rider, 'book', { quote: q.id, scheduled: when });
          assert.equal(b.status, 'scheduled');
          assert.equal((await rows(db, 'SELECT * FROM offers WHERE booking=$1', [b.id])).length, 0);
          await db.query("UPDATE bookings SET scheduled=now()-interval '1 minute' WHERE id=$1", [
            b.id,
          ]);
          await tx(tick);
          assert.equal(
            (await one(db, 'SELECT status FROM bookings WHERE id=$1', [b.id])).status,
            'searching',
          );
          await run(rider, 'cancel', { booking: b.id });
        },
      );
      await t.test(
        'expiry blocks new jobs, dispatch timeout and compliance permissions',
        async () => {
          await db.query("UPDATE documents SET expires=CURRENT_DATE-1 WHERE kind='insurance'");
          await assert.rejects(run(driver, 'availability', { online: true }), /verified documents/);
          const q = await qq();
          assert.equal(q.available, 0);
          const b = await run(rider, 'book', { quote: q.id });
          await db.query("UPDATE bookings SET search_started=now()-interval '1 hour' WHERE id=$1", [
            b.id,
          ]);
          await tx(tick);
          assert.equal(
            (await one(db, 'SELECT status FROM bookings WHERE id=$1', [b.id])).status,
            'no_driver',
          );
          await assert.rejects(
            run(rider, 'verify', { driver: driver.id, kind: 'insurance', verified: true }),
            /permissions/,
          );
          await db.query("UPDATE documents SET expires=CURRENT_DATE+20 WHERE kind='insurance'");
          await tx(tick);
          const before = await rows(db, 'SELECT * FROM document_reminders');
          await tx(tick);
          assert.equal(before.length, 3);
          assert.equal((await rows(db, 'SELECT * FROM document_reminders')).length, 3);
        },
      );
      await t.test(
        'sequential offers, reassignment, agreement overrides and private messaging',
        async () => {
          await run(admin, 'dispatch', {
            strategy: 'sequential',
            radius: 5000,
            expansion: 1000,
            countdown: 45,
            timeout: 120,
          });
          await run(admin, 'driver-commission', { driver: 'driver-b', rate: 1200 });
          const q = await qq(),
            b = await run(rider, 'book', { quote: q.id });
          const offer = await one(db, "SELECT * FROM offers WHERE booking=$1 AND status='open'", [
            b.id,
          ]);
          assert.ok(offer);
          assert.equal(
            (await rows(db, 'SELECT id FROM offers WHERE booking=$1', [b.id])).length,
            1,
          );
          await run(admin, 'allocate', { booking: b.id, driver: 'driver-b' });
          let book = await one(db, 'SELECT * FROM bookings WHERE id=$1', [b.id]);
          assert.equal(book.commission, Math.round(q.fare * 0.12));
          await run(rider, 'message', { booking: b.id, body: 'Meet at the entrance.' });
          await run(admin, 'allocate', { booking: b.id, driver: 'driver-a' });
          book = await one(db, 'SELECT * FROM bookings WHERE id=$1', [b.id]);
          assert.equal(book.driver, 'driver-a');
          assert.equal(
            (await rows(db, 'SELECT * FROM assignments WHERE booking=$1', [b.id])).length,
            2,
          );
          await run(rider, 'cancel', { booking: b.id });
        },
      );
      await t.test(
        'voucher, night and airport charges reconcile and snapshots use integer pence',
        async () => {
          await run(admin, 'price-extras', {
            area: 'tameside',
            category: 'standard',
            unit: 'km',
            per_km: 95,
            peak: 150,
            night: 200,
            airport: 300,
          });
          const future = new Date(Date.now() + 2 * 86400000);
          future.setUTCHours(2, 0, 0, 0);
          const q = await qq({
            destination: 'airport',
            scheduled: future.toISOString(),
            promo: 'FIRST10',
          });
          assert.equal(q.rules.charges.airport, 300);
          assert.equal(q.rules.charges.night, 200);
          assert.equal(q.rules.breakdown.distance, Math.round((q.route.metres * 95) / 1000));
          assert.equal(q.fare, q.rules.breakdown.subtotal - q.rules.breakdown.saving);
        },
      );
    } finally {
      await closeDB();
      await rm(dir, { recursive: true, force: true });
    }
  },
);
