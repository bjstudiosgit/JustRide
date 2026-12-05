import { analytics, demand } from './analytics.ts';
import { db, rows, one, type Row, type DB } from './db.ts';
import { settings } from './seed.ts';
import { activeSql, availableSql, validDriver, ensure } from './engine.ts';
import { adminPerms, operational, money, labels } from '../packages/domain.ts';
import { lookup, places, distance } from './routing.ts';
export const perm = (u: Row, p: string) => adminPerms[u.role]?.includes(p) ?? false;
export async function catalog() {
  return {
    places: places.slice(0, 22),
    categories: await rows(db, 'SELECT * FROM categories ORDER BY multiplier,name'),
    brand: (await settings()).brand,
    areas: await rows(db, 'SELECT id,name,pickups FROM areas ORDER BY name'),
    demo: true,
  };
}
export const bookSelect =
  `SELECT b.id,b.customer,b.driver,b.status,b.scheduled,b.created,b.updated,b.commission,b.earnings,b.progress,b.auto_progress,b.tip,b.pickup_route,b.pin,
 q.origin,q.destination,q.route,q.rules,q.fare,q.category,u.name AS passenger,dr.name AS driver_name,v.make,v.model,v.colour,v.registration,
 CASE WHEN b.status IN (` +
  activeSql +
  `) THEN d.location END AS location,d.simulated,
 (SELECT avg(r.stars)::float FROM ratings r JOIN bookings t ON t.id=r.booking WHERE t.driver=b.driver) AS driver_rating,
 (SELECT row_to_json(r) FROM ratings r WHERE r.booking=b.id) AS rating,
 (SELECT status FROM refunds WHERE booking=b.id) AS refund_status
 FROM bookings b JOIN quotes q ON b.quote=q.id JOIN users u ON b.customer=u.id LEFT JOIN users dr ON b.driver=dr.id LEFT JOIN vehicles v ON b.driver=v.driver LEFT JOIN drivers d ON b.driver=d.id`;
