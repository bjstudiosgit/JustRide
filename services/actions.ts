import { uid, one, rows, hash, secret, type Row, type DB } from './db.ts';
import {
  advance,
  accept,
  availableSql,
  activeSql,
  book,
  cancel,
  ensure,
  event,
  gps,
  issue,
  j,
  pay,
  quote,
  validDriver,
} from './engine.ts';
import { perm, allowedBooking } from './state.ts';
import { lookup, areaAt, distance, roadAccess, remember } from './routing.ts';
import { requiredDocs, operational as operationalStages } from '../packages/domain.ts';
export function str(v: unknown, min = 1, max = 200) {
  ensure(
    typeof v === 'string' && v.trim().length >= min && v.trim().length <= max,
    422,
    'Check the text and try again.',
  );
  return v.trim();
}
function num(v: any, min: number, max: number) {
  ensure(Number.isInteger(v) && v >= min && v <= max, 422, 'A value is outside its allowed range.');
  return v;
}
const requirePerm = (u: Row, p: string) =>
  ensure(perm(u, p), 403, 'This action requires additional permissions.');
export async function act(d: DB, u: Row, action: string, p: Row): Promise<any> {
  const driver = u.role === 'driver',
    customer = u.role === 'customer';
  if (action === 'quote' || action === 'book') {
    const target = customer ? u.id : p.customer;
    ensure(customer || perm(u, 'ops'), 403, 'Access denied.');
    ensure(
      await one(d, "SELECT id FROM users WHERE id=$1 AND role='customer' AND active", [target]),
      404,
      'Passenger not found.',
    );
    return action === 'quote' ? quote(d, target, p) : book(d, target, p);
  }
  if (action === 'pin-place') {
    const owner = customer ? u.id : p.customer;
    ensure(customer || perm(u, 'ops'), 403, 'Passenger access required.');
    ensure(Number.isFinite(p.lat) && Number.isFinite(p.lon), 422, 'Choose a valid pin.');
    const coord: [number, number] = [p.lat, p.lon],
      area = areaAt(coord);
    ensure(area, 422, 'Choose a point inside Greater Manchester.');
    ensure(
      distance(coord, roadAccess(coord)) <= 180,
      422,
      'Choose a point closer to a connected street.',
    );
    const count = await one(d, 'SELECT count(*)::int n FROM private_places WHERE owner=$1', [
      owner,
    ]);
    ensure(count.n < 1000, 422, 'The account has reached its saved pin limit.');
    const place = { id: 'pin-' + uid(), name: str(p.name, 1, 100), owner, area, coord };
    await d.query('INSERT INTO private_places(id,owner,name,area,coord) VALUES($1,$2,$3,$4,$5)', [
      place.id,
      owner,
      place.name,
      area,
      j(coord),
    ]);
    return remember(place);
  }
  if (action === 'preferences') {
    await d.query('UPDATE users SET preferences=$2 WHERE id=$1', [
      u.id,
      j({ notifications: !!p.notifications, theme: p.theme === 'dark' ? 'dark' : 'light' }),
    ]);
    return {};
  }
  if (action === 'save-place') {
    ensure(
      customer && lookup(p.place) && (!lookup(p.place)?.owner || lookup(p.place)?.owner === u.id),
      422,
      'Choose a valid place.',
    );
    await d.query(
      'INSERT INTO addresses VALUES($1,$2,$3,$4) ON CONFLICT(owner,place) DO UPDATE SET label=excluded.label',
      [uid(), u.id, p.place, str(p.label, 1, 45)],
    );
    return {};
  }
  if (action === 'unsave-place') {
    await d.query('DELETE FROM addresses WHERE id=$1 AND owner=$2', [p.id, u.id]);
    return {};
  }
  if (action === 'availability') {
    ensure(driver, 403, 'Driver access required.');
    if (p.online) {
      ensure(
        await one(
          d,
          'SELECT d.id FROM drivers d JOIN users u ON u.id=d.id WHERE d.id=$1 AND ' + validDriver,
          [u.id],
        ),
        409,
        'Approval and current verified documents are required.',
      );
      await d.query(
        'INSERT INTO availability(driver) SELECT $1 WHERE NOT EXISTS(SELECT id FROM availability WHERE driver=$1 AND ended IS NULL)',
        [u.id],
      );
    } else {
      ensure(
        !(await one(
          d,
          'SELECT id FROM bookings WHERE driver=$1 AND status IN (' + activeSql + ')',
          [u.id],
        )),
        409,
        'Complete or release your active journey first.',
      );
      await d.query('UPDATE availability SET ended=now() WHERE driver=$1 AND ended IS NULL', [
        u.id,
      ]);
      await d.query("UPDATE offers SET status='withdrawn' WHERE driver=$1 AND status='open'", [
        u.id,
      ]);
    }
    await d.query('UPDATE drivers SET online=$2 WHERE id=$1', [u.id, !!p.online]);
    return {};
  }
  if (action === 'gps') {
    ensure(driver, 403, 'Driver access required.');
    return gps(d, u.id, p);
  }
  if (action === 'accept') {
    ensure(driver, 403, 'Driver access required.');
    return accept(d, str(p.offer), u.id);
  }
  if (action === 'decline') {
    ensure(driver, 403, 'Driver access required.');
    const o = await one(
      d,
      "UPDATE offers SET status='declined' WHERE driver=$1 AND id=$2 AND status='open' AND expires>now() RETURNING booking",
      [u.id, str(p.offer)],
    );
    ensure(o, 409, 'Offer unavailable.');
    await event(d, o.booking, u.id, 'driver_declined');
    return {};
  }
  if (action === 'ticket') {
    if (p.booking) {
      const b = await one(d, 'SELECT * FROM bookings WHERE id=$1', [p.booking]);
      ensure(b && allowedBooking(b, u), 404, 'Journey not found.');
    }
    return one(d, 'INSERT INTO tickets(id,owner,booking,body) VALUES($1,$2,$3,$4) RETURNING id', [
      uid(),
      u.id,
      p.booking || null,
      str(p.body, 3, 2000),
    ]);
  }
  if (action === 'resolve-ticket') {
    requirePerm(u, 'support');
    await d.query("UPDATE tickets SET status='resolved' WHERE id=$1", [str(p.id)]);
    return {};
  }
  if (action === 'driver-application') {
    ensure(driver && !u.demo, 403, 'A registered driver account is required.');
    ensure(await one(d, 'SELECT id FROM areas WHERE id=$1', [p.area]), 422, 'Unknown borough.');
    ensure(
      !(await one(d, 'SELECT id FROM bookings WHERE driver=$1 AND status IN (' + activeSql + ')', [
        u.id,
      ])),
      409,
      'Finish the current journey before editing your application.',
    );
    const cats = await rows(d, 'SELECT id FROM categories');
    ensure(
      Array.isArray(p.categories) &&
        p.categories.length > 0 &&
        p.categories.every((c: string) => cats.some((k) => k.id === c)),
      422,
      'Choose eligible vehicle categories.',
    );
    const vehicleSeats = num(p.seats, 1, 8);
    ensure(
      (!p.categories.includes('six') || vehicleSeats >= 6) &&
        (!p.categories.includes('eight') || vehicleSeats >= 8) &&
        (!p.categories.includes('accessible') || p.accessible === true),
      422,
      'Capacity and accessibility must match the categories.',
    );
    await d.query(
      "UPDATE drivers SET approval='pending',online=false,area=$2,authority=$3 WHERE id=$1",
      [u.id, p.area, str(p.authority)],
    );
    await d.query('UPDATE availability SET ended=now() WHERE driver=$1 AND ended IS NULL', [u.id]);
    await d.query(
      'INSERT INTO vehicles VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(driver) DO UPDATE SET make=excluded.make,model=excluded.model,colour=excluded.colour,registration=excluded.registration,seats=excluded.seats,categories=excluded.categories,accessible=excluded.accessible',
      [
        u.id,
        str(p.make),
        str(p.model),
        str(p.colour),
        str(p.registration).toUpperCase(),
        vehicleSeats,
        j(p.categories),
        !!p.accessible,
      ],
    );
    for (const k of requiredDocs) {
      const doc = p.documents?.[k];
      ensure(
        doc && /^\d{4}-\d{2}-\d{2}$/.test(doc.expires),
        422,
        'Every document needs an expiry date.',
      );
      await d.query(
        'INSERT INTO documents VALUES($1,$2,$3,$4,false) ON CONFLICT(driver,kind) DO UPDATE SET reference=excluded.reference,expires=excluded.expires,verified=false',
        [u.id, k, str(doc.reference), doc.expires],
      );
    }
    return {};
  }
  if (action === 'verify') {
    requirePerm(u, 'compliance');
    ensure(requiredDocs.includes(p.kind), 422, 'Unknown document.');
    const doc = await one(
      d,
      'UPDATE documents SET verified=$3 WHERE driver=$1 AND kind=$2 RETURNING driver',
      [p.driver, p.kind, p.verified === true],
    );
    ensure(doc, 404, 'Document not found.');
    return {};
  }
  if (action === 'driver-status') {
    requirePerm(u, 'compliance');
    ensure(
      ['approved', 'suspended', 'rejected', 'pending'].includes(p.status),
      422,
      'Invalid decision.',
    );
    if (p.status === 'approved')
      ensure(
        (
          await one(
            d,
            'SELECT count(*)::int n FROM documents WHERE driver=$1 AND verified AND expires>=CURRENT_DATE',
            [p.driver],
          )
        ).n === requiredDocs.length,
        409,
        'Verify all five current documents first.',
      );
    const row = await one(
      d,
      "UPDATE drivers SET approval=$2,online=CASE WHEN $2='approved' THEN online ELSE false END WHERE id=$1 RETURNING id",
      [p.driver, p.status],
    );
    ensure(row, 404, 'Driver not found.');
    if (p.status !== 'approved') {
      await d.query('UPDATE availability SET ended=now() WHERE driver=$1 AND ended IS NULL', [
        p.driver,
      ]);
      await d.query("UPDATE offers SET status='withdrawn' WHERE driver=$1 AND status='open'", [
        p.driver,
      ]);
    }
    return {};
  }
  if (action === 'area') {
    requirePerm(u, 'pricing');
    ensure(
      await one(d, 'UPDATE areas SET pickups=$2 WHERE id=$1 RETURNING id', [
        p.area,
        p.enabled === true,
      ]),
      404,
      'Unknown borough.',
    );
    return {};
  }
  if (action === 'driver-commission') {
    requirePerm(u, 'pricing');
    await d.query('UPDATE drivers SET commission=$2 WHERE id=$1', [
      p.driver,
      p.rate === null ? null : num(p.rate, 1000, 1500),
    ]);
    return {};
  }
  if (action === 'price-extras') {
    requirePerm(u, 'pricing');
    const extras = {
      unit: p.unit === 'km' ? 'km' : 'mile',
      per_km: num(p.per_km, 0, 100000),
      night: num(p.night, 0, 100000),
      peak: num(p.peak, 0, 100000),
      airport: num(p.airport, 0, 100000),
      toll: 0,
    };
    ensure(
      await one(
        d,
        'UPDATE pricing SET extras=$3,effective=now() WHERE area=$1 AND category=$2 RETURNING category',
        [p.area, p.category, j(extras)],
      ),
      404,
      'Unknown pricing rule.',
    );
    return {};
  }
  if (action === 'price') {
    requirePerm(u, 'pricing');
    ensure(
      await one(
        d,
        'UPDATE pricing SET base=$3,minimum=$4,per_mile=$5,per_minute=$6,fee=$7,commission=$8,effective=now() WHERE area=$1 AND category=$2 RETURNING category',
        [
          p.area,
          p.category,
          ...['base', 'minimum', 'per_mile', 'per_minute', 'fee'].map((k) => num(p[k], 0, 100000)),
          num(p.commission, 1000, 1500),
        ],
      ),
      404,
      'Pricing rule not found.',
    );
    return {};
  }
  if (action === 'dispatch') {
    requirePerm(u, 'pricing');
    ensure(['broadcast', 'sequential'].includes(p.strategy), 422, 'Invalid dispatch strategy.');
    const cfg = {
      strategy: p.strategy,
      radius: num(p.radius, 100, 50000),
      expansion: num(p.expansion, 100, 20000),
      countdown: num(p.countdown, 5, 180),
      timeout: num(p.timeout, 15, 900),
    };
    await d.query("UPDATE settings SET value=$1 WHERE key='dispatch'", [j(cfg)]);
    return {};
  }
  if (action === 'payout') {
    requirePerm(u, 'finance');
    const net = await one(
      d,
      "SELECT COALESCE(sum(amount),0)::int n FROM ledger l JOIN bookings b ON b.id=l.booking WHERE b.driver=$1 AND l.account='driver_payable'",
      [p.driver],
    );
    const paid = await one(
      d,
      'SELECT COALESCE(sum(amount),0)::int n FROM payouts WHERE driver=$1',
      [p.driver],
    );
    const amount = net.n - paid.n;
    ensure(amount > 0, 409, 'No available balance.');
    return one(d, 'INSERT INTO payouts(id,driver,amount) VALUES($1,$2,$3) RETURNING *', [
      uid(),
      p.driver,
      amount,
    ]);
  }
  if (action === 'account-delete') {
    ensure(customer, 403, 'Customer access required.');
    ensure(p.confirm === true, 422, 'Confirmation is required.');
    ensure(
      !(await one(
        d,
        "SELECT id FROM bookings WHERE customer=$1 AND status IN ('scheduled','searching','payment_due','payment_failed'," +
          activeSql +
          ')',
        [u.id],
      )),
      409,
      'Settle or cancel outstanding journeys first.',
    );
    ensure(!u.demo, 409, 'Shared demonstration personas are reset with the demo database.');
    await d.query(
      "UPDATE users SET active=false,name='Deleted passenger',login=$2,password=null,preferences='{}' WHERE id=$1",
      [u.id, uid() + '@deleted.invalid'],
    );
    await d.query('DELETE FROM addresses WHERE owner=$1', [u.id]);
    await d.query('DELETE FROM sessions WHERE user_id=$1', [u.id]);
    return {};
  }
  const b = await one(d, 'SELECT * FROM bookings WHERE id=$1', [p.booking || '']);
  ensure(b && allowedBooking(b, u), 404, 'Journey not found.');
  switch (action) {
    case 'autoprogress':
      ensure(
        b.driver === u.id &&
          operationalStages.includes(b.status) &&
          (await one(d, 'SELECT simulated FROM drivers WHERE id=$1', [u.id]))?.simulated,
        403,
        'Automatic progression is available for an assigned simulation driver.',
      );
      await d.query('UPDATE bookings SET auto_progress=$2 WHERE id=$1', [b.id, p.enabled === true]);
      return {};
    case 'message':
      ensure(
        (b.customer === u.id || b.driver === u.id) &&
          [
            'accepted',
            'approaching',
            'arrived',
            'waiting',
            'collected',
            'riding',
            'destination',
          ].includes(b.status),
        403,
        'Messaging is available to the assigned driver and passenger during the journey.',
      );
      await d.query('INSERT INTO messages(booking,author,body) VALUES($1,$2,$3)', [
        b.id,
        u.id,
        str(p.body, 1, 600),
      ]);
      return {};
    case 'advance':
      return advance(d, b, u.id, str(p.step), p.pin);
    case 'cancel':
      return cancel(d, b, u, !!p.noShow);
    case 'pay':
      return pay(d, b, u.id, p);
    case 'share': {
      ensure(
        b.customer === u.id &&
          [
            'accepted',
            'approaching',
            'arrived',
            'waiting',
            'collected',
            'riding',
            'destination',
          ].includes(b.status),
        409,
        'Sharing is available during an assigned journey.',
      );
      const key = secret();
      await d.query(
        "UPDATE bookings SET share_hash=$2,share_expires=now()+interval '6 hours' WHERE id=$1",
        [b.id, hash(key)],
      );
      return { key };
    }
    case 'rate':
      ensure(
        b.customer === u.id && ['closed', 'refunded'].includes(b.status),
        409,
        'Rate a completed journey.',
      );
      await d.query(
        'INSERT INTO ratings VALUES($1,$2,$3) ON CONFLICT(booking) DO UPDATE SET stars=excluded.stars,review=excluded.review',
        [b.id, num(p.stars, 1, 5), str(p.review || '', 0, 500)],
      );
      return {};
    case 'refund-request':
      ensure(
        b.customer === u.id && b.status === 'closed',
        409,
        'Only a paid journey can be refunded.',
      );
      await d.query(
        "INSERT INTO refunds(id,booking,status,reason) VALUES($1,$2,'requested',$3) ON CONFLICT(booking) DO NOTHING",
        [uid(), b.id, str(p.reason, 3, 500)],
      );
      await event(d, b.id, u.id, 'refund_requested');
      return {};
    case 'refund':
      requirePerm(u, 'finance');
      ensure(b.status === 'closed', 409, 'Only a paid journey can be refunded.');
      await d.query(
        "INSERT INTO refunds(id,booking,status,reason) VALUES($1,$2,'refunded',$3) ON CONFLICT(booking) DO UPDATE SET status='refunded'",
        [uid(), b.id, str(p.reason || 'Approved demonstration refund')],
      );
      await d.query(
        "INSERT INTO ledger(booking,account,kind,amount) SELECT booking,account,'refund',-amount FROM ledger WHERE booking=$1 AND kind='charge'",
        [b.id],
      );
      await d.query("UPDATE bookings SET status='refunded',updated=now() WHERE id=$1", [b.id]);
      await event(d, b.id, u.id, 'refund_completed');
      return {};
    case 'allocate':
      requirePerm(u, 'ops');
      ensure(
        ['searching', 'accepted', 'approaching'].includes(b.status),
        409,
        'This journey cannot be reallocated.',
      );
      if (b.driver) {
        await d.query('UPDATE assignments SET ended=now() WHERE booking=$1 AND ended IS NULL', [
          b.id,
        ]);
        await d.query("UPDATE bookings SET driver=null,status='searching' WHERE id=$1", [b.id]);
        await event(d, b.id, u.id, 'reallocated');
      }
      await issue(d, b, str(p.driver));
      return accept(
        d,
        (
          await one(d, "SELECT id FROM offers WHERE booking=$1 AND driver=$2 AND status='open'", [
            b.id,
            p.driver,
          ])
        ).id,
        p.driver,
        u.id,
      );
    default:
      ensure(false, 404, 'Unknown action.');
  }
}
