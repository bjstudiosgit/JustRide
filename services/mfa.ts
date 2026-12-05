import { randomBytes, createHmac, timingSafeEqual } from 'node:crypto';
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function newTOTP() {
  return Array.from(randomBytes(32), (b) => alphabet[b % 32]).join('');
}
export function otp(secret: string, time = Date.now()) {
  let bits = '';
  for (const c of secret) bits += alphabet.indexOf(c).toString(2).padStart(5, '0');
  const key = Buffer.alloc(Math.floor(bits.length / 8));
  for (let i = 0; i < key.length; i++) key[i] = parseInt(bits.slice(i * 8, i * 8 + 8), 2);
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(time / 30000)));
  const digest = createHmac('sha1', key).update(counter).digest(),
    offset = digest[digest.length - 1] & 15;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1000000).padStart(6, '0');
}
export function validStep(secret: string, code: any, previous: number) {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return 0;
  const now = Math.floor(Date.now() / 30000);
  return (
    [now, now - 1, now + 1].find(
      (n) =>
        n > previous && timingSafeEqual(Buffer.from(code), Buffer.from(otp(secret, n * 30000))),
    ) || 0
  );
}
