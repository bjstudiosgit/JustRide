import { createHmac, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

export const hosted = process.env.DIRECTRIDE_HOSTED === '1';
export function sameSecret(a: string, b: string) {
  const left = Buffer.from(a),
    right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
const cookieName = '__Host-directride-demo';
function signExpiry(expiry: string, key: string) {
  return createHmac('sha256', key)
    .update('directride-demo-access:' + expiry)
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
  const value = (req.headers.cookie || '')
    .split(';')
    .map((s) => s.trim())
    .find((s) => s.startsWith(cookieName + '='))
    ?.slice(cookieName.length + 1);
  if (!value) return false;
  const [expiry, signature] = value.split('.');
  return (
    /^\d{10,12}$/.test(expiry) &&
    Number(expiry) > Date.now() / 1000 &&
    typeof signature === 'string' &&
    sameSecret(signature, signExpiry(expiry, key))
  );
}
