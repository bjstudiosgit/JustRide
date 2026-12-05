import { one, rows, uid, type DB, type Row } from './db.ts';
import { route, distance, interpolate, lookup, journeyRoute } from './routing.ts';
import {
  fares,
  split,
  operational,
  requiredDocs,
  workflow,
  type Route,
  type Coord,
} from '../packages/domain.ts';
import { settings } from './seed.ts';
export class Problem extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
export function ensure(value: any, status: number, message: string): asserts value {
  if (!value) throw new Problem(status, message);
}
export const j = JSON.stringify;
export const activeSql = operational.map((x) => "'" + x + "'").join(',');
export const validDriver =
  "d.approval='approved' AND u.active AND (SELECT count(*) FROM documents x WHERE x.driver=d.id AND x.verified AND x.expires>=CURRENT_DATE AND x.kind IN ('" +
  requiredDocs.join("','") +
  "'))=" +
  requiredDocs.length;
export const availableSql =
  'SELECT d.*,u.name,v.seats,v.categories,v.accessible FROM drivers d JOIN users u ON u.id=d.id JOIN vehicles v ON v.driver=d.id WHERE d.online AND ' +
  validDriver +
  " AND (d.simulated OR d.updated>now()-interval '2 minutes') AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.driver=d.id AND b.status IN (" +
  activeSql +
  '))';
