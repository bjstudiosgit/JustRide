import { db, initialise, one, rows, tx, type DB } from './db.ts';
import { seed } from './seed.ts';
import { remember } from './routing.ts';
import { tick } from './engine.ts';

// Pin inserts are ordered by the same dispatch write lock as all booking commands.
let lastPin = 0n;
export async function syncPins(d: DB = db) {
  for (const p of await rows(d, 'SELECT * FROM private_places WHERE sync_id>$1 ORDER BY sync_id', [
    lastPin.toString(),
  ])) {
    remember({ id: p.id, name: p.name, coord: p.coord, owner: p.owner, area: p.area });
    if (BigInt(p.sync_id) > lastPin) lastPin = BigInt(p.sync_id);
  }
}
export async function initialiseApp() {
  await initialise();
  await seed();
  await syncPins();
}
export async function changed(d: DB) {
  await d.query('UPDATE dispatch_clock SET revision=revision+1 WHERE singleton');
}
export async function hostedClock() {
  const clock = await one(
    db,
    "SELECT revision::text, last_tick <= now() - interval '4 seconds' AS due FROM dispatch_clock WHERE singleton",
  );
  if (!clock.due) return clock.revision as string;
  return tx(async (d) => {
    const claimed = await one(
      d,
      "UPDATE dispatch_clock SET last_tick=clock_timestamp() WHERE singleton AND last_tick <= clock_timestamp() - interval '4 seconds' RETURNING revision",
    );
    if (claimed) {
      await syncPins(d);
      if (await tick(d)) await changed(d);
    }
    return (await one(d, 'SELECT revision::text FROM dispatch_clock WHERE singleton'))
      .revision as string;
  });
}
