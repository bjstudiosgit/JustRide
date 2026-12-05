import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import type { Coord, Route } from '../packages/domain.ts';
type Edge = { to: number; way: string; metres: number; seconds: number };
type Raw = {
  nodes: Coord[];
  roads: [string, string, string, number, number[]][];
  turns: [string, number, string, string][];
};
const net: Raw = JSON.parse(
  gunzipSync(readFileSync(new URL('../database/network.json.gz', import.meta.url))).toString(),
);
export const distance = (a: Coord, b: Coord) =>
  Math.hypot(
    (a[0] - b[0]) * 111195,
    (a[1] - b[1]) * 111195 * Math.cos(((a[0] + b[0]) * Math.PI) / 360),
  );
const adj: Edge[][] = net.nodes.map(() => []);
const rules = new Map<string, [string, string][]>();
for (const [from, via, to, rule] of net.turns) {
  const k = via + ':' + from;
  rules.set(k, [...(rules.get(k) || []), [to, rule]]);
}
for (const [way, , kind, dir, ns] of net.roads) {
  const mph = kind.startsWith('motorway')
    ? 55
    : kind.startsWith('trunk')
      ? 34
      : kind.startsWith('primary')
        ? 23
        : kind === 'service'
          ? 9
          : 17;
  for (let i = 1; i < ns.length; i++) {
    const a = ns[i - 1],
      b = ns[i],
      metres = distance(net.nodes[a], net.nodes[b]),
      seconds = metres / (mph * 0.44704);
    if (dir !== -1) adj[a].push({ to: b, way, metres, seconds });
    if (dir !== 1) adj[b].push({ to: a, way, metres, seconds });
  }
}
// Snap public entrances to the two-way reachable town network. Parking aisles and
// isolated service loops in the extract can otherwise be closer than the road.
const reverse: number[][] = net.nodes.map(() => []);
adj.forEach((edges, n) => edges.forEach((e) => reverse[e.to].push(n)));
function reachable(start: number, back: boolean) {
  const seen = new Set<number>([start]),
    queue = [start];
  for (let i = 0; i < queue.length; i++)
    for (const n of back ? reverse[queue[i]] : adj[queue[i]].map((e) => e.to)) {
      if (!seen.has(n)) {
        seen.add(n);
        queue.push(n);
      }
    }
  return seen;
}
const anchor = net.roads.find((r) => r[2] === 'primary' && r[4].length > 12)![4][4];
const forward = reachable(anchor, false),
  back = reachable(anchor, true);
