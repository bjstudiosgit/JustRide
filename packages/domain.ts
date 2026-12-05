export type Coord = [number, number];
export type Route = { points: Coord[]; metres: number; seconds: number; source: string };
export const operational = [
  'accepted',
  'approaching',
  'arrived',
  'waiting',
  'collected',
  'riding',
  'destination',
];
export const workflow = [
  'accepted',
  'approaching',
  'arrived',
  'waiting',
  'collected',
  'riding',
  'destination',
  'payment_due',
];
export const labels: Record<string, string> = {
  searching: 'Finding your driver',
  scheduled: 'Scheduled',
  accepted: 'Driver assigned',
  approaching: 'On the way to pickup',
  arrived: 'At pickup',
  waiting: 'Waiting for passenger',
  collected: 'Passenger collected',
  riding: 'On the journey',
  destination: 'At destination',
  payment_due: 'Ready for payment',
  payment_failed: 'Payment needs attention',
  closed: 'Journey complete',
  refunded: 'Payment refunded',
  cancelled: 'Cancelled by passenger',
  driver_cancelled: 'Cancelled by driver',
  no_driver: 'No driver available',
  timeout: 'Search timed out',
  no_show: 'Passenger did not arrive',
  admin_cancelled: 'Cancelled by operations',
};
export const categories = [
  ['standard', 'Standard', 4, 100, 'Everyday rides with room for four.'],
  ['electric', 'Electric', 4, 108, 'A fully electric ride.'],
  ['executive', 'Executive', 4, 145, 'Extra comfort for your journey.'],
  ['six', 'Six-seater', 6, 145, 'Space for a group of six.'],
  ['eight', 'Eight-seater', 8, 175, 'Room for up to eight passengers.'],
  ['accessible', 'Wheelchair accessible', 4, 100, 'A vehicle with wheelchair access.'],
  ['premium', 'Premium', 4, 180, 'Our highest comfort category.'],
] as const;
export const requiredDocs = [
  'driving_licence',
  'hire_licence',
  'vehicle_licence',
  'insurance',
  'mot',
];
export const adminPerms: Record<string, string[]> = {
  admin: ['ops', 'finance', 'compliance', 'support', 'pricing'],
  operations: ['ops', 'support'],
  dispatcher: ['ops'],
  finance: ['finance'],
  compliance: ['compliance'],
  support: ['support'],
};
export const money = (p: number) =>
  new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(p / 100);
export function fares(
  r: { base: number; minimum: number; per_mile: number; per_minute: number; fee: number },
  metres: number,
  seconds: number,
  multiplier: number,
  discount: number,
  extra = { unit: 'mile', perKm: 0, extra: 0 },
) {
  const distance =
      extra.unit === 'km'
        ? Math.round((metres * extra.perKm) / 1000)
        : Math.round((metres * r.per_mile) / 1609.344),
    time = Math.round((seconds * r.per_minute) / 60);
  const subtotal =
    Math.max(r.minimum, Math.round(((r.base + distance + time) * multiplier) / 100) + r.fee) +
    extra.extra;
  const saving = Math.round((subtotal * discount) / 100);
  return {
    base: r.base,
    distance,
    time,
    fee: r.fee,
    minimum: r.minimum,
    multiplier,
    subtotal,
    saving,
    total: subtotal - saving,
  };
}
export function split(pence: number, basisPoints: number) {
  const commission = Math.round((pence * basisPoints) / 10000);
  return { commission, earnings: pence - commission };
}
