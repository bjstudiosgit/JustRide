import test from 'node:test';
import assert from 'node:assert/strict';
import { fares, split } from '../packages/domain.ts';
import { lookup, route } from '../services/routing.ts';
test('integer fare and commission examples', () => {
  for (const [p, rate, platform, driver] of [
    [1000, 1000, 100, 900],
    [1000, 1500, 150, 850],
    [2000, 1000, 200, 1800],
    [5000, 1000, 500, 4500],
    [10000, 1000, 1000, 9000],
  ])
    assert.deepEqual(split(p, rate), { commission: platform, earnings: driver });
  assert.equal(
    fares({ base: 260, minimum: 550, per_mile: 165, per_minute: 19, fee: 30 }, 100, 5, 100, 10)
      .total,
    495,
  );
});
test('directed Greater Manchester graph returns connected road geometry in each direction', () => {
  const a = lookup('ashton')!,
    b = lookup('stalybridge')!;
  for (const [x, y] of [
    [a, b],
    [b, a],
  ]) {
    const r = route(x.coord, y.coord)!;
    assert.ok(r.points.length > 10);
    assert.ok(r.metres > 700);
    assert.ok(Math.abs(r.points[0][0] - x.coord[0]) < 0.005);
  }
});