const cells = new Map<string, number[]>();
const cell = (v: number) => Math.floor(v * 500);
const streetNodes = new Set(
  net.roads
    .filter((r) => !['motorway', 'motorway_link', 'trunk', 'trunk_link', 'service'].includes(r[2]))
    .flatMap((r) => r[4]),
);
for (const n of forward) {
  if (!back.has(n) || !streetNodes.has(n)) continue;
  const p = net.nodes[n],
    key = cell(p[0]) + ':' + cell(p[1]);
  if (!cells.has(key)) cells.set(key, []);
  cells.get(key)!.push(n);
}
export function snap(p: Coord) {
  let found = -1,
    min = Infinity;
  const y = cell(p[0]),
    x = cell(p[1]);
  for (let radius = 0; radius <= 30; radius++) {
    for (let i = -radius; i <= radius; i++)
      for (let k = -radius; k <= radius; k++) {
        if (Math.max(Math.abs(i), Math.abs(k)) !== radius) continue;
        for (const n of cells.get(y + i + ':' + (x + k)) || []) {
          const d = distance(net.nodes[n], p);
          if (d < min) {
            min = d;
            found = n;
          }
        }
      }
    if (found >= 0 && min < radius * 125) break;
  }
  if (found < 0) throw new Error('No connected public street near this point.');
  return found;
}
type Place = { id: string; name: string; coord: Coord; area: string; owner?: string };
export const places: Place[] = JSON.parse(
  readFileSync(new URL('../database/places.json', import.meta.url), 'utf8'),
);
export const regions = JSON.parse(
  readFileSync(new URL('../public/data/boroughs.json', import.meta.url), 'utf8'),
);
const geoIndex = new Map(places.map((p) => [p.id, p]));
export const lookup = (id: string) => geoIndex.get(id);
type State = { at: number; key: string; cost: number; priority: number; way: string; prev: number };
class Queue {
  list: State[] = [];
  add(s: State) {
    let i = this.list.length;
    this.list.push(s);
    while (i) {
      const p = (i - 1) >> 1;
      if (this.list[p].priority <= s.priority) break;
      this.list[i] = this.list[p];
      i = p;
    }
    this.list[i] = s;
  }
  pop() {
    const top = this.list[0],
      last = this.list.pop()!;
    if (this.list.length) {
      let i = 0;
      while (i * 2 + 1 < this.list.length) {
        let j = i * 2 + 1;
        if (j + 1 < this.list.length && this.list[j + 1].priority < this.list[j].priority) j++;
        if (this.list[j].priority >= last.priority) break;
        this.list[i] = this.list[j];
        i = j;
      }
      this.list[i] = last;
    }
    return top;
  }
}
const cache = new Map<string, Route>();
export function route(a: Coord, b: Coord): Route | null {
  const start = snap(a),
    end = snap(b),
    ck = start + '/' + end;
  if (cache.has(ck)) return cache.get(ck)!;
  const q = new Queue(),
    best = new Map<string, number>(),
    parents = new Map<string, [string, number, number]>();
  q.add({ at: start, way: '', cost: 0, priority: 0, key: 'start', prev: -1 });
  while (q.list.length) {
    const s = q.pop();
    if (s.cost > (best.get(s.key) ?? Infinity)) continue;
    if (s.at === end) {
      let k = s.key,
        m = 0;
      const nodes = [end];
      while (parents.has(k)) {
        const [p, n, d] = parents.get(k)!;
        nodes.push(n);
        m += d;
        k = p;
      }
      const result = {
        points: nodes.reverse().map((n) => net.nodes[n]),
        metres: Math.round(m),
        seconds: Math.ceil(s.cost),
        source: 'Greater Manchester offline road network',
      };
      if (cache.size >= 1000) cache.clear();
      cache.set(ck, result);
      return result;
    }
    const turn = rules.get(s.at + ':' + s.way) || [];
    for (const e of adj[s.at]) {
      if (
        turn.some(([to, r]) =>
          r.startsWith('only_')
            ? e.way !== to
            : r === 'no_u_turn'
              ? e.way === to && e.to === s.prev
              : e.way === to,
        )
      )
        continue;
      const key = e.to + ':' + e.way + ':' + s.at,
        cost = s.cost + e.seconds + (e.way === s.way ? 0 : 3);
      if (cost >= (best.get(key) ?? Infinity)) continue;
      best.set(key, cost);
      parents.set(key, [s.key, s.at, e.metres]);
      q.add({
        at: e.to,
        way: e.way,
        cost,
        priority: cost + distance(net.nodes[e.to], net.nodes[end]) / 25,
        key,
        prev: s.at,
      });
    }
  }
  return null;
}
export function interpolate(r: Route, f: number): Coord {
  let remaining = Math.min(1, Math.max(0, f)) * r.metres;
  for (let i = 1; i < r.points.length; i++) {
    const a = r.points[i - 1],
      b = r.points[i],
      len = distance(a, b);
    if (len && remaining <= len)
      return [a[0] + ((b[0] - a[0]) * remaining) / len, a[1] + ((b[1] - a[1]) * remaining) / len];
    remaining -= len;
  }
  return r.points.at(-1)!;
}
export function remember(p: Place & { owner: string }) {
  geoIndex.set(p.id, p);
  return p;
}
export function clearRemembered(id: string) {
  geoIndex.delete(id);
}
export function areaAt(p: Coord): string | null {
  const inside = (ring: number[][]) => {
    let inRing = false;
    for (let i = 0, k = ring.length - 1; i < ring.length; k = i++) {
      const [xi, yi] = ring[i],
        [xk, yk] = ring[k];
      if (yi > p[0] !== yk > p[0] && p[1] < ((xk - xi) * (p[0] - yi)) / (yk - yi) + xi)
        inRing = !inRing;
    }
    return inRing;
  };
  for (const f of regions.features) {
    const polygons =
      f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    if (polygons.some((rings: number[][][]) => inside(rings[0]) && !rings.slice(1).some(inside)))
      return f.properties.id;
  }
  return null;
}
export const roadAccess = (p: Coord) => net.nodes[snap(p)];
export async function journeyRoute(a: Coord, b: Coord): Promise<Route | null> {
  const url = process.env.OSRM_BASE_URL;
  if (!url) return route(a, b);
  const base = new URL(url);
  base.pathname =
    base.pathname.replace(/\/$/, '') +
    '/route/v1/driving/' +
    [a, b].map((p) => p[1] + ',' + p[0]).join(';');
  base.search = 'overview=full&geometries=geojson&steps=false';
  try {
    const response = await fetch(base, { signal: AbortSignal.timeout(4500) });
    if (!response.ok) throw Error('Routing provider unavailable.');
    const v = (await response.json()) as any;
    const r = v.routes?.[0];
    if (v.code === 'NoRoute') return null;
    if (
      v.code !== 'Ok' ||
      !r?.geometry?.coordinates?.length ||
      !Number.isFinite(r.distance) ||
      !Number.isFinite(r.duration)
    )
      throw Error('Invalid provider route.');
    return {
      points: r.geometry.coordinates.map(([x, y]: number[]) => [y, x]),
      metres: Math.round(r.distance),
      seconds: Math.round(r.duration),
      source: 'Configured OSRM road routing',
    };
  } catch {
    return route(a, b);
  }
}
