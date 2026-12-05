import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  CalendarClock,
  CarFront,
  ChevronDown,
  Clock3,
  Crosshair,
  Download,
  History,
  MapPin,
  Navigation,
  Route as RouteIcon,
  ShieldCheck,
  SlidersHorizontal,
  Star,
  UsersRound,
  Wallet,
  BookmarkPlus,
  Check,
  CircleHelp,
  ArrowUpRight,
  Route,
  ReceiptText,
  Leaf,
} from 'lucide-react';
import { StreetMap } from './Map.tsx';
import { Modal, PlaceField } from './forms.tsx';
import {
  action,
  api,
  attemptId,
  download,
  mi,
  mins,
  money,
  title,
  when,
  type Item,
  type Place,
} from './client.ts';
import { labels, operational, workflow } from '../../../packages/domain.ts';
export type Common = {
  s: Item;
  c: Item;
  refresh: () => Promise<void>;
  notify: (m: string) => void;
};
export function PageIntro({
  eyebrow,
  heading,
  children,
}: {
  eyebrow: string;
  heading: string;
  children?: React.ReactNode;
}) {
  return (
    <header className="pageintro">
      <div className="eyebrow">
        <span className="short-line" />
        {eyebrow}
      </div>
      <h1>{heading}</h1>
      {children && <p>{children}</p>}
    </header>
  );
}
export const current = (b: Item) =>
  ['searching', ...operational, 'payment_due', 'payment_failed'].includes(b.status);
