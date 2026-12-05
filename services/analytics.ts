import { db, one, rows, type Row } from './db.ts';
import { lookup } from './routing.ts';
export async function analytics() {
  const totals = await one(
    db,
    `SELECT count(*)::int booked,count(*) FILTER(WHERE b.status IN ('closed','refunded'))::int completed,
 count(*) FILTER(WHERE b.status IN ('cancelled','admin_cancelled','no_show'))::int cancelled,
 count(DISTINCT b.customer)::int riders,COALESCE(avg(q.fare),0)::int mean_fare, COALESCE(avg((q.route->>'metres')::numeric),0)::int mean_metres,
 COALESCE(sum(q.fare) FILTER(WHERE b.status IN ('closed','refunded')),0)::bigint gross_fares,
 COALESCE(sum(b.tip) FILTER(WHERE b.status='closed'),0)::bigint tips,
 (SELECT avg(stars)::float FROM ratings) avg_rating FROM bookings b JOIN quotes q ON q.id=b.quote`,
  );
  const acquired = await one(
    db,
    `SELECT count(*)::int customers,count(*) FILTER(WHERE rides>0)::int booked,count(*) FILTER(WHERE rides>1)::int repeated FROM
 (SELECT u.id,count(b.id) FILTER(WHERE b.status IN ('closed','refunded')) AS rides FROM users u LEFT JOIN bookings b ON b.customer=u.id WHERE u.role='customer' GROUP BY u.id) t`,
  );
  const offers = await one(
    db,
    `SELECT count(*)::int issued,count(*) FILTER(WHERE status='accepted')::int accepted,count(*) FILTER(WHERE status='declined')::int declined FROM offers`,
  );
  const pickup = await one(
    db,
    `SELECT avg(extract(epoch FROM (arrival-a.started)))::int seconds FROM assignments a CROSS JOIN LATERAL
 (SELECT min(e.at) arrival FROM events e WHERE e.booking=a.booking AND e.kind='arrived' AND e.at>=a.started AND (a.ended IS NULL OR e.at<=a.ended)) t`,
  );
  const days = await rows(
    db,
    `SELECT (b.created AT TIME ZONE 'Europe/London')::date::text AS "day",count(*)::int journeys,
 COALESCE(sum(q.fare) FILTER(WHERE b.status IN ('closed','refunded')),0)::bigint gross,
 COALESCE(sum(b.commission) FILTER(WHERE b.status='closed'),0)::bigint commission FROM bookings b JOIN quotes q ON q.id=b.quote GROUP BY 1 ORDER BY 1 DESC LIMIT 60`,
  );
  const hours = await rows(
    db,
    "SELECT extract(hour FROM created AT TIME ZONE 'Europe/London')::int AS hour,count(*)::int journeys FROM bookings GROUP BY 1 ORDER BY 1",
  );
  const areas = await rows(
    db,
    'SELECT q.area,count(*)::int journeys FROM bookings b JOIN quotes q ON q.id=b.quote GROUP BY q.area ORDER BY journeys DESC',
  );
  return { totals, acquired, offers, pickup, days, hours, areas };
}
export async function demand() {
  // Suppress sparse cells. Group request origins before publishing them to drivers.
  const bookings = await rows(
    db,
    "SELECT q.origin,b.status,count(*)::int n FROM bookings b JOIN quotes q ON q.id=b.quote WHERE b.created>now()-interval '7 days' GROUP BY q.origin,b.status",
  );
  const cells = new Map<string, Row>();
  for (const x of bookings) {
    const p = lookup(x.origin);
    if (!p) continue;
    const y = Math.floor(p.coord[0] * 100) / 100 + 0.005,
      z = Math.floor(p.coord[1] * 100) / 100 + 0.005,
      key = y + '/' + z;
    const cell = cells.get(key) || { location: [y, z], requests: 0, pending: 0 };
    cell.requests += x.n;
    if (x.status === 'searching') cell.pending += x.n;
    cells.set(key, cell);
  }
  return Array.from(cells.values()).filter((x) => x.requests >= 3);
}
