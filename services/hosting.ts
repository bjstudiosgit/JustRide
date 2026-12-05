import { createHmac, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

export const hosted = process.env.JUSTRIDE_HOSTED === '1';
export function sameSecret(a: string, b: string) {
  const left = Buffer.from(a),
    right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
const cookieName = '__Host-justride-demo';
function signExpiry(expiry: string, key: string, scope = 'justride-demo-access:') {
  return createHmac('sha256', key)
    .update(scope + expiry)
    .digest('base64url');
}
export function hasDemoAccess(req: IncomingMessage, res: ServerResponse, local: boolean) {
  if (local && !hosted) return true;
  const key = process.env.DEMO_ACCESS_KEY;
  if (!key || key.length < 20) return false;
  const header = req.headers['x-demo-key'];
  if (typeof header === 'string' && sameSecret(header, key)) {
    if (hosted) {
      const expiry = String(Math.floor(Date.now() / 1000) + 8 * 3600);
      res.setHeader(
        'Set-Cookie',
        cookieName +
          '=' +
          expiry +
          '.' +
          signExpiry(expiry, key) +
          '; Path=/; Max-Age=28800; HttpOnly; Secure; SameSite=Strict',
      );
    }
    return true;
  }
  if (!hosted) return false;
  const cookies = (req.headers.cookie || '').split(';').map((c) => c.trim());
  // A demo already open during the rename can use its original cookie until expiry.
  return [
    [cookieName, 'justride-demo-access:'],
    ['__Host-directride-demo', 'directride-demo-access:'],
  ].some(([name, scope]) => {
    const value = cookies.find((c) => c.startsWith(name + '='))?.slice(name.length + 1);
    if (!value) return false;
    const [expiry, signature] = value.split('.');
    return (
      /^\d{10,12}$/.test(expiry) &&
      Number(expiry) > Date.now() / 1000 &&
      typeof signature === 'string' &&
      sameSecret(signature, signExpiry(expiry, key, scope))
    );
  });
}