export function present(b: Row, u: Row): Row {
  const { pin, ...result } = b;
  if (u.role === 'driver') {
    delete result.customer;
  }
  if (u.role === 'finance') {
    delete result.location;
    delete result.pickup_route;
    result.route = { metres: result.route.metres, seconds: result.route.seconds, points: [] };
    delete result.passenger;
  }
  if (u.role === 'customer') {
    delete result.rules.commission;
    delete result.earnings;
    delete result.commission;
  }
  return {
    ...result,
    ...(u.id === b.customer ? { pin } : {}),
    pinRequired: Boolean(pin),
    originName: lookup(b.origin)?.name,
    destinationName: lookup(b.destination)?.name,
  };
}
export async function state(u: Row) {
  const customer = u.role === 'customer',
    driver = u.role === 'driver',
    ops = perm(u, 'ops'),
    fin = perm(u, 'finance'),
    compliance = perm(u, 'compliance'),
    support = perm(u, 'support');
  const mine = customer ? ' WHERE b.customer=$1' : driver ? ' WHERE b.driver=$1' : '';
  const bookings =
    customer || driver || ops || support || fin
      ? (
          await rows(
            db,
            bookSelect + mine + ' ORDER BY b.created DESC LIMIT 250',
            mine ? [u.id] : [],
          )
        ).map((b) => present(b, u))
      : [];
  const result: Row = {
    user: { id: u.id, name: u.name, role: u.role, demo: u.demo, preferences: u.preferences },
    bookings,
    notifications: await rows(
      db,
      'SELECT kind,booking,at FROM notices WHERE owner=$1 ORDER BY id DESC LIMIT 35',
      [u.id],
    ),
  };
  if (customer) {
    result.saved = await rows(db, 'SELECT * FROM addresses WHERE owner=$1 ORDER BY label', [u.id]);
  }
  if (customer || ops || driver) {
    const available = await rows(db, availableSql);
    result.fleet = available.map((d, i) => ({
      id: ops ? d.id : 'near-' + i,
      name: ops ? d.name : 'Available vehicle',
      location: d.location?.map((x: number) => Number(x.toFixed(3))),
      status: 'available',
    }));
  }
  if (driver || ops) result.demand = await demand();
  if (ops || fin) result.analytics = await analytics();
  if (driver) {
    result.driver = await one(
      db,
      'SELECT d.*,v.make,v.model,v.colour,v.registration,v.seats,v.categories,v.accessible FROM drivers d LEFT JOIN vehicles v ON v.driver=d.id WHERE d.id=$1',
      [u.id],
    );
    result.documents = await rows(
      db,
      'SELECT kind,expires,verified,reference FROM documents WHERE driver=$1',
      [u.id],
    );
    result.offers = await rows(
      db,
      "SELECT o.*,q.origin,q.destination,q.fare,q.category,q.route FROM offers o JOIN bookings b ON b.id=o.booking JOIN quotes q ON q.id=b.quote WHERE o.driver=$1 AND o.status='open' AND o.expires>now() AND b.status='searching' ORDER BY o.created",
      [u.id],
    );
    if (result.offers.length && !(await one(db, availableSql + ' AND d.id=$1', [u.id])))
      result.offers = [];
    result.offers = result.offers.map((o: Row) => ({
      ...o,
      originName: lookup(o.origin)?.name,
      destinationName: lookup(o.destination)?.name,
    }));
    result.ledger = await rows(
      db,
      "SELECT l.* FROM ledger l JOIN bookings b ON b.id=l.booking WHERE b.driver=$1 AND l.account='driver_payable' ORDER BY l.at DESC",
      [u.id],
    );
    result.payouts = await rows(db, 'SELECT * FROM payouts WHERE driver=$1 ORDER BY at DESC', [
      u.id,
    ]);
    result.hours = await rows(
      db,
      'SELECT started,ended FROM availability WHERE driver=$1 ORDER BY started DESC',
      [u.id],
    );
    result.performance = await one(
      db,
      "SELECT count(*) FILTER (WHERE status='accepted')::int accepted, count(*) FILTER (WHERE status='declined')::int declined FROM offers WHERE driver=$1",
      [u.id],
    );
  }
  if (ops || compliance || fin) {
    result.drivers = await rows(
      db,
      'SELECT d.id,u.name,d.approval,d.online,d.simulated,d.area,d.commission,v.make,v.model,v.registration,v.seats,v.categories,' +
        (ops ? 'd.location' : 'null AS location') +
        ' FROM drivers d JOIN users u ON u.id=d.id LEFT JOIN vehicles v ON v.driver=d.id ORDER BY u.name',
    );
    if (compliance) result.documents = await rows(db, 'SELECT * FROM documents ORDER BY expires');
  }
  if (fin) {
    result.ledger = await rows(db, 'SELECT * FROM ledger ORDER BY id DESC');
    result.refunds = await rows(db, 'SELECT * FROM refunds ORDER BY at DESC');
    result.payouts = await rows(
      db,
      'SELECT p.*,u.name FROM payouts p JOIN users u ON u.id=p.driver ORDER BY at DESC',
    );
  }
  if (perm(u, 'pricing')) {
    result.prices = await rows(db, 'SELECT * FROM pricing ORDER BY category');
    result.config = await settings();
  }
  if (ops || support) {
    result.customers = await rows(
      db,
      "SELECT u.id,u.name,u.active,count(b.id)::int rides FROM users u LEFT JOIN bookings b ON b.customer=u.id WHERE u.role='customer' GROUP BY u.id ORDER BY u.name",
    );
    result.tickets = await rows(
      db,
      'SELECT t.*,u.name FROM tickets t JOIN users u ON u.id=t.owner ORDER BY at DESC',
    );
  }
  if (ops && result.drivers) {
    for (const dr of result.drivers) {
      const active = bookings.find(
        (b: Row) => b.driver === dr.id && operational.includes(b.status),
      );
      dr.status = !dr.online ? 'offline' : active?.status || 'available';
    }
  }
  if (!customer && !driver) {
    result.metrics = await one(
      db,
      `SELECT count(*)::int total,count(*) FILTER(WHERE status='closed')::int completed,count(*) FILTER(WHERE status IN ('cancelled','driver_cancelled','admin_cancelled','no_show'))::int cancelled,count(*) FILTER(WHERE status='searching')::int searching,count(*) FILTER(WHERE status IN (` +
        activeSql +
        `))::int active FROM bookings`,
    );
  }
  return result;
}
export function allowedBooking(b: Row, u: Row) {
  return (
    b.customer === u.id ||
    b.driver === u.id ||
    perm(u, 'ops') ||
    perm(u, 'support') ||
    perm(u, 'finance')
  );
}
export async function detail(d: DB, id: string, u: Row) {
  const b = await one(d, bookSelect + ' WHERE b.id=$1', [id]);
  ensure(b && allowedBooking(b, u), 404, 'Journey not found.');
  const events = await rows(d, 'SELECT kind,at,detail FROM events WHERE booking=$1 ORDER BY id', [
    id,
  ]);
  const points =
    u.role === 'finance'
      ? []
      : await rows(
          d,
          'SELECT lat,lon,at,accuracy,simulated FROM points WHERE booking=$1 ORDER BY id',
          [id],
        );
  const start = events.find((e) => e.kind === 'riding'),
    end = events.find((e) => e.kind === 'destination'),
    pickup = events.find((e) => e.kind === 'arrived'),
    collected = events.find((e) => e.kind === 'collected');
  const travel = points.filter(
    (p) =>
      start &&
      +new Date(p.at) >= +new Date(start.at) &&
      (!end || +new Date(p.at) <= +new Date(end.at)),
  );
  const met = travel.reduce(
    (n, p, i) => (i ? n + distance([p.lat, p.lon], [travel[i - 1].lat, travel[i - 1].lon]) : 0),
    0,
  );
  const messages =
    u.id === b.customer || u.id === b.driver || perm(u, 'support')
      ? await rows(
          d,
          'SELECT m.id,m.body,m.at,u.name FROM messages m JOIN users u ON u.id=m.author WHERE booking=$1 ORDER BY m.id',
          [id],
        )
      : [];
  return {
    ...present(b, u),
    events,
    points,
    messages,
    recordedMetres: Math.round(met),
    durationSeconds:
      start && end ? Math.round((+new Date(end.at) - +new Date(start.at)) / 1000) : null,
    waitingSeconds:
      pickup && collected
        ? Math.round((+new Date(collected.at) - +new Date(pickup.at)) / 1000)
        : null,
  };
}
export function receipt(b: Row, brand: string) {
  ensure(['closed', 'refunded'].includes(b.status), 409, 'A receipt is available after payment.');
  return [
    brand + ' • Demonstration receipt',
    'Journey ' + b.id,
    'Date ' +
      new Date(b.created).toLocaleString('en-GB', { timeZone: 'Europe/London' }) +
      ' UK time',
    b.originName + ' → ' + b.destinationName,
    'Driver ' + b.driver_name,
    'Vehicle ' + [b.colour, b.make, b.model, b.registration].join(' '),
    'Quoted road distance ' + (b.route.metres / 1609.344).toFixed(2) + ' mi',
    'Recorded distance ' + b.recordedMetres + ' m',
    'Recorded journey time ' + (b.durationSeconds ?? 0) + ' seconds',
    'Agreed fare ' + money(b.fare),
    'Tip ' + money(b.tip),
    'Total ' + money(b.fare + b.tip),
    'Payment status ' + labels[b.status],
    'Demonstration provider • No money moved.',
  ].join('\n');
}
