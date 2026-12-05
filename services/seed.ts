import { db, one, tx, type DB } from './db.ts';
import { categories, requiredDocs } from '../packages/domain.ts';
import { lookup, regions } from './routing.ts';
export const personas = [
  ['rider', 'Robin Vale', 'customer'],
  ['driver-a', 'Morgan Reed', 'driver'],
  ['driver-b', 'Avery Lane', 'driver'],
  ['driver-c', 'Kit Rowan', 'driver'],
  ['control', 'Demo administrator', 'admin'],
];
export async function seed() {
  await tx(async (d) => {
    // With an empty database there is no dispatch row to lock on first seed.
    if (process.env.DATABASE_URL) await d.query('SELECT pg_advisory_xact_lock(49184, 2)');
    if (await one(d, "SELECT key FROM settings WHERE key='dispatch'")) return;
    await d.query("INSERT INTO settings VALUES ('dispatch',$1),('brand',$2)", [
      JSON.stringify({
        strategy: 'broadcast',
        radius: 3000,
        expansion: 2200,
        countdown: 45,
        timeout: 180,
      }),
      JSON.stringify({
        name:
          process.env.BRAND_NAME && process.env.BRAND_NAME !== 'DirectRide'
            ? process.env.BRAND_NAME
            : 'JUST RIDE',
        colour: '#E30613',
      }),
    ]);
    for (const f of regions.features)
      await d.query('INSERT INTO areas(id,name,bounds,pickups) VALUES($1,$2,$3,$4)', [
        f.properties.id,
        f.properties.name,
        JSON.stringify(f.geometry),
        f.properties.id === 'tameside',
      ]);
    for (const [id, name, seats, mul, desc] of categories) {
      await d.query('INSERT INTO categories VALUES ($1,$2,$3,$4,$5)', [id, name, seats, mul, desc]);
      await d.query(
        'INSERT INTO pricing(area,category,base,minimum,per_mile,per_minute,fee,commission) SELECT id,$1,260,550,165,19,30,1000 FROM areas',
        [id],
      );
    }
    await d.query("INSERT INTO promotions VALUES ('FIRST10',10,true)");
    for (const [id, name, role] of personas) {
      await d.query('INSERT INTO users(id,login,name,role,demo) VALUES($1,$2,$3,$4,true)', [
        id,
        id + '@justride.invalid',
        name,
        role,
      ]);
    }
    const fleet = [
      [
        'driver-a',
        'Market',
        'market',
        'Toyota',
        'Corolla',
        'Silver',
        'DEMO A',
        4,
        ['standard', 'executive', 'premium'],
        false,
      ],
      [
        'driver-b',
        'Ashton West',
        'ashton-west',
        'Kia',
        'Niro EV',
        'Blue',
        'DEMO B',
        4,
        ['standard', 'electric'],
        false,
      ],
      [
        'driver-c',
        'Stalybridge',
        'stalybridge',
        'Ford',
        'Tourneo',
        'Grey',
        'DEMO C',
        8,
        ['standard', 'accessible', 'six', 'eight'],
        true,
      ],
    ] as const;
    for (const [id, , place, make, model, colour, registration, seats, cats, accessible] of fleet) {
      await d.query(
        "INSERT INTO drivers(id,area,approval,online,simulated,location,updated) VALUES($1,'tameside','approved',true,true,$2,now())",
        [id, JSON.stringify(lookup(place)!.coord)],
      );
      await d.query('INSERT INTO availability(driver) VALUES ($1)', [id]);
      await d.query('INSERT INTO vehicles VALUES($1,$2,$3,$4,$5,$6,$7,$8)', [
        id,
        make,
        model,
        colour,
        registration,
        seats,
        JSON.stringify(cats),
        accessible,
      ]);
      for (const doc of requiredDocs)
        await d.query("INSERT INTO documents VALUES ($1,$2,'DEMO ONLY',CURRENT_DATE+365,true)", [
          id,
          doc,
        ]);
    }
  });
}
export async function settings(d: DB = db) {
  return Object.fromEntries(
    (await d.query('SELECT * FROM settings')).rows.map((r) => [r.key, r.value]),
  );
}
