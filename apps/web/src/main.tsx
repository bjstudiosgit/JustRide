import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowRight,
  ArrowUpRight,
  Bell,
  CarFront,
  ChevronDown,
  Compass,
  FlaskConical,
  History,
  Layers3,
  MapPin,
  Menu,
  Moon,
  Navigation,
  Radio,
  Sun,
  UserRound,
  UsersRound,
  X,
} from 'lucide-react';
import { Booking, Journey, HistoryPage, PageIntro } from './Rides.tsx';
import { Operations, Driver } from './Operations.tsx';
import { Access, Modal, Personas } from './forms.tsx';
import { StreetMap } from './Map.tsx';
import { api, action, listen, sign, title, when, type Item } from './client.ts';
import { labels } from '../../../packages/domain.ts';
import '@fontsource-variable/dm-sans/wght.css';
import '@fontsource-variable/bricolage-grotesque/wght.css';
import './style.css';
const info: Record<string, [string, string][]> = {
  'How it works': [
    [
      'Choose your stops',
      'Search for a pickup in an enabled borough and a destination across Greater Manchester.',
    ],
    [
      'See the fare',
      'Your quote uses road distance, journey time and the selected vehicle category.',
    ],
    [
      'Request and ride',
      'Eligible drivers see the destination and their earnings before accepting. Follow the assigned driver and pay through the demonstration provider.',
    ],
  ],
  'Driver benefits': [
    [
      'Your offer',
      'Review pickup, destination, fare, commission and exact earnings before accepting.',
    ],
    [
      'Your earnings',
      'The default commission is 10%. On a £10 fare at that rate, the driver earns £9 before separate costs or taxes. Tips go to the driver.',
    ],
  ],
  'Vehicle options': [
    [
      'Choose your vehicle',
      'Standard, electric, executive, six-seater, eight-seater, wheelchair accessible and premium categories are available in the demo. Dispatch checks the vehicle’s approved categories.',
    ],
  ],
  Pricing: [
    [
      'Upfront fares',
      'Pricing starts with a base fare, a mileage charge and a time charge. The vehicle multiplier, booking fee, minimum and voucher determine the quote.',
    ],
    [
      'Your booking',
      'The accepted quote keeps a copy of the pricing rules. Changes to fares affect new quotes.',
    ],
  ],
  'Operating areas': [
    [
      'Tameside launch',
      'Ashton-under-Lyne, Audenshaw, Denton, Droylsden, Dukinfield, Hyde, Mossley, Stalybridge and Longdendale.',
    ],
    [
      'Across Greater Manchester',
      'Choose destinations in Bolton, Bury, Manchester, Oldham, Rochdale, Salford, Stockport, Tameside, Trafford and Wigan.',
    ],
  ],
  'Airport transfers': [
    [
      'Manchester Airport',
      'Choose Manchester Airport, The Station as the demonstration destination. The route ends at a nearby road access point. Terminal pickup, parking and live airport charges need operator arrangements.',
    ],
  ],
  'Business accounts': [
    [
      'Business enquiries',
      'Company billing and consolidated invoicing are planned. Individual demonstration bookings can be made through the passenger workspace.',
    ],
  ],
  FAQs: [
    [
      'Does the demo charge my card?',
      'No. The demonstration provider records simulated payments, retries and refunds.',
    ],
    [
      'Can I schedule a ride?',
      'Yes. Set a future departure under Leave now. The local dispatch service starts the search when that time arrives.',
    ],
    [
      'Why has a quote expired?',
      'A quote is valid for five minutes. The booking screen requests a fresh quote when that period ends.',
    ],
  ],
  About: [
    [
      'JUST RIDE',
      'A driver-first ride-hailing project for Greater Manchester, starting in Tameside. This release is for private demonstration and testing.',
    ],
  ],
  Contact: [
    [
      'Contact the demo operator',
      'Use the support form below. A demonstration administrator can read the ticket in Operations. For a journey-specific report, open the journey and choose Report an issue.',
    ],
  ],
  Privacy: [
    [
      'Demonstration data',
      'Use fictional accounts and document references. The local service stores accounts, routes, booking events and simulated transactions.',
    ],
    [
      'Location and sharing',
      'Device drivers can share foreground location while online. The share link expires and stops showing a position when the active journey ends.',
    ],
    [
      'Account controls',
      'Registered passengers can delete their profile in Account. The demo retains pseudonymised booking records for reconciliation.',
    ],
  ],
  Terms: [
    [
      'Demonstration terms',
      'This installation accepts test bookings with fictional drivers and simulated payments. A test booking does not reserve transport.',
    ],
    [
      'Service preparation',
      'The operator must establish licensing, insurance, payment arrangements and customer terms before offering transport to the public.',
    ],
  ],
  Accessibility: [
    [
      'Using the interface',
      'Use keyboard navigation, labelled inputs and the text journey timeline. Every map-based booking can also be entered using the stop search.',
    ],
    ['Feedback', 'Use Contact to report a problem with the interface.'],
  ],
};
const slug = (v: string) => v.toLowerCase().replaceAll(' ', '-');
function Brand({ name }: { name: string }) {
  return (
    <span className="brand">
      {name === 'JUST RIDE' ? (
        <span className="wordmark" aria-label="JUST RIDE">
          JUST <b>RIDE</b>
        </span>
      ) : (
        name
      )}
    </span>
  );
}
function MapEmbed() {
  const [trip, set] = useState<Item | null>(null);
  useEffect(() => {
    const update = () => {
      try {
        set(JSON.parse(decodeURIComponent(location.hash.slice(1))));
      } catch {}
    };
    update();
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  return <StreetMap height="100dvh" trip={trip} caption="Journey map" />;
}
function Shared() {
  const [b, set] = useState<Item>({}),
    [err, error] = useState('');
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const v = await api('share?key=' + encodeURIComponent(location.hash.slice(1)));
        if (active) {
          set(v);
          error('');
        }
      } catch (e) {
        if (active) {
          set({});
          error((e as Error).message);
        }
      }
    }
    load();
    const id = setInterval(load, 4000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, []);
  return (
    <main>
      <Brand name="JUST RIDE" />
      <PageIntro eyebrow="Shared demonstration journey" heading={b.status || 'Journey sharing'} />
      {err ? (
        <p>{err}</p>
      ) : (
        <>
          <p>Destination · {b.destination}</p>
          <StreetMap trip={b} caption={b.simulated ? 'Simulated location' : 'Driver location'} />
        </>
      )}
    </main>
  );
}
function App() {
  const [s, state] = useState<Item | null>(null),
    [c, catalog] = useState<Item | null>(null),
    [modal, show] = useState(''),
    [toast, msg] = useState(''),
    [err, error] = useState(''),
    [live, network] = useState(false),
    [dark, theme] = useState(localStorage.getItem('justride.theme') === 'dark'),
    [page, view] = useState('book'),
    [id, select] = useState(''),
    [seed, reset] = useState<Item | undefined>(),
    [version, session] = useState(0),
    [keyInput, key] = useState(''),
    [busy, working] = useState(false);
  const epoch = useRef(0),
    cycle = useRef(0),
    auth = useRef('');
  const name = c?.brand?.name || 'JUST RIDE';
  const notify = useCallback((m: string) => msg(m), []);
  const refresh = useCallback(async () => {
    const counter = ++cycle.current,
      token = sessionStorage.getItem('justride.token');
    const [data, cat] = await Promise.all([api('state'), api('catalog')]);
    if (counter === cycle.current && token === sessionStorage.getItem('justride.token')) {
      state(data);
      catalog(cat);
      document.documentElement.style.setProperty('--brand-red', cat.brand.colour);
    }
  }, []);
  const setPage = (p: string) => {
    view(p);
    select('');
    show('');
    window.scrollTo(0, 0);
  };
  const inspect = (id: string) => {
    select(id);
    view('journey');
    window.scrollTo(0, 0);
  };
  function navigate(path: string) {
    history.pushState({}, '', path);
    routePath();
  }
  function routePath() {
    const path = decodeURIComponent(location.pathname).replace(/^\//, '');
    if (path === 'journeys') {
      setPage('history');
      return;
    }
    if (path === 'driver' || path === 'operations') {
      setPage(path);
      return;
    }
    const inf = Object.keys(info).find((k) => slug(k) === path);
    if (inf) setPage(inf);
    else setPage('book');
  }
  useEffect(() => {
    routePath();
    window.addEventListener('popstate', routePath);
    return () => window.removeEventListener('popstate', routePath);
  }, []);
  useEffect(() => {
    const n = ++epoch.current;
    const ctrl = new AbortController();
    (async () => {
      try {
        const params = new URLSearchParams(location.search),
          persona = params.get('as');
        if (persona) {
          await sign('demo', { persona });
          params.delete('as');
          history.replaceState(
            {},
            '',
            location.pathname + (params.size ? '?' + params : '') + location.hash,
          );
        }
        if (!sessionStorage.getItem('justride.token')) await sign('demo', { persona: 'rider' });
        await refresh();
        if (n !== epoch.current) return;
        error('');
        void listen(ctrl.signal, refresh, network);
      } catch (e) {
        if (n === epoch.current) error((e as Error).message);
      }
    })();
    return () => ctrl.abort();
  }, [version]);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    localStorage.setItem('justride.theme', dark ? 'dark' : 'light');
  }, [dark]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => msg(''), 4200);
    return () => clearTimeout(timer);
  }, [toast]);
  const change = async (persona: string) => {
    try {
      working(true);
      await sign('demo', { persona });
      show('');
      navigate(persona === 'rider' ? '/' : persona === 'control' ? '/operations' : '/driver');
      await refresh();
      session((i) => i + 1);
    } catch (e) {
      notify((e as Error).message);
    } finally {
      working(false);
    }
  };
  const entry = (role: string) => {
    navigate(role === 'customer' ? '/' : role === 'driver' ? '/driver' : '/operations');
  };
  const role = s?.user.role,
    administrative = role && role !== 'driver' && role !== 'customer';
  const bpage = page === 'book' && role === 'customer',
    dpage = (page === 'driver' && role === 'driver') || (page === 'book' && role === 'driver'),
    opage = (page === 'operations' && administrative) || (page === 'book' && administrative);
  const rebook = async (b: Item) => {
    const ps = await api('places?ids=' + b.origin + ',' + b.destination);
    reset({
      a: ps.find((x: Item) => x.id === b.origin),
      b: ps.find((x: Item) => x.id === b.destination),
      category: b.category,
    });
    navigate('/');
  };
  const props = s && c ? { s, c, refresh, notify } : null;
  return (
    <>
      <header className="top">
        <div className="top-in">
          <a
            className="brandlink"
            href="/"
            onClick={(e) => {
              e.preventDefault();
              entry('customer');
            }}
          >
            <Brand name={name} />
          </a>
          <nav className="top-nav">
            <button className={bpage ? 'sel' : ''} onClick={() => entry('customer')}>
              Book a ride
            </button>
            <button
              className={page === 'history' ? 'sel' : ''}
              onClick={() => navigate('/journeys')}
            >
              My journeys
            </button>
            <button className={dpage ? 'sel' : ''} onClick={() => navigate('/driver')}>
              Driver hub
            </button>
          </nav>
          <div className="top-actions">
            <span className="demo">
              <i /> Demo
            </span>
            <button
              className="icon theme"
              aria-label={dark ? 'Light theme' : 'Dark theme'}
              onClick={() => theme(!dark)}
            >
              {dark ? <Sun size={17} /> : <Moon size={17} />}
            </button>
            <button className="account" onClick={() => show('account')}>
              <span className="avatar">
                <UserRound size={15} />
              </span>
              <span>{s?.user.name.split(' ')[0] || 'Account'}</span>
              <ChevronDown size={14} />
            </button>
          </div>
        </div>
      </header>
      <main>
        {!props || !s || !c ? (
          <section className="card padded loading">
            <Brand name={name} />
            <h2>{err ? 'Connect to the demonstration' : 'Opening your workspace…'}</h2>
            {err && (
              <>
                <p>{err}</p>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    sessionStorage.removeItem('justride.token');
                    sessionStorage.setItem('justride.key', keyInput);
                    session((v) => v + 1);
                  }}
                >
                  <label>
                    Demo access key
                    <input type="password" value={keyInput} onChange={(e) => key(e.target.value)} />
                  </label>
                  <button className="primary">Open demo</button>
                </form>
              </>
            )}
          </section>
        ) : (
          <>
            {!live && <div className="notice">Reconnecting to the dispatch service…</div>}
            {bpage ? (
              <Booking {...props} inspect={inspect} initial={seed} />
            ) : dpage ? (
              <Driver {...props} inspect={inspect} />
            ) : opage ? (
              <Operations {...props} inspect={inspect} />
            ) : page === 'journey' ? (
              <Journey
                {...props}
                id={id}
                back={() =>
                  setPage(
                    role === 'customer' ? 'history' : role === 'driver' ? 'driver' : 'operations',
                  )
                }
              />
            ) : page === 'history' && role === 'customer' ? (
              <HistoryPage s={s} inspect={inspect} rebook={rebook} />
            ) : info[page] ? (
              <>
                <PageIntro eyebrow={name} heading={page} />
                <section className="card padded info">
                  {info[page].map(([t, p]) => (
                    <div key={t}>
                      <h2>{t}</h2>
                      <p>{p}</p>
                    </div>
                  ))}
                  {page === 'Operating areas' && (
                    <StreetMap area height="350px" caption="Tameside launch boundary" />
                  )}
                  {page === 'Contact' && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const form = e.currentTarget;
                        try {
                          await action('ticket', { body: new FormData(form).get('body') });
                          form.reset();
                          notify('Support request recorded.');
                        } catch (e) {
                          notify((e as Error).message);
                        }
                      }}
                    >
                      <label>
                        Message
                        <textarea required minLength={3} name="body" />
                      </label>
                      <button className="primary">Submit request</button>
                    </form>
                  )}
                </section>
              </>
            ) : (
              <>
                <PageIntro
                  eyebrow="Demo workspaces"
                  heading={
                    page === 'driver'
                      ? 'Driver hub'
                      : page === 'operations'
                        ? 'Operations access'
                        : 'Passenger access'
                  }
                />
                <div className="split">
                  <section className="card padded">
                    <h2>Try a demonstration account</h2>
                    <Personas select={change} />
                  </section>
                  <section className="card padded">
                    <h2>Use your own test account</h2>
                    <Access
                      done={() => {
                        navigate('/');
                        session((v) => v + 1);
                      }}
                    />
                  </section>
                </div>
              </>
            )}
          </>
        )}
      </main>
      <footer>
        <div className="footer-row">
          <span>
            <MapPin size={15} /> Greater Manchester <i /> Tameside launch
          </span>
          <button onClick={() => show('workspaces')}>
            <Layers3 size={15} /> Demo workspaces <ArrowUpRight size={13} />
          </button>
        </div>
        <div className="footer-links">
          {[
            'How it works',
            'Operating areas',
            'Pricing',
            'FAQs',
            'Contact',
            'Privacy',
            'Terms',
            'Accessibility',
          ].map((v) => (
            <a
              key={v}
              href={'/' + slug(v)}
              onClick={(e) => {
                e.preventDefault();
                navigate('/' + slug(v));
              }}
            >
              {v}
            </a>
          ))}
          <button onClick={() => show('directory')}>More</button>
        </div>
      </footer>
      {modal === 'workspaces' && (
        <Modal name="Demo workspaces" close={() => show('')}>
          <p>Open another workspace in a new tab to test the same booking from both sides.</p>
          <div className="choices">
            {[
              ['Passenger', '/?as=rider'],
              ['Driver one · Morgan', '/driver?as=driver-a'],
              ['Driver two · Avery', '/driver?as=driver-b'],
              ['Driver three · Kit', '/driver?as=driver-c'],
              ['Operations centre', '/operations?as=control'],
            ].map(([label, url]) => (
              <a href={url} target="_blank" rel="noopener" key={url}>
                {label}
                <ArrowUpRight size={16} />
              </a>
            ))}
          </div>
        </Modal>
      )}
      {modal === 'directory' && (
        <Modal name="Explore JUST RIDE" close={() => show('')}>
          <div className="choices">
            {Object.keys(info).map((k) => (
              <button key={k} onClick={() => navigate('/' + slug(k))}>
                {k}
                <ArrowRight size={15} />
              </button>
            ))}
          </div>
        </Modal>
      )}
      {modal === 'account' && (
        <Modal name="Your account" close={() => show('')}>
          <h3>{s?.user.name}</h3>
          <p>{title(role || 'Passenger')} · Demonstration environment</p>
          <div className="choices">
            <button onClick={() => show('access')}>
              Register or sign in <ArrowRight size={16} />
            </button>
            <button onClick={() => show('notifications')}>
              Notifications <Bell size={16} />
            </button>
            <button onClick={() => show('workspaces')}>
              Open demo workspaces <Layers3 size={16} />
            </button>
            <button
              onClick={() => {
                show('');
                navigate('/operations');
              }}
            >
              Operations centre <Radio size={16} />
            </button>
            {s && !s.user.demo && (
              <button onClick={() => show('delete')}>Delete passenger account</button>
            )}
            <button
              onClick={async () => {
                try {
                  await api('auth/logout', {});
                  sessionStorage.removeItem('justride.token');
                  show('');
                  navigate('/');
                  session((v) => v + 1);
                  notify('Signed out. The shared passenger demo is open.');
                } catch (e) {
                  notify((e as Error).message);
                }
              }}
            >
              Sign out
            </button>
          </div>
        </Modal>
      )}
      {modal === 'notifications' && s && (
        <Modal name="Notifications" close={() => show('')}>
          <label className="inline">
            <input
              type="checkbox"
              checked={s.user.preferences.notifications !== false}
              onChange={async (e) => {
                await action('preferences', {
                  ...s.user.preferences,
                  notifications: e.target.checked,
                });
                await refresh();
              }}
            />{' '}
            In-app journey alerts
          </label>
          {s.notifications.length ? (
            s.notifications.map((n: Item, i: number) => (
              <div className="kv" key={i}>
                <span>{labels[n.kind] || title(n.kind)}</span>
                <small>{when(n.at)}</small>
              </div>
            ))
          ) : (
            <p>No journey events yet.</p>
          )}
        </Modal>
      )}
      {modal === 'access' && (
        <Modal name="Account access" close={() => show('')}>
          <Access
            done={() => {
              show('');
              navigate('/');
              session((v) => v + 1);
            }}
          />
        </Modal>
      )}
      {modal === 'delete' && (
        <Modal name="Delete passenger profile?" close={() => show('')}>
          <p>
            Your saved places and sign-in details will be removed. Pseudonymised booking records are
            retained.
          </p>
          <button
            className="primary"
            onClick={async () => {
              try {
                await action('account-delete', { confirm: true });
                sessionStorage.removeItem('justride.token');
                show('');
                session((v) => v + 1);
              } catch (e) {
                notify((e as Error).message);
              }
            }}
          >
            Delete profile
          </button>
        </Modal>
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
          <button aria-label="Dismiss message" onClick={() => msg('')}>
            <X size={14} />
          </button>
        </div>
      )}
    </>
  );
}
const root = createRoot(document.getElementById('root')!);
root.render(
  location.pathname === '/mobile-map' ? (
    <MapEmbed />
  ) : location.pathname === '/share' ? (
    <Shared />
  ) : (
    <App />
  ),
);