export async function event(
  d: DB,
  b: string,
  actor: string | null,
  kind: string,
  detail: Row = {},
) {
  await d.query('INSERT INTO events(booking,actor,kind,detail) VALUES($1,$2,$3,$4)', [
    b,
    actor,
    kind,
    j(detail),
  ]);
  await d.query(
    'INSERT INTO notices(owner,booking,kind) SELECT customer,id,$2 FROM bookings WHERE id=$1',
    [b, kind],
  );
}
export async function quote(d: DB, customer: string, body: Row) {
  const a = lookup(body.origin),
    b = lookup(body.destination);
  ensure(a && b && a.id !== b.id, 422, 'Choose two different places in the operating area.');
  ensure(
    (await one(d, 'SELECT pickups FROM areas WHERE id=$1', [a.area]))?.pickups,
    422,
    'Pickups open in Tameside first. Choose an enabled pickup borough.',
  );
  ensure(
    (!a.owner || a.owner === customer) && (!b.owner || b.owner === customer),
    404,
    'Stop unavailable.',
  );
  const path = await journeyRoute(a.coord, b.coord);
  ensure(path && path.metres > 30, 422, 'No usable road route between these stops.');
  const rule = await one(
    d,
    'SELECT p.*,c.multiplier,c.seats FROM pricing p JOIN categories c ON c.id=p.category WHERE area=$1 AND category=$2',
    [a.area, body.category || 'standard'],
  );
  ensure(rule, 422, 'Choose a vehicle category.');
  const promo = body.promo
    ? await one(d, 'SELECT * FROM promotions WHERE code=$1 AND enabled', [
        String(body.promo).trim().toUpperCase(),
      ])
    : null;
  ensure(!body.promo || promo, 422, 'This voucher is unavailable.');
  const departure = body.scheduled ? new Date(body.scheduled) : null;
  ensure(!departure || Number.isFinite(+departure), 422, 'Choose a valid departure time.');
  const when = departure || new Date(),
    parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/London',
      weekday: 'short',
      hour: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(when);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value),
    weekday = parts.find((p) => p.type === 'weekday')?.value;
  const x = rule.extras;
  const charges = {
    night: hour < 6 || hour >= 22 ? x.night : 0,
    peak:
      !['Sat', 'Sun'].includes(weekday || '') &&
      ((hour >= 7 && hour < 10) || (hour >= 16 && hour < 19))
        ? x.peak
        : 0,
    airport: a.id === 'airport' || b.id === 'airport' ? x.airport : 0,
  };
  const breakdown = fares(
    rule as Parameters<typeof fares>[0],
    path.metres,
    path.seconds,
    rule.multiplier,
    promo?.discount || 0,
    { unit: x.unit, perKm: x.per_km, extra: charges.night + charges.peak + charges.airport },
  );
  const id = uid(),
    rules = {
      ...rule,
      breakdown,
      charges,
      departure: departure?.toISOString() || null,
      promo: promo?.code || null,
      pickupPin: body.usePin === true,
    };
  const q = await one(
    d,
    "INSERT INTO quotes(id,customer,area,category,origin,destination,route,rules,fare,expires) VALUES ($1,$2,$9,$3,$4,$5,$6,$7,$8,now()+interval '5 minutes') RETURNING *",
    [id, customer, rule.category, a.id, b.id, j(path), j(rules), breakdown.total, a.area],
  );
  const near = await candidates(d, q, (await settings(d)).dispatch.radius);
  return { ...q, pickupSeconds: near[0]?.pickup.seconds ?? null, available: near.length };
}
async function candidates(
  d: DB,
  q: Row,
  radius = 75000,
): Promise<(Row & { pickup: Route; radial: number })[]> {
  const origin = lookup(q.origin)!.coord;
  const geo = process.env.DB_POSTGIS === '1';
  const drivers = await rows(
    d,
    availableSql +
      ' AND d.area=$1 AND v.categories ? $2' +
      (geo
        ? ' AND ST_DWithin(d.position,ST_SetSRID(ST_MakePoint($3,$4),4326)::geography,75000)'
        : ''),
    geo ? [q.area, q.category, origin[1], origin[0]] : [q.area, q.category],
  );
  return drivers
    .filter((x) => x.location && distance(x.location, origin) <= radius)
    .map((x) => ({ ...x, radial: distance(x.location, origin), pickup: route(x.location, origin) }))
    .filter((x) => x.pickup !== null)
    .map((x) => ({ ...x, pickup: x.pickup! }))
    .sort((a, b) => a.pickup.seconds - b.pickup.seconds);
}
export async function issue(d: DB, b: Row, manual?: string) {
  const q = await one(d, 'SELECT * FROM quotes WHERE id=$1', [b.quote]),
    cfg = (await settings(d)).dispatch;
  const prior = await rows(d, 'SELECT driver FROM offers WHERE booking=$1', [b.id]);
  let eligible = (await candidates(d, q, cfg.radius + b.round * cfg.expansion)).filter(
    (v) =>
      !prior.some((p) => p.driver === v.id) && v.radial <= cfg.radius + b.round * cfg.expansion,
  );
  if (manual) {
    eligible = (await candidates(d, q)).filter((v) => v.id === manual);
    ensure(eligible.length, 409, 'That driver is unavailable or ineligible.');
    await d.query('DELETE FROM offers WHERE booking=$1 AND driver=$2', [b.id, manual]);
  } else if (cfg.strategy === 'sequential') eligible = eligible.slice(0, 1);
  for (const v of eligible) {
    const money = split(q.fare, v.commission ?? q.rules.commission);
    await d.query(
      "INSERT INTO offers VALUES($1,$2,$3,'open',now()+$4*interval '1 second',$5,$6,$7,now())",
      [uid(), b.id, v.id, cfg.countdown, money.commission, money.earnings, j(v.pickup)],
    );
  }
  if (eligible.length) await event(d, b.id, null, 'offers_issued', { count: eligible.length });
  await d.query('UPDATE bookings SET round=round+1,updated=now() WHERE id=$1', [b.id]);
}
export async function book(d: DB, customer: string, body: Row) {
  const q = await one(d, 'SELECT *,expires>now() valid FROM quotes WHERE id=$1 AND customer=$2', [
    body.quote,
    customer,
  ]);
  ensure(q, 404, 'Quote not found.');
  const existing = await one(d, 'SELECT * FROM bookings WHERE quote=$1', [q.id]);
  if (existing) return existing;
  ensure(q.valid, 409, 'Your quote has expired. Get a new fare.');
  ensure(
    (await one(d, 'SELECT pickups FROM areas WHERE id=$1', [q.area]))?.pickups,
    409,
    'Pickup bookings are closed in this borough.',
  );
  const scheduled = body.scheduled ? new Date(body.scheduled) : null;
  ensure(!scheduled || Number.isFinite(+scheduled), 422, 'Choose a valid departure time.');
  ensure(
    (scheduled?.toISOString() || null) === (q.rules.departure || null),
    409,
    'Get a new quote for the selected departure time.',
  );
  ensure(
    !scheduled ||
      (Number.isFinite(+scheduled) &&
        +scheduled > Date.now() + 60000 &&
        +scheduled < Date.now() + 90 * 86400000),
    422,
    'Schedule between one minute and 90 days ahead.',
  );
  if (!scheduled)
    ensure(
      !(await one(
        d,
        "SELECT id FROM bookings WHERE customer=$1 AND status IN ('searching'," + activeSql + ')',
        [customer],
      )),
      409,
      'Finish or cancel your current booking first.',
    );
  const b = await one(
    d,
    'INSERT INTO bookings(id,customer,quote,status,scheduled,search_started,pin) VALUES($1,$2,$3,$4,$5,now(),$6) RETURNING *',
    [
      uid(),
      customer,
      q.id,
      scheduled ? 'scheduled' : 'searching',
      scheduled?.toISOString() || null,
      q.rules.pickupPin ? String((await import('node:crypto')).randomInt(1000, 10000)) : null,
    ],
  );
  await event(d, b.id, customer, 'requested');
  await event(d, b.id, null, b.status);
  if (!scheduled) await issue(d, b);
  return b;
}
export async function accept(d: DB, id: string, driver: string, actor = driver) {
  const offer = await one(
    d,
    "SELECT o.* FROM offers o JOIN bookings b ON b.id=o.booking WHERE o.id=$1 AND o.driver=$2 AND o.status='open' AND o.expires>now() AND b.status='searching' FOR UPDATE",
    [id, driver],
  );
  ensure(offer, 409, 'This offer is no longer available.');
  ensure(
    await one(d, availableSql + ' AND d.id=$1', [driver]),
    409,
    'Driver is no longer eligible.',
  );
  await d.query(
    "UPDATE bookings SET driver=$2,status='accepted',commission=$3,earnings=$4,pickup_route=$5,progress=0,updated=now() WHERE id=$1",
    [offer.booking, driver, offer.commission, offer.earnings, j(offer.pickup_route)],
  );
  await d.query(
    "UPDATE offers SET status=CASE WHEN id=$2 THEN 'accepted' ELSE 'withdrawn' END WHERE status='open' AND (booking=$1 OR driver=$3)",
    [offer.booking, id, driver],
  );
  await d.query('INSERT INTO assignments(booking,driver) VALUES($1,$2)', [offer.booking, driver]);
  await event(d, offer.booking, actor, 'accepted');
}
export async function advance(d: DB, b: Row, actor: string, step: string, pin?: string) {
  ensure(b.driver === actor, 403, 'Only the assigned driver can progress this journey.');
  ensure(
    workflow.indexOf(b.status) >= 0 && workflow[workflow.indexOf(b.status) + 1] === step,
    409,
    'This action is unavailable at this stage.',
  );
  if (step === 'collected' && b.pin) ensure(pin === b.pin, 422, 'Enter the passenger pickup PIN.');
  await d.query(
    "UPDATE bookings SET status=$2,updated=now(),progress=CASE WHEN $2 IN ('approaching','riding') THEN 0 ELSE progress END WHERE id=$1",
    [b.id, step],
  );
  if (['arrived', 'destination'].includes(step)) {
    const dr = await one(d, 'SELECT simulated FROM drivers WHERE id=$1', [actor]);
    if (dr.simulated) {
      const q = await one(d, 'SELECT origin,destination FROM quotes WHERE id=$1', [b.quote]);
      await record(d, b, lookup(step === 'arrived' ? q.origin : q.destination)!.coord, true);
    }
  }
  if (step === 'riding') {
    const dr = await one(d, 'SELECT simulated FROM drivers WHERE id=$1', [actor]);
    if (dr.simulated) {
      const q = await one(d, 'SELECT route FROM quotes WHERE id=$1', [b.quote]);
      await record(d, b, q.route.points[0], true);
    }
  }
  if (step === 'payment_due')
    await d.query('UPDATE assignments SET ended=now() WHERE booking=$1 AND ended IS NULL', [b.id]);
  await event(d, b.id, actor, step);
}
export async function cancel(d: DB, b: Row, actor: Row, noShow = false) {
  const passenger = b.customer === actor.id,
    driver = b.driver === actor.id,
    operator = ['admin', 'operations', 'dispatcher'].includes(actor.role);
  ensure(passenger || driver || operator, 403, 'Access denied.');
  ensure(
    ['scheduled', 'searching', 'accepted', 'approaching', 'arrived', 'waiting'].includes(b.status),
    409,
    'Cancellation is unavailable at this stage.',
  );
  if (noShow)
    ensure(driver && b.status === 'waiting', 409, 'Only a waiting driver can record a no-show.');
  const state = noShow
    ? 'no_show'
    : passenger
      ? 'cancelled'
      : driver
        ? 'driver_cancelled'
        : 'admin_cancelled';
  await d.query("UPDATE offers SET status='withdrawn' WHERE booking=$1 AND status='open'", [b.id]);
  await d.query('UPDATE assignments SET ended=now() WHERE booking=$1 AND ended IS NULL', [b.id]);
  await event(d, b.id, actor.id, state);
  if (driver && !noShow) {
    await d.query(
      "UPDATE bookings SET status='searching',driver=null,commission=null,earnings=null,pickup_route=null,progress=0,round=0,search_started=now(),updated=now() WHERE id=$1",
      [b.id],
    );
    await d.query("DELETE FROM offers WHERE booking=$1 AND status IN ('withdrawn','expired')", [
      b.id,
    ]);
    await issue(d, { ...b, round: 0 });
    await event(d, b.id, null, 'searching');
  } else
    await d.query('UPDATE bookings SET status=$2,updated=now(),share_hash=null WHERE id=$1', [
      b.id,
      state,
    ]);
}
async function record(d: DB, b: Row, coord: Coord, simulated: boolean, meta: Row = {}) {
  await d.query('UPDATE drivers SET location=$2,updated=now() WHERE id=$1', [b.driver, j(coord)]);
  await d.query(
    'INSERT INTO points(booking,driver,lat,lon,accuracy,speed,heading,simulated) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
    [
      b.id,
      b.driver,
      ...coord,
      meta.accuracy ?? null,
      meta.speed ?? null,
      meta.heading ?? null,
      simulated,
    ],
  );
}
export async function gps(d: DB, id: string, data: Row) {
  const driver = await one(d, 'SELECT * FROM drivers WHERE id=$1', [id]);
  ensure(driver?.online && !driver.simulated, 409, 'GPS is available for online device drivers.');
  const { lat, lon, accuracy } = data;
  ensure(
    [lat, lon, accuracy].every(Number.isFinite) &&
      lat >= 53.31 &&
      lat <= 53.7 &&
      lon >= -2.75 &&
      lon <= -1.89 &&
      accuracy >= 0 &&
      accuracy <= 100,
    422,
    'A recent accurate Greater Manchester location is required.',
  );
  ensure(
    Math.abs(Date.now() - Date.parse(data.at)) < 60000 &&
      (!driver.updated || Date.parse(data.at) > +new Date(driver.updated)),
    422,
    'Location is stale or out of order.',
  );
  const b = await one(
    d,
    'SELECT * FROM bookings WHERE driver=$1 AND status IN (' + activeSql + ')',
    [id],
  );
  if (b) await record(d, b, [lat, lon], false, data);
  else
    await d.query('UPDATE drivers SET location=$2,updated=now() WHERE id=$1', [id, j([lat, lon])]);
}
export async function tick(d: DB) {
  let changed = false;
  const cfg = (await settings(d)).dispatch;
  const remind = await rows(
    d,
    `INSERT INTO document_reminders SELECT driver,kind,expires FROM documents WHERE expires BETWEEN CURRENT_DATE AND CURRENT_DATE+30 ON CONFLICT DO NOTHING RETURNING driver,kind`,
  );
  for (const r of remind) {
    await d.query('INSERT INTO notices(owner,kind) VALUES($1,$2)', [
      r.driver,
      r.kind + '_expiry_approaching',
    ]);
    changed = true;
  }
  for (const b of await rows(
    d,
    "SELECT b.*,q.route,d.simulated FROM bookings b JOIN quotes q ON q.id=b.quote LEFT JOIN drivers d ON b.driver=d.id WHERE b.status IN ('scheduled','searching','approaching','riding') OR (b.auto_progress AND b.status IN ('accepted','arrived','waiting','collected','destination'))",
  )) {
    if (b.status === 'scheduled' && +new Date(b.scheduled) <= Date.now()) {
      const conflict = await one(
        d,
        "SELECT id FROM bookings WHERE customer=$1 AND status IN ('searching'," + activeSql + ')',
        [b.customer],
      );
      const state = conflict ? 'timeout' : 'searching';
      await d.query(
        'UPDATE bookings SET status=$2,search_started=now(),updated=now() WHERE id=$1',
        [b.id, state],
      );
      await event(d, b.id, null, state);
      if (!conflict) await issue(d, b);
      changed = true;
    } else if (b.status === 'searching') {
      if (Date.now() - +new Date(b.search_started) >= cfg.timeout * 1000) {
        const ever = await one(d, 'SELECT id FROM offers WHERE booking=$1 LIMIT 1', [b.id]);
        const state = ever ? 'timeout' : 'no_driver';
        await d.query("UPDATE offers SET status='expired' WHERE booking=$1 AND status='open'", [
          b.id,
        ]);
        await d.query('UPDATE bookings SET status=$2,updated=now() WHERE id=$1', [b.id, state]);
        await event(d, b.id, null, state);
        changed = true;
        continue;
      }
      const expired = await rows(
        d,
        "UPDATE offers SET status='expired' WHERE booking=$1 AND status='open' AND expires<=now() RETURNING id",
        [b.id],
      );
      if (expired.length) changed = true;
      if (
        Date.now() - +new Date(b.updated) > 3500 &&
        !(await one(d, "SELECT id FROM offers WHERE booking=$1 AND status='open'", [b.id]))
      ) {
        await issue(d, b);
        changed = true;
      }
    } else if (
      b.simulated &&
      b.auto_progress &&
      Date.now() - +new Date(b.updated) > 6000 &&
      (['accepted', 'arrived', 'collected', 'destination'].includes(b.status) ||
        (b.status === 'waiting' && !b.pin) ||
        (['approaching', 'riding'].includes(b.status) && b.progress >= 1))
    ) {
      await advance(d, b, b.driver, workflow[workflow.indexOf(b.status) + 1]);
      changed = true;
    } else if (b.simulated && ['riding', 'approaching'].includes(b.status) && b.progress < 1) {
      const r = b.status === 'riding' ? b.route : b.pickup_route;
      const frac = Math.min(1, b.progress + 4 / Math.max(20, r.seconds / 8));
      await record(d, b, interpolate(r, frac), true);
      await d.query('UPDATE bookings SET progress=$2 WHERE id=$1', [b.id, frac]);
      changed = true;
    }
  }
  return changed;
}
export async function pay(d: DB, b: Row, actor: string, body: Row) {
  ensure(b.customer === actor, 403, 'Only the passenger can pay.');
  ensure(
    typeof body.attempt === 'string' && body.attempt.length <= 100 && body.attempt.length > 0,
    422,
    'A payment attempt reference is required.',
  );
  const prev = await one(d, 'SELECT * FROM payments WHERE booking=$1 AND attempt=$2', [
    b.id,
    body.attempt,
  ]);
  if (prev) return prev;
  ensure(
    ['payment_due', 'payment_failed'].includes(b.status),
    409,
    'Payment is unavailable for this booking.',
  );
  const tip = body.tip ?? 0;
  ensure(
    Number.isInteger(tip) && tip >= 0 && tip <= 10000,
    422,
    'Tip must be between £0 and £100.',
  );
  const q = await one(d, 'SELECT fare FROM quotes WHERE id=$1', [b.quote]),
    success = body.outcome === 'success';
  ensure(success || body.outcome === 'fail', 422, 'Choose a simulation outcome.');
  await event(d, b.id, actor, 'payment_processing');
  const result = await one(
    d,
    'INSERT INTO payments(id,booking,attempt,status,amount) VALUES($1,$2,$3,$4,$5) RETURNING *',
    [uid(), b.id, body.attempt, success ? 'paid' : 'failed', q.fare + tip],
  );
  if (success) {
    for (const [account, amount] of [
      ['demo_clearing', -q.fare - tip],
      ['platform_commission', b.commission],
      ['driver_payable', b.earnings + tip],
    ])
      await d.query("INSERT INTO ledger(booking,account,kind,amount) VALUES($1,$2,'charge',$3)", [
        b.id,
        account,
        amount,
      ]);
    await event(d, b.id, actor, 'payment_successful');
    await event(d, b.id, null, 'earnings_recorded');
    await event(d, b.id, null, 'receipt_available');
  }
  await d.query('UPDATE bookings SET status=$2,tip=$3,updated=now(),share_hash=null WHERE id=$1', [
    b.id,
    success ? 'closed' : 'payment_failed',
    success ? tip : 0,
  ]);
  await event(d, b.id, null, success ? 'closed' : 'payment_failed');
  return result;
}
