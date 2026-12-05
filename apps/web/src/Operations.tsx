import React, { useState, useEffect } from 'react';
import {
  Activity,
  ArrowDownToLine,
  ArrowRight,
  CarFront,
  Check,
  Clock3,
  Coins,
  Download,
  MapPin,
  Radio,
  Route,
  UsersRound,
  Wallet,
} from 'lucide-react';
import { StreetMap } from './Map.tsx';
import { Modal } from './forms.tsx';
import { Insights } from './Insights.tsx';
import { Booking, PageIntro, type Common } from './Rides.tsx';
import { action, api, download, mi, mins, money, title, when, type Item } from './client.ts';
import { labels, operational, requiredDocs } from '../../../packages/domain.ts';
export function Metric({ name, v, I }: { name: string; v: any; I: any }) {
  return (
    <div className="metric">
      <I size={18} />
      <small>{name}</small>
      <strong>{v}</strong>
    </div>
  );
}
export function Driver({
  s,
  c,
  refresh,
  notify,
  inspect,
}: Common & { inspect: (id: string) => void }) {
  const [view, set] = useState('Dispatch'),
    [now, clock] = useState(Date.now()),
    [range, period] = useState('Week'),
    [busy, working] = useState(false);
  const d = s.driver,
    offers = s.offers || [],
    active = s.bookings.find((b: Item) => operational.includes(b.status));
  useEffect(() => {
    const timer = setInterval(() => clock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!d.online || d.simulated || !navigator.geolocation) return;
    let last = 0;
    const watch = navigator.geolocation.watchPosition(
      (p) => {
        if (Date.now() - last < 8000) return;
        last = Date.now();
        action('gps', {
          lat: p.coords.latitude,
          lon: p.coords.longitude,
          at: new Date(p.timestamp).toISOString(),
          accuracy: p.coords.accuracy,
          speed: p.coords.speed,
          heading: p.coords.heading,
        }).catch((e) => notify(e.message));
      },
      (e) => notify(e.message),
      { enableHighAccuracy: true, maximumAge: 5000 },
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, [d.online, d.simulated]);
  const run = async (n: string, p: Item) => {
    if (busy) return;
    working(true);
    try {
      await action(n, p);
      await refresh();
      if (n === 'accept') inspect(offers.find((o: Item) => o.id === p.offer).booking);
    } catch (e) {
      notify((e as Error).message);
    } finally {
      working(false);
    }
  };
  const day = new Date().toLocaleDateString('en-GB', { timeZone: 'Europe/London' });
  const today = (s.ledger || [])
    .filter(
      (l: Item) =>
        new Date(l.at).toLocaleDateString('en-GB', { timeZone: 'Europe/London' }) === day,
    )
    .reduce((n: number, l: Item) => n + l.amount, 0);
  const days = ({ Today: 1, Week: 7, Month: 30, Year: 365 } as Item)[range];
  const since = now - days * 86400000,
    records = s.bookings.filter((b: Item) => +new Date(b.created) >= since),
    ledger = s.ledger.filter((l: Item) => +new Date(l.at) >= since);
  return (
    <>
      <PageIntro eyebrow="Tameside driver" heading="Driver workspace">
        {d.simulated
          ? 'Demonstration vehicle with simulated GPS.'
          : 'Device location is used while you are online.'}
      </PageIntro>
      <div className="tabs">
        {['Dispatch', 'Earnings', 'Demand', 'Documents'].map((x) => (
          <button className={x === view ? 'sel' : ''} key={x} onClick={() => set(x)}>
            {x}
          </button>
        ))}
      </div>
      {view === 'Dispatch' && (
        <>
          <div className="metric-grid">
            <Metric name="Status" v={d.online ? 'Online' : 'Offline'} I={Radio} />
            <Metric name="Today’s earnings" v={money(today)} I={Wallet} />
            <Metric name="Incoming offers" v={offers.length} I={Route} />
          </div>
          <div className="book-layout">
            <div className="card padded">
              <div className="section-title">
                <h2>{s.user.name}</h2>
                <span className="state-pill">{title(d.approval)}</span>
              </div>
              <p>
                {d.make
                  ? d.colour + ' ' + d.make + ' ' + d.model + ' · ' + d.registration
                  : 'Submit vehicle details to get started.'}
              </p>
              <button
                className={d.online ? 'secondary full' : 'primary full'}
                disabled={busy}
                onClick={() => run('availability', { online: !d.online })}
              >
                {d.online ? 'Go offline' : 'Go online'}
              </button>
              <hr />
              {active ? (
                <>
                  <h3>Assigned journey</h3>
                  <p>
                    {active.originName} → {active.destinationName}
                  </p>
                  <button className="primary" onClick={() => inspect(active.id)}>
                    Open journey <ArrowRight size={16} />
                  </button>
                </>
              ) : (
                <h3>Incoming requests</h3>
              )}
              {!active && !offers.length && (
                <p>
                  {d.online
                    ? 'Waiting for an eligible passenger request.'
                    : 'Go online to receive nearby requests.'}
                </p>
              )}
              {offers.map((o: Item) => (
                <div className="offer" key={o.id}>
                  <span className="state-pill">
                    {Math.max(0, Math.ceil((+new Date(o.expires) - now) / 1000))}s remaining
                  </span>
                  <h3>
                    {o.originName ||
                      c.places.find((p: Item) => p.id === o.origin)?.name ||
                      o.origin}
                  </h3>
                  <p>
                    to{' '}
                    {o.destinationName ||
                      c.places.find((p: Item) => p.id === o.destination)?.name ||
                      o.destination}
                  </p>
                  <div className="kv">
                    <span>To pickup</span>
                    <b>
                      {mi(o.pickup_route.metres)} · {mins(o.pickup_route.seconds)}
                    </b>
                  </div>
                  <div className="kv">
                    <span>{title(o.category)} journey</span>
                    <b>
                      {mi(o.route.metres)} · {mins(o.route.seconds)}
                    </b>
                  </div>
                  <div className="kv">
                    <span>Passenger fare</span>
                    <b>{money(o.fare)}</b>
                  </div>
                  <div className="kv">
                    <span>Platform commission</span>
                    <b>{money(o.commission)}</b>
                  </div>
                  <div className="earnline">
                    You earn <b>{money(o.earnings)}</b>
                  </div>
                  <div className="buttons">
                    <button
                      className="primary"
                      disabled={busy || +new Date(o.expires) <= now}
                      onClick={() => run('accept', { offer: o.id })}
                    >
                      Accept job
                    </button>
                    <button className="secondary" onClick={() => run('decline', { offer: o.id })}>
                      Decline
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <StreetMap
              trip={active || offers[0]}
              fleet={s.fleet}
              area={!active && !offers.length}
              caption="Simulated availability"
            />
          </div>
        </>
      )}
      {view === 'Earnings' && (
        <>
          <div className="toolbar">
            <div className="seg">
              {['Today', 'Week', 'Month', 'Year'].map((x) => (
                <button key={x} className={range === x ? 'sel' : ''} onClick={() => period(x)}>
                  {x}
                </button>
              ))}
            </div>
            <button
              className="secondary"
              onClick={() => download('export?type=ledger', 'Driver-statement.csv')}
            >
              <Download size={15} /> Statement
            </button>
          </div>
          <div className="metric-grid">
            <Metric
              name="Net earnings"
              v={money(ledger.reduce((n: number, x: Item) => n + x.amount, 0))}
              I={Wallet}
            />
            <Metric
              name="Paid journeys"
              v={records.filter((b: Item) => b.status === 'closed').length}
              I={Route}
            />
            <Metric
              name="Demo payouts"
              v={money(
                s.payouts
                  .filter((p: Item) => +new Date(p.at) >= since)
                  .reduce((n: number, p: Item) => n + p.amount, 0),
              )}
              I={Coins}
            />
          </div>
          <section className="card padded">
            <h2>Journey earnings</h2>
            <BookingTable rows={records} inspect={inspect} />
          </section>
        </>
      )}
      {view === 'Demand' && (
        <>
          <p>Requests in the last seven days, grouped into cells with three or more bookings.</p>
          <StreetMap heat={s.demand} area fleet={s.fleet} caption="Aggregated demand" />
        </>
      )}
      {view === 'Documents' && (
        <section className="card padded">
          <h2>Driver verification</h2>
          <p>
            {d.authority} · {title(d.approval)}
          </p>
          {s.documents.map((doc: Item) => (
            <div className="kv" key={doc.kind}>
              <span>{title(doc.kind)}</span>
              <b>
                {String(doc.expires).slice(0, 10)} · {doc.verified ? 'Verified' : 'Pending'}
              </b>
            </div>
          ))}
          {!s.user.demo && (
            <details open={!d.make}>
              <summary>Submit demonstration application</summary>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const f = Object.fromEntries(new FormData(e.currentTarget));
                  await run('driver-application', {
                    ...f,
                    seats: Number(f.seats),
                    categories: ['standard'],
                    area: f.area,
                    documents: Object.fromEntries(
                      requiredDocs.map((k) => [k, { reference: f[k], expires: f[k + 'Date'] }]),
                    ),
                  });
                }}
              >
                <p>Use fictional vehicle and document references.</p>
                <div className="formgrid">
                  {['make', 'model', 'colour', 'registration', 'authority'].map((k) => (
                    <label key={k}>
                      {title(k)}
                      <input required name={k} />
                    </label>
                  ))}
                  <label>
                    Seats
                    <input type="number" required name="seats" min={1} max={8} defaultValue="4" />
                  </label>
                  <label>
                    Operating borough
                    <select name="area" defaultValue="tameside">
                      {c.areas.map((a: Item) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                {requiredDocs.map((k) => (
                  <div className="formgrid" key={k}>
                    <label>
                      {title(k)} reference
                      <input required name={k} />
                    </label>
                    <label>
                      Expiry
                      <input type="date" required name={k + 'Date'} />
                    </label>
                  </div>
                ))}
                <button className="primary">Submit for review</button>
              </form>
            </details>
          )}
        </section>
      )}
    </>
  );
}
function BookingTable({ rows, inspect }: { rows: Item[]; inspect: (id: string) => void }) {
  return !rows.length ? (
    <div className="empty">
      <Route size={24} />
      <h3>No matching journeys</h3>
    </div>
  ) : (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Journey</th>
            <th>Passenger</th>
            <th>Status</th>
            <th>Fare</th>
            <th>Driver earnings</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((b) => (
            <tr key={b.id}>
              <td>
                <b>
                  {b.originName} → {b.destinationName}
                </b>
                <small>{when(b.created)}</small>
              </td>
              <td>{b.passenger || 'Passenger'}</td>
              <td>
                <span className="state-pill">{labels[b.status]}</span>
              </td>
              <td>{money(b.fare)}</td>
              <td>{b.earnings == null ? '—' : money(b.earnings)}</td>
              <td>
                <button className="textlink" onClick={() => inspect(b.id)}>
                  View
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function Operations({
  s,
  c,
  refresh,
  notify,
  inspect,
}: Common & { inspect: (id: string) => void }) {
  const [view, set] = useState('Overview'),
    [detail, choose] = useState<Item | null>(null),
    [q, query] = useState(''),
    [status, filter] = useState(''),
    [category, setCat] = useState('standard'),
    [area, setArea] = useState('tameside'),
    [manual, create] = useState(''),
    [days, dateRange] = useState(0);
  const tabs = [
    'Overview',
    ...(s.analytics ? ['Analytics'] : []),
    ...(s.customers ? ['Bookings', 'Customers', 'Support'] : []),
    ...(s.drivers ? ['Drivers'] : []),
    ...(s.ledger ? ['Finance'] : []),
    ...(s.prices ? ['Pricing', 'Areas'] : []),
  ];
  const run = async (n: string, p: Item) => {
    try {
      await action(n, p);
      await refresh();
      notify('Changes saved.');
    } catch (e) {
      notify((e as Error).message);
    }
  };
  const filtered = s.bookings.filter(
    (b: Item) =>
      (!status || b.status === status) &&
      (!days || +new Date(b.created) > Date.now() - days * 86400000) &&
      [
        b.originName,
        b.destinationName,
        b.driver_name,
        b.passenger,
        b.category,
        b.rules.area,
        b.status,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q.toLowerCase()),
  );
  const price = s.prices?.find((x: Item) => x.area === area && x.category === category),
    cfg = s.config?.dispatch;
  const net = (k: string) =>
    (s.ledger || [])
      .filter((x: Item) => x.account === k)
      .reduce((n: number, x: Item) => n + x.amount, 0);
  if (manual)
    return (
      <>
        <button className="backlink" onClick={() => create('')}>
          ← Back to bookings
        </button>
        <Booking {...{ s, c, refresh, notify, inspect }} manual={manual} />
      </>
    );
  return (
    <>
      <PageIntro eyebrow="Greater Manchester" heading="Operations centre">
        Tameside launch operations, dispatch and demonstration accounts.
      </PageIntro>
      <div className="tabs">
        {tabs.map((x) => (
          <button className={x === view ? 'sel' : ''} onClick={() => set(x)} key={x}>
            {x}
          </button>
        ))}
      </div>
      {view === 'Overview' && (
        <>
          <div className="metric-grid four">
            <Metric name="Active journeys" v={s.metrics.active} I={Route} />
            <Metric name="Pending requests" v={s.metrics.searching} I={Clock3} />
            <Metric
              name="Online drivers"
              v={s.drivers ? s.drivers.filter((d: Item) => d.online).length : '—'}
              I={Radio}
            />
            <Metric name="Completed bookings" v={s.metrics.completed} I={Check} />
          </div>
          <StreetMap
            height="420px"
            area
            heat={s.demand}
            fleet={s.drivers?.filter((d: Item) => d.location && d.online) || []}
            caption="Tameside operations"
            select={(id) => {
              choose(s.drivers.find((d: Item) => d.id === id));
              set('Drivers');
            }}
          />
          <div className="card padded below">
            <h2>Latest bookings</h2>
            <BookingTable rows={s.bookings.slice(0, 8)} inspect={inspect} />
          </div>
        </>
      )}
      {view === 'Analytics' && <Insights s={s} />}
      {view === 'Bookings' && (
        <section className="card padded">
          <div className="toolbar">
            <h2>Bookings</h2>
            <button
              className="secondary"
              onClick={() =>
                download('export?type=bookings', 'Bookings.csv').catch((e) => notify(e.message))
              }
            >
              <Download size={15} /> Export CSV
            </button>
          </div>
          <div className="formgrid">
            <label>
              Search
              <input
                value={q}
                onChange={(e) => query(e.target.value)}
                placeholder="Place, driver, category or passenger"
              />
            </label>
            <label>
              Status
              <select value={status} onChange={(e) => filter(e.target.value)}>
                <option value="">All statuses</option>
                {Object.entries(labels).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Period
              <select value={days} onChange={(e) => dateRange(+e.target.value)}>
                <option value={0}>All dates</option>
                <option value={1}>Last 24 hours</option>
                <option value={7}>Last seven days</option>
                <option value={30}>Last 30 days</option>
              </select>
            </label>
          </div>
          <BookingTable rows={filtered} inspect={inspect} />
          {s.user.role !== 'support' && (
            <label>
              Create a manual booking
              <select value="" onChange={(e) => create(e.target.value)}>
                <option value="">Choose passenger</option>
                {s.customers
                  .filter((x: Item) => x.active)
                  .map((x: Item) => (
                    <option value={x.id} key={x.id}>
                      {x.name}
                    </option>
                  ))}
              </select>
            </label>
          )}
        </section>
      )}
      {view === 'Drivers' && (
        <div className="card padded">
          <h2>Driver register</h2>
          {s.drivers.map((d: Item) => (
            <button className="listrow" key={d.id} onClick={() => choose(d)}>
              <span>
                <b>{d.name}</b>
                <small>
                  {d.make} {d.model} · {d.registration || 'Awaiting vehicle'}
                </small>
              </span>
              <span className="state-pill">
                {d.approval} · {d.online ? 'online' : 'offline'}
              </span>
            </button>
          ))}
        </div>
      )}
      {view === 'Customers' && (
        <div className="card padded">
          <h2>Passenger register</h2>
          {s.customers.map((u: Item) => (
            <button
              className="listrow"
              key={u.id}
              onClick={() => {
                query(u.name);
                set('Bookings');
              }}
            >
              <b>{u.name}</b>
              <span>{u.rides} journeys</span>
            </button>
          ))}
        </div>
      )}
      {view === 'Support' && (
        <div className="card padded">
          <h2>Support requests</h2>
          {!s.tickets.length && <p>No support requests.</p>}
          {s.tickets.map((x: Item) => (
            <div className="kv" key={x.id}>
              <span>
                <b>{x.name}</b>
                <small>{x.body}</small>
              </span>
              {x.status === 'open' ? (
                <button className="secondary" onClick={() => run('resolve-ticket', { id: x.id })}>
                  Resolve
                </button>
              ) : (
                <span>{x.status}</span>
              )}
            </div>
          ))}
        </div>
      )}
      {view === 'Finance' && (
        <>
          <div className="metric-grid">
            <Metric name="Net demo collections" v={money(-net('demo_clearing'))} I={Wallet} />
            <Metric
              name="Commission after refunds"
              v={money(net('platform_commission'))}
              I={Coins}
            />
            <Metric
              name="Driver payable less payouts"
              v={money(
                net('driver_payable') - s.payouts.reduce((n: number, p: Item) => n + p.amount, 0),
              )}
              I={CarFront}
            />
          </div>
          <div className="card padded">
            <div className="toolbar">
              <h2>Transaction ledger</h2>
              <button
                className="secondary"
                onClick={() => download('export?type=ledger', 'Ledger.csv')}
              >
                <ArrowDownToLine size={15} /> Export ledger
              </button>
            </div>
            {!s.ledger.length && <p>No payment entries yet.</p>}
            {s.ledger.slice(0, 100).map((l: Item) => (
              <button className="listrow" key={l.id} onClick={() => inspect(l.booking)}>
                <span>
                  {title(l.account)}
                  <small>
                    {title(l.kind)} · {when(l.at)}
                  </small>
                </span>
                <b>{money(l.amount)}</b>
              </button>
            ))}
            <hr />
            <h3>Refund requests</h3>
            {s.refunds
              .filter((r: Item) => r.status === 'requested')
              .map((r: Item) => (
                <button className="listrow" key={r.id} onClick={() => inspect(r.booking)}>
                  {r.reason}
                  <ArrowRight size={16} />
                </button>
              ))}
            <label>
              Record a demo payout
              <select value="" onChange={(e) => run('payout', { driver: e.target.value })}>
                <option value="">Choose driver</option>
                {s.drivers.map((x: Item) => (
                  <option value={x.id} key={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </>
      )}
      {view === 'Pricing' && price && (
        <div className="split">
          <div className="card padded">
            <h2>Fare rules</h2>
            <div className="formgrid">
              <label>
                Borough
                <select value={area} onChange={(e) => setArea(e.target.value)}>
                  {c.areas.map((a: Item) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Vehicle
                <select value={category} onChange={(e) => setCat(e.target.value)}>
                  {c.categories.map((x: Item) => (
                    <option value={x.id} key={x.id}>
                      {x.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <form
              key={area + category + price.effective}
              onSubmit={(e) => {
                e.preventDefault();
                const f = Object.fromEntries(new FormData(e.currentTarget));
                run('price', {
                  area,
                  category,
                  ...Object.fromEntries(
                    Object.entries(f).map(([k, v]) => [k, Math.round(Number(v) * 100)]),
                  ),
                });
              }}
            >
              <div className="formgrid">
                {[
                  ['base', 'Base (£)'],
                  ['minimum', 'Minimum (£)'],
                  ['per_mile', 'Per mile (£)'],
                  ['per_minute', 'Per minute (£)'],
                  ['fee', 'Booking fee (£)'],
                  ['commission', 'Commission (%)'],
                ].map(([key, label]) => (
                  <label key={key}>
                    {label}
                    <input
                      type="number"
                      name={key}
                      required
                      step=".01"
                      min={key === 'commission' ? 10 : 0}
                      max={key === 'commission' ? 15 : 1000}
                      defaultValue={price[key] / 100}
                    />
                  </label>
                ))}
              </div>
              <button className="primary">Save fare rules</button>
            </form>
            <details>
              <summary>Distance unit and supplementary charges</summary>
              <form
                key={price.effective}
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = Object.fromEntries(new FormData(e.currentTarget));
                  run('price-extras', {
                    area,
                    category,
                    ...Object.fromEntries(
                      ['per_km', 'peak', 'night', 'airport'].map((k) => [
                        k,
                        Math.round(Number(f[k]) * 100),
                      ]),
                    ),
                    unit: f.unit,
                  });
                }}
              >
                <label>
                  Charge distance in
                  <select name="unit" defaultValue={price.extras.unit}>
                    <option value="mile">Miles</option>
                    <option value="km">Kilometres</option>
                  </select>
                </label>
                {[
                  ['per_km', 'Per kilometre'],
                  ['night', 'Night, 22:00–06:00'],
                  ['peak', 'Weekday peak, 07:00–10:00 and 16:00–19:00'],
                  ['airport', 'Manchester Airport station'],
                ].map(([k, label]) => (
                  <label key={k}>
                    {label} (£)
                    <input
                      name={k}
                      type="number"
                      required
                      min="0"
                      step=".01"
                      defaultValue={price.extras[k] / 100}
                    />
                  </label>
                ))}
                <button className="secondary">Save supplementary rules</button>
              </form>
            </details>
          </div>
          <div className="card padded">
            <h2>Dispatch settings</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = Object.fromEntries(new FormData(e.currentTarget));
                run('dispatch', {
                  ...Object.fromEntries(Object.entries(f).map(([k, v]) => [k, Number(v)])),
                  strategy: f.strategy,
                });
              }}
            >
              <label>
                Offer strategy
                <select defaultValue={cfg.strategy} name="strategy">
                  <option value="broadcast">Broadcast</option>
                  <option value="sequential">Sequential</option>
                </select>
              </label>
              {[
                ['radius', 'Initial radius (m)'],
                ['expansion', 'Radius expansion (m)'],
                ['countdown', 'Offer countdown (s)'],
                ['timeout', 'Booking timeout (s)'],
              ].map(([k, label]) => (
                <label key={k}>
                  {label}
                  <input name={k} type="number" required defaultValue={cfg[k]} />
                </label>
              ))}
              <button className="primary">Update dispatch</button>
            </form>
          </div>
        </div>
      )}
      {view === 'Areas' && (
        <div className="split">
          <div className="card padded">
            <h2>Operating boroughs</h2>
            <p>
              All ten boroughs accept destinations. Enable a borough to allow pickups with eligible
              local drivers.
            </p>
            {c.areas.map((a: Item) => (
              <label className="switchrow" key={a.id}>
                <b>{a.name}</b>
                <input
                  type="checkbox"
                  checked={a.pickups}
                  onChange={(e) => run('area', { area: a.id, enabled: e.target.checked })}
                />
              </label>
            ))}
          </div>
          <StreetMap area caption="Greater Manchester boundaries" />
        </div>
      )}
      {detail && view === 'Drivers' && (
        <Modal name={detail.name} close={() => choose(null)}>
          <p>
            {detail.make} {detail.model} · {title(detail.area)}
          </p>
          {s.documents
            ?.filter((d: Item) => d.driver === detail.id)
            .map((d: Item) => (
              <label className="switchrow" key={d.kind}>
                <span>
                  {title(d.kind)}
                  <small>Expires {String(d.expires).slice(0, 10)}</small>
                </span>
                <input
                  type="checkbox"
                  checked={d.verified}
                  onChange={(e) =>
                    run('verify', { driver: detail.id, kind: d.kind, verified: e.target.checked })
                  }
                />
              </label>
            ))}
          {s.documents && (
            <label>
              Account decision
              <select
                value={s.drivers.find((x: Item) => x.id === detail.id).approval}
                onChange={(e) =>
                  run('driver-status', { driver: detail.id, status: e.target.value })
                }
              >
                {['pending', 'approved', 'rejected', 'suspended'].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          )}
          {s.prices && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const v = new FormData(e.currentTarget).get('rate');
                run('driver-commission', {
                  driver: detail.id,
                  rate: v ? Math.round(Number(v) * 100) : null,
                });
              }}
            >
              <label>
                Agreed driver commission (%)
                <input
                  name="rate"
                  placeholder="Use borough rate"
                  type="number"
                  min={10}
                  max={15}
                  step=".01"
                  defaultValue={detail.commission ? detail.commission / 100 : ''}
                />
              </label>
              <button className="secondary">Save agreement</button>
            </form>
          )}
        </Modal>
      )}
    </>
  );
}
