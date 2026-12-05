import { hosted, hasDemoAccess, sameSecret } from './hosting.ts';
import { changed, hostedClock, syncPins } from './runtime.ts';
import { type IncomingMessage, type ServerResponse } from 'node:http';
import { stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { resolve, extname, sep } from 'node:path';
import {
  one,
  rows,
  tx,
  db,
  secret,
  hash,
  uid,
  passhash,
  matches,
  type Row,
  type DB,
} from './db.ts';
import { Problem, ensure, activeSql, j } from './engine.ts';
import { act, str } from './actions.ts';
import { state, catalog, detail, receipt, perm } from './state.ts';
import { personas, settings } from './seed.ts';
import { places, lookup, distance } from './routing.ts';
import { validStep } from './mfa.ts';
import { labels, adminPerms } from '../packages/domain.ts';
const host = process.env.HOST || '127.0.0.1';
const local = !hosted && ['127.0.0.1', 'localhost', '::1'].includes(host);
const root = resolve('dist'),
  publicRoot = resolve('public'),
  peers = new Map<ServerResponse, { expires: number }>(),
  limits = new Map<string, { since: number; n: number }>();
export function broadcast() {
  for (const [r, s] of peers) {
    if (s.expires <= Date.now()) r.end();
    else r.write('data: change\n\n');
  }
}
async function body(req: IncomingMessage) {
  let size = 0;
  const parts = [];
  for await (const b of req) {
    size += b.length;
    ensure(size < 32768, 413, 'Request too large.');
    parts.push(b);
  }
  try {
    const v = JSON.parse(Buffer.concat(parts).toString() || '{}');
    ensure(v && typeof v === 'object' && !Array.isArray(v), 422, 'Invalid body.');
    return v as Row;
  } catch {
    throw new Problem(400, 'Expected a JSON object.');
  }
}
function send(res: ServerResponse, value: any, status = 200, type = 'application/json') {
  res.statusCode = status;
  res.setHeader('Content-Type', type + '; charset=utf-8');
  res.end(type === 'application/json' ? JSON.stringify(value ?? {}) : value);
}
function throttle(k: string, n: number, ms: number) {
  const now = Date.now();
  let v = limits.get(k);
  if (!v || now - v.since >= ms) {
    v = { since: now, n: 0 };
    limits.set(k, v);
  }
  ensure(++v.n <= n, 429, 'Too many attempts. Try again later.');
}
async function session(d: DB, id: string) {
  const key = secret();
  await d.query("INSERT INTO sessions VALUES($1,$2,now()+interval '8 hours')", [hash(key), id]);
  return { token: key };
}
const user = async (req: IncomingMessage) =>
  one(
    db,
    'SELECT u.*,s.expires AS session_expires FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires>now() AND u.active',
    [hash((req.headers.authorization || '').replace(/^Bearer /, ''))],
  );
function csv(data: Row[], keys: string[]) {
  return [keys, ...data.map((r) => keys.map((k) => r[k] ?? ''))]
    .map((row) =>
      row
        .map((v) => {
          const raw = String(v);
          return (
            '"' +
            (/^[=+@\t\r]/.test(raw) || (/^-/.test(raw) && !Number.isFinite(Number(raw)))
              ? "'"
              : '') +
            raw.replaceAll('"', '""') +
            '"'
          );
        })
        .join(','),
    )
    .join('\r\n');
}
export function pruneLocalConnections() {
  for (const [k, v] of limits) if (Date.now() - v.since > 900000) limits.delete(k);
  for (const [r, s] of peers) {
    if (s.expires <= Date.now()) r.end();
    else r.write(': keepalive\n\n');
  }
}
export function closeStreams() {
  for (const r of peers.keys()) r.end();
}
export async function handle(req: IncomingMessage, res: ServerResponse) {
  try {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    const url = new URL(req.url || '/', 'http://localhost'),
      path = url.pathname,
      method = req.method;
    if (local) {
      const hostname = new URL('http://' + req.headers.host).hostname;
      ensure(
        ['localhost', '127.0.0.1', '[::1]'].includes(hostname),
        403,
        'Unrecognised local host.',
      );
    }
    if (!path.startsWith('/api/')) {
      ensure(method === 'GET' || method === 'HEAD', 405, 'Method unavailable.');
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
      );
      const selected =
        path.startsWith('/regional-tiles/') || path.startsWith('/data/') ? publicRoot : root;
      let f = resolve(selected, '.' + decodeURIComponent(path));
      ensure(f === selected || f.startsWith(selected + sep), 404, 'File not found.');
      if (!extname(f)) f = resolve(root, 'index.html');
      const info = await stat(f).catch(() => null);
      ensure(info?.isFile(), 404, 'File not found.');
      const types: Record<string, string> = {
        '.html': 'text/html',
        '.js': 'text/javascript',
        '.css': 'text/css',
        '.json': 'application/json',
        '.png': 'image/png',
        '.webp': 'image/webp',
        '.svg': 'image/svg+xml',
        '.woff2': 'font/woff2',
      };
      res.setHeader('Content-Type', types[extname(f)] || 'application/octet-stream');
      res.setHeader('Cache-Control', extname(f) === '.html' ? 'no-cache' : 'public, max-age=86400');
      if (method === 'HEAD') res.end();
      else createReadStream(f).pipe(res);
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    const edgeIp = hosted ? req.headers['x-vercel-forwarded-for'] : null;
    const ip =
      (typeof edgeIp === 'string' ? edgeIp.split(',')[0] : req.socket.remoteAddress) || 'local';
    if (hosted && limits.size > 2000) pruneLocalConnections();
    if (method === 'POST') {
      ensure(
        !req.headers.origin ||
          req.headers.origin === 'http://' + req.headers.host ||
          req.headers.origin === 'https://' + req.headers.host,
        403,
        'Origin is not permitted.',
      );
      ensure(
        req.headers['content-type']?.startsWith('application/json'),
        415,
        'Send application/json.',
      );
      throttle('write:' + ip, 900, 60000);
    }
    if (path === '/api/health') {
      if (hosted) await one(db, 'SELECT 1');
      send(res, { mode: 'demo', region: 'Greater Manchester', launch: 'Tameside' });
      return;
    }
    if (path === '/api/dispatch-tick' && hosted && method === 'GET') {
      const key = process.env.CRON_SECRET;
      ensure(
        key && sameSecret(req.headers.authorization || '', 'Bearer ' + key),
        403,
        'Scheduler access required.',
      );
      send(res, { revision: await hostedClock() });
      return;
    }
    if (path === '/api/catalog') {
      send(res, await catalog());
      return;
    }
    if (path === '/api/places') {
      const term = (url.searchParams.get('q') || '').toLowerCase().trim().slice(0, 90),
        area = url.searchParams.get('area'),
        ids = (url.searchParams.get('ids') || '').split(',').filter(Boolean).slice(0, 40);
      if (ids.length) {
        if (hosted) await syncPins();
        const u = await user(req);
        send(
          res,
          ids
            .map(lookup)
            .filter((p) => p && (!p.owner || p.owner === u?.id || (u && perm(u, 'ops'))))
            .map(({ owner, ...p }: any) => p),
        );
        return;
      }
      const lat = url.searchParams.get('lat'),
        lon = url.searchParams.get('lon');
      if (lat && lon) {
        const c: [number, number] = [Number(lat), Number(lon)];
        ensure(c.every(Number.isFinite), 422, 'Invalid coordinates.');
        let nearest = null,
          min = 2000;
        for (const p of places) {
          const d = distance(p.coord, c);
          if (d < min) {
            nearest = p;
            min = d;
          }
        }
        send(res, nearest ? [nearest] : []);
        return;
      }
      send(
        res,
        places
          .filter(
            (p) =>
              (!area || p.area === area) && (p.name + ' ' + p.area).toLowerCase().includes(term),
          )
          .slice(0, 25),
      );
      return;
    }
    if (path === '/api/share') {
      const b = await one(
        db,
        `SELECT b.status,b.progress,d.location,d.simulated,q.destination FROM bookings b JOIN drivers d ON d.id=b.driver JOIN quotes q ON q.id=b.quote WHERE b.share_hash=$1 AND b.share_expires>now() AND b.status IN (` +
          activeSql +
          ')',
        [hash(url.searchParams.get('key') || '')],
      );
      ensure(b, 404, 'This journey link has expired.');
      if (hosted) await syncPins();
      send(res, {
        status: labels[b.status],
        location: b.location,
        simulated: b.simulated,
        destination: lookup(b.destination)?.name,
      });
      return;
    }
    if (path.startsWith('/api/auth/') && method === 'POST') {
      const data = await body(req);
      const op = path.slice(10);
      throttle('auth:' + ip, 120, 900000);
      ensure(
        hasDemoAccess(req, res, local),
        403,
        'Enter the demonstration access key from your host.',
      );
      const reply = await tx(async (d) => {
        if (op === 'demo') {
          const p = personas.find((p) => p[0] === data.persona);
          ensure(p, 422, 'Choose a demonstration persona.');
          return session(d, p[0]);
        }
        if (op === 'logout') {
          await d.query('DELETE FROM sessions WHERE token_hash=$1', [
            hash((req.headers.authorization || '').replace(/^Bearer /, '')),
          ]);
          return {};
        }
        if (op === 'reset') {
          const r = await one(
            d,
            'DELETE FROM recovery WHERE token_hash=$1 AND expires>now() RETURNING user_id',
            [hash(str(data.code))],
          );
          ensure(r, 403, 'Recovery code unavailable.');
          await d.query('UPDATE users SET password=$2 WHERE id=$1', [
            r.user_id,
            passhash(str(data.password, 12, 128)),
          ]);
          await d.query('DELETE FROM sessions WHERE user_id=$1', [r.user_id]);
          return {};
        }
        const login = str(data.login, 3, 200).toLowerCase();
        if (op === 'register') {
          ensure(
            /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(login) || /^\+\d{10,15}$/.test(login),
            422,
            'Use an email or an international phone number.',
          );
          const role = data.role === 'driver' ? 'driver' : 'customer',
            id = uid();
          await d.query('INSERT INTO users(id,name,login,password,role) VALUES($1,$2,$3,$4,$5)', [
            id,
            str(data.name, 2, 80),
            login,
            passhash(str(data.password, 12, 128)),
            role,
          ]);
          if (role === 'driver')
            await d.query("INSERT INTO drivers(id,area) VALUES($1,'tameside')", [id]);
          if (hosted) await changed(d);
          return session(d, id);
        }
        if (op === 'recover') {
          ensure(!hosted, 503, 'Contact the demonstration host for account recovery.');
          const u = await one(d, 'SELECT id FROM users WHERE login=$1 AND active AND NOT demo', [
            login,
          ]);
          if (u) {
            const key = secret();
            await d.query('DELETE FROM recovery WHERE user_id=$1', [u.id]);
            await d.query("INSERT INTO recovery VALUES($1,$2,now()+interval '15 minutes')", [
              hash(key),
              u.id,
            ]);
            console.info('Local demo recovery delivery for ' + login + ': ' + key);
          }
          return {
            message:
              'For a registered test account, a code was delivered to the local development console.',
          };
        }
        if (op === 'login') {
          throttle('login:' + ip + ':' + login, 15, 900000);
          const u = await one(d, 'SELECT * FROM users WHERE login=$1 AND active', [login]);
          ensure(
            u?.password && matches(str(data.password, 1, 128), u.password),
            401,
            'Sign-in details did not match.',
          );
          if (adminPerms[u.role]) {
            const m = await one(d, 'SELECT * FROM staff_auth WHERE user_id=$1', [u.id]);
            const step = m && validStep(m.totp, data.otp, Number(m.last_step));
            ensure(step, 401, 'Enter a fresh authenticator code.');
            await d.query('UPDATE staff_auth SET last_step=$2 WHERE user_id=$1', [u.id, step]);
          }
          return session(d, u.id);
        }
        throw new Problem(404, 'Unknown authentication operation.');
      });
      send(res, hosted && 'token' in reply ? { ...reply, accessCookie: true } : reply);
      return;
    }
    const u = await user(req);
    ensure(u, 401, 'Sign in to continue.');
    if (hosted && path === '/api/events' && method === 'GET') {
      send(res, { transport: 'poll', revision: await hostedClock(), intervalMs: 3000 });
      return;
    }
    if (hosted) {
      await hostedClock();
      await syncPins();
    }
    if (path === '/api/state' && method === 'GET') {
      send(res, await state(u));
      return;
    }
    if (path === '/api/events' && method === 'GET') {
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('X-Accel-Buffering', 'no');
      res.write('data: ready\n\n');
      peers.set(res, { expires: +new Date(u.session_expires) });
      res.on('close', () => peers.delete(res));
      return;
    }
    if (path.startsWith('/api/bookings/') && method === 'GET') {
      const [, , , id, part] = path.split('/');
      const b = await detail(db, id, u);
      if (part === 'receipt') {
        res.setHeader(
          'Content-Disposition',
          'attachment; filename="DirectRide-receipt-' + id + '.txt"',
        );
        send(res, receipt(b, (await settings()).brand.name), 200, 'text/plain');
      } else send(res, b);
      return;
    }
    if (path === '/api/export' && method === 'GET') {
      const type = url.searchParams.get('type');
      let data: Row[] = [],
        keys: string[] = [];
      if (type === 'ledger') {
        ensure(perm(u, 'finance') || u.role === 'driver', 403, 'Finance access required.');
        data = await rows(
          db,
          'SELECT l.* FROM ledger l JOIN bookings b ON l.booking=b.id' +
            (u.role === 'driver' ? " WHERE b.driver=$1 AND l.account='driver_payable'" : '') +
            ' ORDER BY l.id',
          u.role === 'driver' ? [u.id] : [],
        );
        keys = ['booking', 'at', 'kind', 'account', 'amount'];
      } else {
        ensure(perm(u, 'ops') || perm(u, 'finance'), 403, 'Operations access required.');
        data = await rows(
          db,
          'SELECT b.id,b.created,b.status,q.area,q.category,q.fare,b.commission,b.earnings FROM bookings b JOIN quotes q ON q.id=b.quote ORDER BY b.created',
        );
        keys = ['id', 'created', 'area', 'category', 'status', 'fare', 'commission', 'earnings'];
      }
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="DirectRide-' + (type === 'ledger' ? 'ledger' : 'bookings') + '.csv"',
      );
      send(res, csv(data, keys), 200, 'text/csv');
      return;
    }
    if (path.startsWith('/api/actions/') && method === 'POST') {
      const name = path.slice(13),
        data = await body(req);
      const result = await tx(async (d) => {
        if (hosted) await syncPins(d);
        const result = await act(d, u, name, data);
        if (hosted && name !== 'quote') await changed(d);
        if (!['quote', 'gps'].includes(name))
          await d.query('INSERT INTO audit(actor,action,detail) VALUES($1,$2,$3)', [
            u.id,
            name,
            j({ booking: data.booking || null, driver: data.driver || null }),
          ]);
        return result;
      });
      if (name !== 'quote') broadcast();
      send(res, result ?? {});
      return;
    }
    throw new Problem(404, 'Endpoint not found.');
  } catch (e: any) {
    if (res.headersSent) {
      res.end();
      return;
    }
    const status = e instanceof Problem ? e.status : e.code === '23505' ? 409 : 500;
    if (status === 500) console.error(e);
    send(
      res,
      {
        error:
          status === 500
            ? 'The operation could not be completed.'
            : e.code === '23505'
              ? 'This record already exists.'
              : e.message,
      },
      status,
    );
  }
}
