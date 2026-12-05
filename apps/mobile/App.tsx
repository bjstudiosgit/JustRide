import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Linking,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as Store from 'expo-secure-store';
import * as GPS from 'expo-location';
import * as Notifications from 'expo-notifications';
import { WebView } from 'react-native-webview';
import { labels, operational, workflow, money } from '../../packages/domain';
type Item = Record<string, any>;
const driver = process.env.EXPO_PUBLIC_APP_ROLE === 'driver',
  slot = driver ? 'justride.driver' : 'justride.passenger';
const defaultBase =
  process.env.EXPO_PUBLIC_API_URL ||
  (Platform.OS === 'android' ? 'http://10.0.2.2:4180' : 'http://127.0.0.1:4180');
const km = (m: number) => (m / 1609.344).toFixed(1) + ' mi';
const duration = (s: number) => Math.max(1, Math.round(s / 60)) + ' min';
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: false,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});
function Button({
  label,
  on,
  secondary = false,
  disabled = false,
}: {
  label: string;
  on: () => void;
  secondary?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={on}
      style={[styles.btn, secondary && styles.secondary, { opacity: disabled ? 0.45 : 1 }]}
    >
      <Text style={[styles.btnText, secondary && styles.secondaryText]}>{label}</Text>
    </Pressable>
  );
}
function Field({
  value,
  set,
  placeholder,
  secure = false,
}: {
  value: string;
  set: (s: string) => void;
  placeholder: string;
  secure?: boolean;
}) {
  return (
    <TextInput
      accessibilityLabel={placeholder}
      placeholder={placeholder}
      placeholderTextColor="#626268"
      value={value}
      onChangeText={set}
      autoCapitalize="none"
      secureTextEntry={secure}
      style={styles.input}
    />
  );
}
export default function App() {
  const [host, server] = useState(defaultBase),
    [key, access] = useState(''),
    [token, session] = useState(''),
    [s, state] = useState<Item | null>(null),
    [c, catalog] = useState<Item | null>(null),
    [err, error] = useState(''),
    [working, busy] = useState(false),
    [account, mode] = useState('demo'),
    [login, email] = useState(''),
    [password, pwd] = useState(''),
    [name, named] = useState('');
  const [a, from] = useState('ashton'),
    [b, to] = useState('stalybridge'),
    [cat, category] = useState('standard'),
    [q, quote] = useState<Item | null>(null),
    [find, picker] = useState(''),
    [term, search] = useState(''),
    [results, list] = useState<Item[]>([]),
    [names, places] = useState<Record<string, string>>({}),
    [pin, verify] = useState(''),
    [last, view] = useState(''),
    [history, showHistory] = useState(false);
  const [alerts, setAlerts] = useState(false),
    [foreground, active] = useState(true);
  const previous = useRef(''),
    epochs = useRef(0);
  useEffect(() => {
    (async () => {
      const stored = await Store.getItemAsync(slot);
      if (stored !== null) return stored;
      const previousSlot = driver ? 'directride.driver' : 'directride.passenger';
      const previousSession = await Store.getItemAsync(previousSlot);
      if (previousSession !== null) {
        await Store.setItemAsync(slot, previousSession);
        await Store.deleteItemAsync(previousSlot);
      }
      return previousSession;
    })().then((raw) => {
      if (raw) {
        const v = JSON.parse(raw);
        server(v.host);
        access(v.key);
        session(v.token);
      }
    });
    const sub = AppState.addEventListener('change', (s) => active(s === 'active'));
    return () => sub.remove();
  }, []);
  const req = useCallback(
    async (path: string, data?: Item, tk = token) => {
      const r = await fetch(host.replace(/\/$/, '') + '/api/' + path, {
        method: data ? 'POST' : 'GET',
        headers: {
          Authorization: 'Bearer ' + tk,
          'Content-Type': 'application/json',
          'X-Demo-Key': key,
        },
        body: data ? JSON.stringify(data) : undefined,
      });
      const v = await r.json();
      if (!r.ok) throw Error(v.error);
      return v;
    },
    [host, key, token],
  );
  const refresh = useCallback(async () => {
    const epoch = ++epochs.current;
    const v = await req('state');
    if (epoch !== epochs.current) return;
    state(v);
    const signal = driver
      ? v.offers.map((x: Item) => x.id).join(',')
      : v.notifications[0]?.kind + ' ' + v.notifications[0]?.booking;
    if (foreground && alerts && previous.current && signal !== previous.current && signal)
      await Notifications.scheduleNotificationAsync({
        content: {
          title: 'JUST RIDE demonstration',
          body: driver
            ? 'Your booking offers have changed.'
            : labels[v.notifications[0]?.kind] || 'Your journey has updated.',
        },
        trigger: null,
      }).catch(() => {});
    previous.current = signal;
  }, [req, alerts, foreground]);
  useEffect(() => {
    if (!token || !foreground) return;
    let current = true;
    req('catalog')
      .then((v) => {
        if (current) {
          catalog(v);
          places((p) => ({
            ...p,
            ...Object.fromEntries(v.places.map((x: Item) => [x.id, x.name])),
          }));
        }
      })
      .catch((e) => error(e.message));
    refresh().catch((e) => error(e.message));
    const timer = setInterval(() => refresh().catch((e) => error(e.message)), 2500);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [req, token, foreground, refresh]);
  useEffect(() => {
    if (!token || driver) return;
    let valid = true;
    quote(null);
    req('actions/quote', { origin: a, destination: b, category: cat })
      .then((v) => {
        if (valid) {
          quote(v);
          error('');
        }
      })
      .catch((e) => {
        if (valid) error(e.message);
      });
    return () => {
      valid = false;
    };
  }, [token, a, b, cat, req]);
  useEffect(() => {
    if (!find) return;
    let current = true;
    const timer = setTimeout(
      () =>
        req('places?q=' + encodeURIComponent(term) + (find === 'pickup' ? '&area=tameside' : ''))
          .then((v) => {
            if (current) list(v);
          })
          .catch((e) => error(e.message)),
      160,
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [find, term, req]);
  useEffect(() => {
    if (!driver || !s?.driver?.online || s.driver.simulated || !foreground) return;
    let alive = true,
      watch: GPS.LocationSubscription | undefined;
    (async () => {
      const perm = await GPS.requestForegroundPermissionsAsync();
      if (!perm.granted) throw Error('Location permission is needed to receive nearby offers.');
      if (!alive) return;
      watch = await GPS.watchPositionAsync(
        { accuracy: GPS.Accuracy.Balanced, timeInterval: 8000, distanceInterval: 15 },
        (p) => {
          if (alive)
            req('actions/gps', {
              lat: p.coords.latitude,
              lon: p.coords.longitude,
              accuracy: p.coords.accuracy,
              at: new Date(p.timestamp).toISOString(),
              speed: p.coords.speed,
              heading: p.coords.heading,
            }).catch((e) => error(e.message));
        },
      );
      if (!alive) watch.remove();
    })().catch((e) => error(e.message));
    return () => {
      alive = false;
      watch?.remove();
    };
  }, [s?.driver?.online, s?.driver?.simulated, foreground, req]);
  const run = async (fn: () => Promise<any>) => {
    if (working) return;
    busy(true);
    error('');
    try {
      await fn();
    } catch (e) {
      error((e as Error).message);
    } finally {
      busy(false);
    }
  };
  const sign = async (persona?: string) => {
    const op = persona ? 'demo' : account;
    const v = await req(
      'auth/' + op,
      persona ? { persona } : { login, password, name, role: driver ? 'driver' : 'customer' },
    );
    const profile = await req('state', undefined, v.token);
    if (profile.user.role !== (driver ? 'driver' : 'customer'))
      throw Error('Use the account for this application.');
    await Store.setItemAsync(slot, JSON.stringify({ host, key, token: v.token }));
    session(v.token);
    state(profile);
    pwd('');
  };
  const action = async (n: string, p: Item) => {
    const v = await req('actions/' + n, p);
    await refresh();
    return v;
  };
  const choose = (which: string) => {
    picker(which);
    search('');
  };
  const trip =
    s?.bookings.find((x: Item) => x.id === last) ||
    s?.bookings.find((x: Item) =>
      ['searching', ...operational, 'payment_due', 'payment_failed'].includes(x.status),
    );
  const job = driver ? s?.offers?.[0] : null,
    display = trip || job || q,
    next = trip ? workflow[workflow.indexOf(trip.status) + 1] : '';
  const map = display?.route ? (
    <View style={styles.map}>
      <WebView
        originWhitelist={['http://*', 'https://*']}
        source={{
          uri:
            host.replace(/\/$/, '') +
            '/mobile-map#' +
            encodeURIComponent(
              JSON.stringify({
                route: {
                  points: display.route.points.filter(
                    (_: any, i: number) =>
                      i === display.route.points.length - 1 ||
                      i % Math.max(1, Math.ceil(display.route.points.length / 180)) === 0,
                  ),
                },
                location: display.location,
                driver_name: display.driver_name,
              }),
            ),
        }}
      />
    </View>
  ) : null;
  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.wrap}>
        <View style={styles.brandPanel}>
          <View pointerEvents="none" style={styles.liveryCurve} />
          <Text style={styles.kicker}>TAMESIDE · GREATER MANCHESTER</Text>
          <Text accessibilityRole="header" style={styles.h1}>
            JUST <Text style={styles.redWord}>RIDE</Text>
          </Text>
          <Text style={styles.strapline}>Better fares. Fairer earnings.</Text>
          <Text style={styles.serviceLine}>Private Hire · Airport Transfers · Executive</Text>
        </View>
        <Text style={styles.sub}>{driver ? 'Driver workspace' : 'Passenger booking'} · Demo</Text>
        {err ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {err}
          </Text>
        ) : null}
        {!token ? (
          <View style={styles.card}>
            <Text style={styles.h2}>Connect to your private demo</Text>
            <Field value={host} set={server} placeholder="API address" />
            <Field value={key} set={access} placeholder="Demo access key" secure />
            {['demo', 'login', 'register'].map((v) => (
              <Button
                key={v}
                secondary={account !== v}
                label={
                  v === 'demo' ? 'Demonstration accounts' : v === 'login' ? 'Sign in' : 'Register'
                }
                on={() => mode(v)}
              />
            ))}
            {account === 'demo' ? (
              (driver
                ? [
                    ['driver-a', 'Morgan Reed'],
                    ['driver-b', 'Avery Lane'],
                    ['driver-c', 'Kit Rowan'],
                  ]
                : [['rider', 'Robin Vale']]
              ).map(([id, n]) => (
                <Button
                  key={id}
                  disabled={working}
                  label={'Continue as ' + n}
                  on={() => run(() => sign(id))}
                />
              ))
            ) : (
              <>
                <Field value={login} set={email} placeholder="Email or mobile number" />
                <Field value={password} set={pwd} placeholder="Password" secure />
                {account === 'register' && (
                  <Field value={name} set={named} placeholder="Display name" />
                )}
                <Button disabled={working} label="Continue" on={() => run(() => sign())} />
              </>
            )}
          </View>
        ) : !s || !c ? (
          <ActivityIndicator />
        ) : find ? (
          <View style={styles.card}>
            <Text style={styles.h2}>Choose {find}</Text>
            <Field value={term} set={search} placeholder="Search places or streets" />
            {results.map((p) => (
              <Button
                key={p.id}
                secondary
                label={p.name + ' · ' + p.area}
                on={() => {
                  places((v) => ({ ...v, [p.id]: p.name }));
                  (find === 'pickup' ? from : to)(p.id);
                  picker('');
                }}
              />
            ))}
            <Button label="Back" on={() => picker('')} />
          </View>
        ) : (
          <>
            <Text style={styles.strong}>{s.user.name}</Text>
            {driver && (
              <View style={styles.card}>
                <Text style={styles.h2}>
                  {s.driver.online ? 'Online' : 'Offline'} · {s.driver.approval}
                </Text>
                <Text>
                  {s.driver.simulated ? 'Simulated vehicle movements' : 'Device GPS while online'}
                </Text>
                <Button
                  label={s.driver.online ? 'Go offline' : 'Go online'}
                  disabled={working}
                  on={() => run(() => action('availability', { online: !s.driver.online }))}
                />
                {s.driver.approval !== 'approved' && (
                  <Text>
                    Complete vehicle and document verification in the driver web workspace.
                  </Text>
                )}
              </View>
            )}
            {trip ? (
              <View style={styles.card}>
                <Text style={styles.h2}>{labels[trip.status]}</Text>
                <Text>
                  {trip.originName} → {trip.destinationName}
                </Text>
                <Text style={styles.strong}>Agreed fare {money(trip.fare)}</Text>
                {trip.driver_name && (
                  <Text>
                    {trip.driver_name} · {trip.colour} {trip.make} {trip.model} ·{' '}
                    {trip.registration}
                  </Text>
                )}
                {trip.pin && operational.includes(trip.status) && (
                  <Text>Pickup PIN {trip.pin}</Text>
                )}
                {map}
                {driver && workflow.includes(trip.status) && trip.status !== 'payment_due' && (
                  <>
                    {next === 'collected' && trip.pinRequired && (
                      <Field value={pin} set={verify} placeholder="Passenger PIN" />
                    )}
                    <Button
                      label={'Confirm · ' + (labels[next] || next)}
                      disabled={working}
                      on={() => run(() => action('advance', { booking: trip.id, step: next, pin }))}
                    />
                    <Button
                      secondary
                      label="Open navigation"
                      on={() =>
                        Linking.openURL(
                          'https://www.google.com/maps/dir/?api=1&destination=' +
                            (trip.status === 'riding'
                              ? trip.route.points.at(-1)
                              : trip.route.points[0]
                            ).join(','),
                        )
                      }
                    />
                  </>
                )}
                {!driver &&
                  ['payment_due', 'payment_failed'].includes(trip.status) &&
                  ['success', 'fail'].map((outcome) => (
                    <Button
                      key={outcome}
                      secondary={outcome === 'fail'}
                      disabled={working}
                      label={
                        outcome === 'success'
                          ? 'Pay demonstration fare'
                          : 'Simulate payment failure'
                      }
                      on={() =>
                        run(() =>
                          action('pay', {
                            booking: trip.id,
                            attempt: 'phone-' + Date.now(),
                            outcome,
                          }),
                        )
                      }
                    />
                  ))}
                {[
                  'scheduled',
                  'accepted',
                  'approaching',
                  'searching',
                  'arrived',
                  'waiting',
                ].includes(trip.status) && (
                  <Button
                    secondary
                    label={driver ? 'Release booking' : 'Cancel booking'}
                    disabled={working}
                    on={() =>
                      run(async () => {
                        await action('cancel', { booking: trip.id });
                        view('');
                      })
                    }
                  />
                )}
                {[
                  'closed',
                  'refunded',
                  'cancelled',
                  'no_driver',
                  'timeout',
                  'driver_cancelled',
                  'admin_cancelled',
                ].includes(trip.status) && <Button label="Return to home" on={() => view('')} />}
              </View>
            ) : driver ? (
              <View style={styles.card}>
                <Text style={styles.h2}>{job ? 'Incoming offer' : 'Waiting for requests'}</Text>
                {job && (
                  <>
                    <Text>
                      {job.originName || names[job.origin]} →{' '}
                      {job.destinationName || names[job.destination]}
                    </Text>
                    <Text>
                      {km(job.route.metres)} · {duration(job.route.seconds)} · {job.category}
                    </Text>
                    <Text>
                      Pickup {km(job.pickup_route.metres)} · {duration(job.pickup_route.seconds)}
                    </Text>
                    <Text>
                      Offer expires in{' '}
                      {Math.max(0, Math.ceil((Date.parse(job.expires) - Date.now()) / 1000))} s
                    </Text>
                    <Text>
                      Fare {money(job.fare)} · Commission {money(job.commission)}
                    </Text>
                    <Text style={styles.h2}>You earn {money(job.earnings)}</Text>
                    <Button
                      label="Accept"
                      disabled={working}
                      on={() =>
                        run(async () => {
                          await action('accept', { offer: job.id });
                          view(job.booking);
                        })
                      }
                    />
                    <Button
                      secondary
                      label="Decline"
                      disabled={working}
                      on={() => run(() => action('decline', { offer: job.id }))}
                    />
                  </>
                )}
              </View>
            ) : (
              <View style={styles.card}>
                <Text style={styles.h2}>Book a ride</Text>
                <Button secondary label={'From · ' + (names[a] || a)} on={() => choose('pickup')} />
                <Button
                  secondary
                  label={'To · ' + (names[b] || b)}
                  on={() => choose('destination')}
                />
                <Button
                  secondary
                  label="Use my location"
                  on={() =>
                    run(async () => {
                      if (!(await GPS.requestForegroundPermissionsAsync()).granted)
                        throw Error('Location permission is required.');
                      const p = await GPS.getCurrentPositionAsync();
                      const found = await req(
                        'places?lat=' + p.coords.latitude + '&lon=' + p.coords.longitude,
                      );
                      if (!found[0] || !c.areas.find((v: Item) => v.id === found[0].area)?.pickups)
                        throw Error('Outside the enabled pickup area.');
                      from(found[0].id);
                      places((v) => ({ ...v, [found[0].id]: found[0].name }));
                    })
                  }
                />
                <ScrollView horizontal>
                  {c.categories.map((x: Item) => (
                    <Button
                      secondary={cat !== x.id}
                      key={x.id}
                      label={x.name}
                      on={() => category(x.id)}
                    />
                  ))}
                </ScrollView>
                {map}
                {q && (
                  <>
                    <Text style={styles.h2}>{money(q.fare)}</Text>
                    <Text>
                      {km(q.route.metres)} · {duration(q.route.seconds)}
                    </Text>
                    <Button
                      disabled={working}
                      label="Request ride"
                      on={() =>
                        run(async () => {
                          const current =
                            Date.parse(q.expires) > Date.now()
                              ? q
                              : await req('actions/quote', {
                                  origin: a,
                                  destination: b,
                                  category: cat,
                                });
                          if (current.id !== q.id) {
                            quote(current);
                            throw Error('Quote refreshed. Review and request again.');
                          }
                          const bk = await action('book', { quote: q.id });
                          view(bk.id);
                        })
                      }
                    />
                  </>
                )}
              </View>
            )}
            {driver && (
              <Text style={styles.strong}>
                Recorded earnings{' '}
                {money((s.ledger || []).reduce((n: number, l: Item) => n + l.amount, 0))}
              </Text>
            )}
            <Button
              secondary
              label={history ? 'Hide journeys' : 'Journey history'}
              on={() => showHistory(!history)}
            />
            {history &&
              s.bookings.map((b: Item) => (
                <Button
                  secondary
                  key={b.id}
                  label={b.destinationName + ' · ' + labels[b.status]}
                  on={() => view(b.id)}
                />
              ))}
            <Button
              secondary
              label={alerts ? 'Disable local alerts' : 'Enable local alerts'}
              on={() =>
                run(async () => {
                  if (alerts) setAlerts(false);
                  else setAlerts((await Notifications.requestPermissionsAsync()).granted);
                })
              }
            />
            <Button
              secondary
              label="Sign out"
              on={() =>
                run(async () => {
                  await req('auth/logout', {});
                  await Store.deleteItemAsync(slot);
                  session('');
                  state(null);
                  view('');
                })
              }
            />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#f2f2f3' },
  wrap: {
    paddingHorizontal: 18,
    paddingTop: Platform.OS === 'android' ? 38 : 18,
    paddingBottom: 50,
    gap: 10,
  },
  kicker: { fontSize: 11, letterSpacing: 2, color: '#C0C0C0', fontWeight: '700' },
  brandPanel: {
    backgroundColor: '#111111',
    padding: 19,
    borderRadius: 13,
    overflow: 'hidden',
    gap: 5,
  },
  liveryCurve: {
    position: 'absolute',
    width: 210,
    height: 200,
    right: -140,
    bottom: -110,
    borderWidth: 10,
    borderColor: '#E30613',
    borderRadius: 100,
    transform: [{ scaleX: 1.8 }, { rotate: '-18deg' }],
  },
  h1: {
    fontSize: 38,
    lineHeight: 43,
    fontWeight: '900',
    fontStyle: 'italic',
    letterSpacing: -1.8,
    color: '#f4f4f5',
  },
  redWord: { color: '#E30613' },
  strapline: { color: 'white', fontSize: 15, fontWeight: '600' },
  serviceLine: { color: '#C0C0C0', fontSize: 12 },
  h2: { fontSize: 22, fontWeight: '700', color: '#111111' },
  sub: { color: '#505055' },
  strong: { fontSize: 17, fontWeight: '700', color: '#27272a' },
  card: {
    backgroundColor: 'white',
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#cfcfd2',
    gap: 10,
  },
  input: { color: '#18181c', borderWidth: 1, borderColor: '#aaaab0', padding: 11, borderRadius: 8 },
  btn: {
    backgroundColor: '#E30613',
    padding: 12,
    borderRadius: 8,
    marginRight: 3,
    justifyContent: 'center',
  },
  btnText: { color: '#fff', fontWeight: '700' },
  secondary: { backgroundColor: '#eeeef0' },
  secondaryText: { color: '#242427' },
  map: { height: 235, overflow: 'hidden', borderRadius: 10 },
  error: { color: '#772718', backgroundColor: '#ffeadc', padding: 9, borderRadius: 6 },
});
