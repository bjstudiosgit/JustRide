import React, { useEffect, useId, useRef, useState } from 'react';
import {
  MapPin,
  Search,
  X,
  ChevronRight,
  ArrowUpRight,
  CarFront,
  UserRound,
  LayoutDashboard,
} from 'lucide-react';
import { StreetMap } from './Map.tsx';
import { api, action, sign, title, type Item, type Place } from './client.ts';
export function Modal({
  name,
  close,
  children,
}: {
  name: string;
  close: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="dialog-body">
        <header className="row between">
          <h2>{name}</h2>
          <button className="icon" onClick={close} aria-label="Close">
            <X size={18} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
export function PlaceField({
  label,
  p,
  onPick,
  enabled,
  mark,
  customer,
}: {
  customer?: string;
  label: string;
  p: Place;
  onPick: (p: Place) => void;
  enabled?: string[];
  mark: string;
}) {
  const [open, set] = useState(false),
    [q, search] = useState(''),
    [list, items] = useState<Place[]>([]),
    [error, err] = useState('');
  const id = useId();
  const [pin, put] = useState<[number, number] | null>(null),
    [onMap, mapMode] = useState(false),
    [pinName, namePin] = useState('');
  useEffect(() => {
    if (!open) return;
    let alive = true;
    const timer = setTimeout(async () => {
      try {
        const res = await api(
          'places?q=' +
            encodeURIComponent(q) +
            (enabled?.length === 1 ? '&area=' + enabled[0] : ''),
        );
        if (alive) {
          items(enabled ? res.filter((p: Place) => enabled.includes(p.area)) : res);
          err('');
        }
      } catch (e) {
        if (alive) err(String(e));
      }
    }, 100);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [open, q, enabled?.join(',')]);
  return (
    <>
      <button
        className="stop-input"
        onClick={() => {
          search('');
          put(null);
          mapMode(false);
          set(true);
        }}
      >
        <i className={'stop-dot ' + (mark === 'B' ? 'square' : '')} />
        <span>
          <small>{label}</small>
          <strong>{p.name}</strong>
        </span>
        <ChevronRight size={15} />
      </button>
      {open && (
        <Modal name={'Choose ' + label.toLowerCase()} close={() => set(false)}>
          <div className="seg">
            <button className={!onMap ? 'sel' : ''} onClick={() => mapMode(false)}>
              Search
            </button>
            <button className={onMap ? 'sel' : ''} onClick={() => mapMode(true)}>
              Drop a pin
            </button>
          </div>
          {onMap ? (
            <>
              <p>Tap the road entrance, or enter its coordinates below.</p>
              <StreetMap height="250px" pick={put} caption="Choose road access" />
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  try {
                    const v = await action('pin-place', {
                      lat: Number(f.get('lat')),
                      lon: Number(f.get('lon')),
                      name: pinName || label + ' pin',
                      customer,
                    });
                    if (enabled && !enabled.includes(v.area))
                      throw Error('Pickups are closed in this borough.');
                    onPick(v);
                    set(false);
                  } catch (e) {
                    err((e as Error).message);
                  }
                }}
              >
                <div className="formgrid" key={pin?.join(',')}>
                  <label>
                    Latitude
                    <input name="lat" type="number" step="any" required defaultValue={pin?.[0]} />
                  </label>
                  <label>
                    Longitude
                    <input name="lon" type="number" step="any" required defaultValue={pin?.[1]} />
                  </label>
                </div>
                <label>
                  Stop name
                  <input
                    value={pinName}
                    onChange={(e) => namePin(e.target.value)}
                    maxLength={100}
                  />
                </label>
                <button className="primary">Use this stop</button>
                {error && <p className="feedback">{error}</p>}
              </form>
            </>
          ) : (
            <>
              <label htmlFor={id}>Search stops, streets or boroughs</label>
              <div className="searchbox">
                <Search size={17} />
                <input
                  id={id}
                  autoFocus
                  value={q}
                  onChange={(e) => search(e.target.value)}
                  placeholder="Enter a place or street"
                />
              </div>
              <div className="choices">
                {list.map((v) => (
                  <button
                    key={v.id}
                    onClick={() => {
                      onPick(v);
                      set(false);
                    }}
                  >
                    <MapPin size={17} />
                    <span>
                      <strong>{v.name}</strong>
                      <small>{title(v.area)}, Greater Manchester</small>
                    </span>
                  </button>
                ))}
                {!list.length && <p>{error || 'No matching stops or streets.'}</p>}
              </div>
            </>
          )}
        </Modal>
      )}
    </>
  );
}
export function Access({ done }: { done: () => void }) {
  const [mode, set] = useState('login'),
    [err, error] = useState(''),
    [role, r] = useState('customer');
  return (
    <div>
      <div className="seg">
        {['login', 'register', 'recover'].map((v) => (
          <button
            className={mode === v ? 'sel' : ''}
            key={v}
            onClick={() => {
              set(v);
              error('');
            }}
          >
            {title(v)}
          </button>
        ))}
      </div>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const f = Object.fromEntries(new FormData(e.currentTarget));
          try {
            const v = await sign(mode, { ...f, role });
            if (mode === 'recover') {
              set('reset');
              error(v.message);
            } else if (mode === 'reset') {
              set('login');
              error('Password updated. Sign in to continue.');
            } else done();
          } catch (e) {
            error((e as Error).message);
          }
        }}
      >
        {mode === 'register' && (
          <>
            <label>
              Display name
              <input required name="name" minLength={2} />
            </label>
            <label>
              Account type
              <select value={role} onChange={(e) => r(e.target.value)}>
                <option value="customer">Passenger</option>
                <option value="driver">Driver</option>
              </select>
            </label>
          </>
        )}
        {mode !== 'reset' && (
          <label>
            Email or mobile number
            <input required name="login" placeholder="name@example.invalid or +44…" />
          </label>
        )}
        {mode === 'reset' && (
          <label>
            Recovery code
            <input required name="code" />
          </label>
        )}
        {mode !== 'recover' && (
          <label>
            {mode === 'reset' ? 'New password' : 'Password'}
            <input
              required
              type="password"
              name="password"
              minLength={mode === 'login' ? 1 : 12}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            />
          </label>
        )}
        {mode === 'login' && (
          <details>
            <summary>Staff authenticator</summary>
            <label>
              Six-digit code
              <input
                name="otp"
                inputMode="numeric"
                pattern="[0-9]{6}"
                autoComplete="one-time-code"
              />
            </label>
          </details>
        )}
        {err && (
          <p className="feedback" role="status">
            {err}
          </p>
        )}
        <button className="primary">
          {mode === 'login'
            ? 'Sign in'
            : mode === 'register'
              ? 'Create account'
              : mode === 'reset'
                ? 'Save password'
                : 'Request recovery code'}
        </button>
      </form>
    </div>
  );
}
export function Personas({ select }: { select: (s: string) => void }) {
  return (
    <div className="persona-list">
      {[
        ['rider', 'Passenger', 'Robin Vale', UserRound],
        ['driver-a', 'Driver one', 'Morgan Reed · Toyota Corolla', CarFront],
        ['driver-b', 'Driver two', 'Avery Lane · Kia Niro EV', CarFront],
        ['driver-c', 'Driver three', 'Kit Rowan · Ford Tourneo', CarFront],
        ['control', 'Operations', 'Demo administrator', LayoutDashboard],
      ].map(([id, label, name, I]: any) => (
        <button key={id} onClick={() => select(id)}>
          <I size={20} />
          <span>
            <strong>{label}</strong>
            <small>{name}</small>
          </span>
          <ArrowUpRight size={17} />
        </button>
      ))}
    </div>
  );
}