export function Booking({
  s,
  c,
  refresh,
  notify,
  initial,
  inspect,
  manual,
}: { initial?: Item; inspect: (id: string) => void; manual?: string } & Common) {
  const [origin, from] = useState<Place>(initial?.a || c.places[0]),
    [dest, to] = useState<Place>(initial?.b || c.places[1]),
    [category, vehicle] = useState(initial?.category || 'standard'),
    [q, quote] = useState<Item | null>(null),
    [err, error] = useState(''),
    [busy, working] = useState(false),
    [modal, show] = useState(''),
    [schedule, setTime] = useState(''),
    [whenType, setType] = useState('now'),
    [pin, setPin] = useState(false),
    [promo, setPromo] = useState(''),
    [version, recalc] = useState(0);
  const chosen = c.categories.find((k: Item) => k.id === category);
  useEffect(() => {
    let alive = true;
    quote(null);
    error('');
    const timer = setTimeout(
      () =>
        action('quote', {
          origin: origin.id,
          destination: dest.id,
          category,
          promo,
          usePin: pin,
          customer: manual,
          scheduled: whenType === 'later' && schedule ? new Date(schedule).toISOString() : null,
        })
          .then((v) => {
            if (alive) quote(v);
          })
          .catch((e) => {
            if (alive) error(e.message);
          }),
      130,
    );
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [origin.id, dest.id, category, promo, pin, version, manual, whenType, schedule]);
  useEffect(() => {
    if (!q) return;
    const t = setTimeout(
      () => recalc((v) => v + 1),
      Math.max(1, +new Date(q.expires) - Date.now()),
    );
    return () => clearTimeout(t);
  }, [q?.id]);
  const run = async () => {
    if (!q || busy) return;
    working(true);
    try {
      const v = await action('book', {
        quote: q.id,
        scheduled: whenType === 'later' && schedule ? new Date(schedule).toISOString() : null,
        customer: manual,
      });
      await refresh();
      inspect(v.id);
    } catch (e) {
      error((e as Error).message);
    } finally {
      working(false);
    }
  };
  async function locate() {
    try {
      const pos = await new Promise<GeolocationPosition>((ok, fail) =>
        navigator.geolocation.getCurrentPosition(ok, fail, { timeout: 7000 }),
      );
      const res = await api('places?lat=' + pos.coords.latitude + '&lon=' + pos.coords.longitude);
      if (!res[0] || !c.areas.find((a: Item) => a.id === res[0].area)?.pickups)
        throw Error('Your location is outside an enabled pickup area.');
      from(res[0]);
    } catch (e) {
      notify((e as Error).message);
    }
  }
  return (
    <>
      {manual ? (
        <PageIntro eyebrow="Tameside · Greater Manchester" heading="Create a booking">
          Choose the passenger’s stops and check their fare.
        </PageIntro>
      ) : (
        <header className="booking-hero">
          <div
            className="hero-photo"
            role="img"
            aria-label="Silver JUST RIDE estate car with red and black livery"
          />
          <div className="hero-panel">
            <div className="eyebrow">
              <span className="short-line" /> Tameside · Greater Manchester
            </div>
            <h1>Book a ride</h1>
            <p>Better fares. Fairer earnings.</p>
            <div className="service-line">Private Hire · Airport Transfers · Executive</div>
          </div>
        </header>
      )}
      {!manual && s.bookings.filter(current).length > 0 && (
        <div className="active-strip">
          <span>
            <i className="light" /> You have a current journey
          </span>
          <button onClick={() => inspect(s.bookings.find(current).id)}>
            View journey <ArrowRight size={15} />
          </button>
        </div>
      )}
      <div className="book-layout">
        <div className="book-panel card">
          <div className="section-title">
            <span className="iconbox">
              <Navigation size={19} />
            </span>
            <h2>Your journey</h2>
            <button
              className="icon ghost"
              title="Use my location"
              aria-label="Use my location"
              onClick={locate}
            >
              <Crosshair size={17} />
            </button>
          </div>
          <div className="stops">
            <PlaceField
              customer={manual}
              label="Pickup"
              mark="A"
              p={origin}
              onPick={from}
              enabled={c.areas.filter((v: Item) => v.pickups).map((v: Item) => v.id)}
            />
            <PlaceField customer={manual} label="Destination" mark="B" p={dest} onPick={to} />
          </div>
          <div className="timing">
            <button className="chip" onClick={() => show('time')}>
              <Clock3 size={15} />
              {whenType === 'now' ? 'Leave now' : schedule ? when(schedule) : 'Schedule'}
              <ChevronDown size={13} />
            </button>
            <button
              className="icon subtle"
              onClick={() => show('options')}
              aria-label="Journey preferences"
            >
              <SlidersHorizontal size={16} />
            </button>
          </div>
          <hr />
          <div className="section-title">
            <h3>Ride option</h3>
            <button className="textlink" onClick={() => show('vehicle')}>
              Change <ChevronDown size={15} />
            </button>
          </div>
          <button className="vehicle-card" onClick={() => show('vehicle')}>
            <span className="vehicle-glyph">
              {category === 'electric' ? (
                <Leaf size={28} />
              ) : (
                <CarFront size={31} strokeWidth={1.6} />
              )}
            </span>
            <span>
              <strong>{chosen.name}</strong>
              <small>
                <UsersRound size={12} /> Up to {chosen.seats} passengers
              </small>
            </span>
            <span className="checked">
              <Check size={13} />
            </span>
          </button>
          <div className="fare-row">
            <div>
              <small>Upfront fare</small>
              <strong>{q ? money(q.fare) : '—'}</strong>
            </div>
            <button
              className="icon ghost"
              aria-label="Fare breakdown"
              disabled={!q}
              onClick={() => show('fare')}
            >
              <CircleHelp size={17} />
            </button>
          </div>
          {err && (
            <div className="feedback" role="alert">
              {err}
            </div>
          )}
          <button
            className="primary full"
            disabled={!q || busy || (whenType === 'later' && !schedule)}
            onClick={run}
          >
            {busy ? 'Requesting…' : whenType === 'later' ? 'Schedule ride' : 'Request ride'}
            <ArrowRight size={19} />
          </button>
          <div className="payment-note">
            <ShieldCheck size={14} /> Demo payment · No money will be taken
          </div>
        </div>
        <div className="map-col">
          <StreetMap trip={q} fleet={s.fleet} />
          <div className="route-summary">
            <div>
              <span className="iconbox neutral">
                <RouteIcon size={19} />
              </span>
              <span>
                <small>Road distance</small>
                <strong>{q ? mi(q.route.metres) : '—'}</strong>
              </span>
            </div>
            <div>
              <span className="iconbox neutral">
                <Clock3 size={19} />
              </span>
              <span>
                <small>Journey time</small>
                <strong>{q ? mins(q.route.seconds) : '—'}</strong>
              </span>
            </div>
            <div>
              <span className="iconbox neutral">
                <CarFront size={19} />
              </span>
              <span>
                <small>Est. pickup</small>
                <strong>{q?.pickupSeconds != null ? mins(q.pickupSeconds) : 'Unavailable'}</strong>
              </span>
            </div>
          </div>
        </div>
      </div>
      {modal === 'vehicle' && (
        <Modal name="Vehicle options" close={() => show('')}>
          <div className="choices">
            {[...c.categories]
              .sort((a, b) =>
                a.id === 'standard' ? -1 : b.id === 'standard' ? 1 : a.multiplier - b.multiplier,
              )
              .map((k) => (
                <button
                  key={k.id}
                  onClick={() => {
                    vehicle(k.id);
                    show('');
                  }}
                >
                  <CarFront size={23} />
                  <span>
                    <strong>{k.name}</strong>
                    <small>
                      {k.description} Seats {k.seats}.
                    </small>
                  </span>
                  {k.id === category && <Check size={18} />}
                </button>
              ))}
          </div>
        </Modal>
      )}
      {modal === 'time' && (
        <Modal name="Departure time" close={() => show('')}>
          <div className="seg">
            <button className={whenType === 'now' ? 'sel' : ''} onClick={() => setType('now')}>
              Leave now
            </button>
            <button className={whenType === 'later' ? 'sel' : ''} onClick={() => setType('later')}>
              Schedule
            </button>
          </div>
          {whenType === 'later' && (
            <label>
              Departure in your device time zone
              <input
                type="datetime-local"
                value={schedule}
                onChange={(e) => setTime(e.target.value)}
              />
            </label>
          )}
          <button className="primary" onClick={() => show('')}>
            Apply
          </button>
        </Modal>
      )}
      {modal === 'options' && (
        <Modal name="Journey preferences" close={() => show('')}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              setPromo(String(f.get('promo') || ''));
              setPin(f.get('pin') === 'on');
              show('');
            }}
          >
            <label>
              Voucher code
              <input name="promo" defaultValue={promo} placeholder="Enter a code" />
            </label>
            <label className="inline">
              <input name="pin" type="checkbox" defaultChecked={pin} /> Require a pickup PIN
            </label>
            <button className="primary">Apply preferences</button>
          </form>
          {!manual && (
            <>
              <hr />
              <button
                className="secondary"
                onClick={async () => {
                  await action('save-place', { place: dest.id, label: dest.name });
                  await refresh();
                  notify('Destination saved.');
                  show('');
                }}
              >
                <BookmarkPlus size={16} /> Save this destination
              </button>
              {s.saved?.map((v: Item) => (
                <button
                  className="listrow"
                  key={v.id}
                  onClick={async () => {
                    const [place] = await api('places?ids=' + v.place);
                    if (place) to(place);
                    show('');
                  }}
                >
                  {v.label}
                  <ArrowRight size={15} />
                </button>
              ))}
            </>
          )}
        </Modal>
      )}
      {modal === 'fare' && q && (
        <Modal name="Your upfront fare" close={() => show('')}>
          {Object.entries({
            Base: q.rules.breakdown.base,
            Distance: q.rules.breakdown.distance,
            Time: q.rules.breakdown.time,
            'Booking fee': q.rules.fee,
            'Night charge': q.rules.charges?.night || 0,
            'Peak charge': q.rules.charges?.peak || 0,
            'Airport charge': q.rules.charges?.airport || 0,
            Discount: -q.rules.breakdown.saving,
            'Minimum before discount': q.rules.minimum,
          }).map(([k, v]) => (
            <div className="kv" key={k}>
              <span>{k}</span>
              <b>{money(v)}</b>
            </div>
          ))}
          <div className="kv">
            <span>Vehicle multiplier</span>
            <b>{q.rules.multiplier / 100}×</b>
          </div>
          <div className="kv">
            <b>Agreed total</b>
            <b>{money(q.fare)}</b>
          </div>
        </Modal>
      )}
    </>
  );
}
export function HistoryPage({
  s,
  inspect,
  rebook,
}: {
  s: Item;
  inspect: (id: string) => void;
  rebook: (b: Item) => void;
}) {
  const [filter, set] = useState('All');
  const list = s.bookings.filter(
    (b: Item) =>
      filter === 'All' ||
      (filter === 'Upcoming'
        ? current(b) || b.status === 'scheduled'
        : filter === 'Completed'
          ? ['closed', 'refunded'].includes(b.status)
          : b.status.includes('cancel') || b.status === 'no_show'),
  );
  return (
    <>
      <PageIntro eyebrow="Passenger" heading="My journeys" />
      <div className="seg">
        {['All', 'Upcoming', 'Completed', 'Cancelled'].map((x) => (
          <button className={filter === x ? 'sel' : ''} key={x} onClick={() => set(x)}>
            {x}
          </button>
        ))}
      </div>
      <section className="card padded">
        {!list.length ? (
          <div className="empty">
            <History />
            <h3>No journeys here yet</h3>
            <p>Your bookings will appear here.</p>
          </div>
        ) : (
          list.map((b: Item) => (
            <div className="history-row" key={b.id}>
              <span className="iconbox">
                <CarFront />
              </span>
              <button className="journey-title" onClick={() => inspect(b.id)}>
                <b>
                  {b.originName} → {b.destinationName}
                </b>
                <small>
                  {when(b.scheduled || b.created)} · {labels[b.status]}
                </small>
              </button>
              <strong>{money(b.fare)}</strong>
              <button className="secondary" onClick={() => rebook(b)}>
                Rebook
              </button>
            </div>
          ))
        )}
      </section>
    </>
  );
}
export function Journey({
  id,
  s,
  c,
  refresh,
  notify,
  back,
}: { id: string; back: () => void } & Common) {
  const [b, set] = useState<Item | null>(null),
    [show, modal] = useState(''),
    [message, msg] = useState(''),
    [busy, work] = useState(false),
    [shared, share] = useState(''),
    [err, error] = useState('');
  const rev = s.bookings.find((x: Item) => x.id === id);
  useEffect(() => {
    let active = true;
    api('bookings/' + id)
      .then((x) => active && set(x))
      .catch((e) => active && error(e.message));
    return () => {
      active = false;
    };
  }, [id, s]);
  if (!b) return <div className="card padded">{err || 'Loading journey…'}</div>;
  const customer = s.user.id === b.customer,
    driver = s.user.role === 'driver',
    ops = ['admin', 'dispatcher', 'operations'].includes(s.user.role),
    finance = ['admin', 'finance'].includes(s.user.role);
  const run = async (n: string, p: Item = {}) => {
    if (busy) return;
    work(true);
    try {
      const v = await action(n, { booking: id, ...p });
      if (n === 'share') {
        share(location.origin + '/share#' + v.key);
        modal('share');
      } else modal('');
      await refresh();
      set(await api('bookings/' + id));
      notify(
        n === 'pay' && v.status === 'failed'
          ? 'Payment failure simulated. You can retry.'
          : 'Journey updated.',
      );
    } catch (e) {
      error((e as Error).message);
    } finally {
      work(false);
    }
  };
  const next = workflow[workflow.indexOf(b.status) + 1],
    canAdvance = driver && workflow.includes(b.status) && b.status !== 'payment_due';
  const live = operational.includes(b.status),
    cancellable = [
      'scheduled',
      'searching',
      'accepted',
      'approaching',
      'arrived',
      'waiting',
    ].includes(b.status);
  return (
    <>
      <button className="backlink" onClick={back}>
        ← Back
      </button>
      <PageIntro
        eyebrow={'Journey ' + id.slice(0, 8).toUpperCase()}
        heading={labels[b.status] || title(b.status)}
      />
      <div className="book-layout">
        <section className="card padded">
          <div className="section-title">
            <span className="iconbox">
              <Route size={20} />
            </span>
            <h2>Journey details</h2>
          </div>
          <div className="stops readonly">
            <div>
              <i className="stop-dot" />
              <span>
                <small>Pickup</small>
                <b>{b.originName}</b>
              </span>
            </div>
            <div>
              <i className="stop-dot square" />
              <span>
                <small>Destination</small>
                <b>{b.destinationName}</b>
              </span>
            </div>
          </div>
          <div className="kv">
            <span>Agreed fare</span>
            <b>{money(b.fare)}</b>
          </div>
          <div className="kv">
            <span>Road journey</span>
            <b>
              {mi(b.route.metres)} · {mins(b.route.seconds)}
            </b>
          </div>
          {b.scheduled && (
            <div className="kv">
              <span>Scheduled</span>
              <b>{when(b.scheduled)}</b>
            </div>
          )}
          {live && b.status !== 'accepted' && (
            <div className="kv">
              <span>Estimated time remaining</span>
              <b>
                {['approaching', 'riding'].includes(b.status)
                  ? mins(
                      (b.status === 'approaching' ? b.pickup_route.seconds : b.route.seconds) *
                        (1 - b.progress),
                    )
                  : 'At stop'}
              </b>
            </div>
          )}
          {b.driver_name && (
            <div className="driver-profile">
              <i>
                {b.driver_name
                  .split(' ')
                  .map((x: string) => x[0])
                  .join('')}
              </i>
              <span>
                <b>{b.driver_name}</b>
                <small>
                  {b.colour} {b.make} {b.model}
                </small>
                <small>
                  {b.registration} ·{' '}
                  {b.driver_rating ? Number(b.driver_rating).toFixed(1) + ' stars' : 'New driver'}
                </small>
              </span>
            </div>
          )}
          {customer && b.pin && live && (
            <div className="notice">
              Pickup PIN <strong>{b.pin}</strong>
            </div>
          )}
          {driver && b.earnings != null && (
            <div className="kv">
              <b>Your earnings</b>
              <b>{money(b.earnings)}</b>
            </div>
          )}
          {driver && b.simulated && live && (
            <label className="inline">
              <input
                type="checkbox"
                checked={b.auto_progress}
                onChange={(e) => run('autoprogress', { enabled: e.target.checked })}
              />{' '}
              Automatically progress this demo journey
            </label>
          )}
          {canAdvance && (
            <button
              disabled={busy}
              className="primary full"
              onClick={() =>
                next === 'collected' && b.pinRequired
                  ? modal('pin')
                  : run('advance', { step: next })
              }
            >
              {
                (
                  {
                    approaching: 'Drive to pickup',
                    arrived: 'Confirm arrival',
                    waiting: 'Start waiting',
                    collected: 'Collect passenger',
                    riding: 'Start journey',
                    destination: 'Arrive at destination',
                    payment_due: 'Complete journey',
                  } as Item
                )[next]
              }
            </button>
          )}
          {driver && live && (
            <div className="navlinks">
              {['Google Maps', 'Apple Maps', 'Waze'].map((n, i) => {
                const coords = (
                  ['riding', 'collected', 'destination'].includes(b.status)
                    ? b.route.points.at(-1)
                    : b.route.points[0]
                ).join(',');
                return (
                  <a
                    key={n}
                    target="_blank"
                    rel="noreferrer"
                    href={
                      [
                        'https://www.google.com/maps/dir/?api=1&destination=',
                        'https://maps.apple.com/?daddr=',
                        'https://waze.com/ul?navigate=yes&ll=',
                      ][i] + coords
                    }
                  >
                    {n} ↗
                  </a>
                );
              })}
            </div>
          )}
          {customer && ['payment_due', 'payment_failed'].includes(b.status) && (
            <button className="primary full" onClick={() => modal('pay')}>
              <Wallet size={17} />{' '}
              {b.status === 'payment_failed' ? 'Retry demo payment' : 'Make demo payment'}
            </button>
          )}
          {(customer || driver) && live && (
            <details>
              <summary>Contact {customer ? 'driver' : 'passenger'}</summary>
              {b.messages?.map((m: Item) => (
                <p key={m.id}>
                  <b>{m.name}</b> {m.body}
                </p>
              ))}
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const f = e.currentTarget;
                  await run('message', { body: new FormData(f).get('body') });
                  f.reset();
                }}
              >
                <label>
                  Journey message
                  <input required maxLength={600} name="body" />
                </label>
                <button className="secondary">Send message</button>
              </form>
            </details>
          )}
          {customer && live && (
            <button className="secondary full" onClick={() => run('share')}>
              Share journey
            </button>
          )}
          {cancellable && (customer || driver || ops) && (
            <button className="secondary full" onClick={() => modal('cancel')}>
              {driver ? 'Release booking' : 'Cancel booking'}
            </button>
          )}
          {driver && b.status === 'waiting' && (
            <button className="secondary full" onClick={() => run('cancel', { noShow: true })}>
              Passenger no-show
            </button>
          )}
          {(b.status === 'closed' || b.status === 'refunded') && (
            <button
              className="secondary full"
              onClick={() =>
                download('bookings/' + id + '/receipt', 'JustRide-receipt-' + id + '.txt').catch(
                  (e) => error(e.message),
                )
              }
            >
              <Download size={16} /> Download receipt
            </button>
          )}
          {customer && b.status === 'closed' && (
            <div className="navlinks">
              <button onClick={() => modal('rate')}>Rate driver</button>
              <button disabled={!!b.refund_status} onClick={() => modal('refund-request')}>
                {b.refund_status ? 'Refund ' + b.refund_status : 'Request refund'}
              </button>
            </div>
          )}
          {finance && b.status === 'closed' && (
            <button className="secondary full" onClick={() => modal('refund')}>
              Refund demo payment
            </button>
          )}
          {ops && ['searching', 'accepted', 'approaching'].includes(b.status) && (
            <label>
              Manual allocation
              <select defaultValue="" onChange={(e) => run('allocate', { driver: e.target.value })}>
                <option value="" disabled>
                  Choose an eligible driver
                </option>
                {s.drivers
                  .filter((d: Item) => d.online && d.approval === 'approved')
                  .map((d: Item) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
              </select>
            </label>
          )}
          <div className="navlinks">
            <button onClick={() => modal('ticket')}>Report an issue</button>
            {live && <button onClick={() => modal('safety')}>Emergency help</button>}
          </div>
          {err && (
            <p role="alert" className="feedback">
              {err}
            </p>
          )}
        </section>
        <div>
          <StreetMap
            trip={b}
            points={b.points}
            caption={b.simulated ? 'Simulated journey' : 'Journey route'}
          />
          <section className="card padded timeline">
            <h3>Journey timeline</h3>
            {[...b.events]
              .reverse()
              .slice(0, 12)
              .map((e: Item, i) => (
                <div key={i}>
                  <i />
                  <span>{labels[e.kind] || title(e.kind)}</span>
                  <small>{when(e.at)}</small>
                </div>
              ))}
          </section>
        </div>
      </div>
      {show && (
        <Modal
          name={
            (
              {
                safety: 'Emergency help',
                pay: 'Demonstration payment',
                rate: 'Rate your driver',
                pin: 'Verify pickup PIN',
                cancel: 'Cancel this booking?',
                share: 'Share journey',
                ticket: 'Report an issue',
                refund: 'Approve demonstration refund',
                'refund-request': 'Request a refund',
              } as Item
            )[show]
          }
          close={() => modal('')}
        >
          {show === 'safety' ? (
            <p>
              In the UK, call <a href="tel:999">999</a> if anyone is in immediate danger. Support
              tickets go to the demo operator.{' '}
              <a href="https://www.gov.uk/contact-police" target="_blank" rel="noreferrer">
                UK emergency guidance
              </a>
            </p>
          ) : show === 'share' ? (
            <label>
              Active journey link
              <input readOnly value={shared} onFocus={(e) => e.target.select()} />
            </label>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = Object.fromEntries(new FormData(e.currentTarget));
                if (show === 'pay')
                  run('pay', {
                    outcome: f.outcome,
                    tip: Math.round(Number(f.tip || 0) * 100),
                    attempt: attemptId(),
                  });
                else if (show === 'pin') run('advance', { pin: f.pin, step: 'collected' });
                else if (show === 'rate') run('rate', { stars: Number(f.stars), review: f.review });
                else if (show === 'ticket') run('ticket', { body: f.message });
                else run(show, { reason: f.message });
              }}
            >
              {show === 'pay' && (
                <>
                  <p>
                    Agreed fare <b>{money(b.fare)}</b>
                  </p>
                  <label>
                    Optional tip (£)
                    <input type="number" min="0" max="100" step=".01" name="tip" defaultValue="0" />
                  </label>
                  <label>
                    Simulated result
                    <select name="outcome">
                      <option value="success">Successful payment</option>
                      <option value="fail">Failed payment</option>
                    </select>
                  </label>
                </>
              )}
              {show === 'pin' && (
                <label>
                  Four-digit PIN
                  <input name="pin" required pattern="[0-9]{4}" maxLength={4} inputMode="numeric" />
                </label>
              )}
              {show === 'rate' && (
                <>
                  <label>
                    Rating
                    <select name="stars">
                      {[5, 4, 3, 2, 1].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Review
                    <input name="review" maxLength={500} />
                  </label>
                </>
              )}
              {['ticket', 'refund', 'refund-request'].includes(show) && (
                <label>
                  Details
                  <textarea name="message" required minLength={3} />
                </label>
              )}
              {show === 'cancel' && (
                <p>
                  {driver
                    ? 'The booking will go back to dispatch.'
                    : 'The driver search or assignment will end.'}
                </p>
              )}
              <button className="primary" disabled={busy}>
                Confirm
              </button>
              {err && (
                <p role="alert" className="feedback">
                  {err}
                </p>
              )}
            </form>
          )}
        </Modal>
      )}
    </>
  );
}
