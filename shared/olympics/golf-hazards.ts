import { contours } from './golf-contours';
import type { GolfHole, Oval, Spot } from './golf-course';
import { randomOf, wave } from './math';

type Kind = 'water' | 'sand';
type Paths = readonly (readonly Spot[])[];
const cache = new WeakMap<readonly Oval[], Paths>();
const padding = { water: 19, sand: 8 } as const;

/** Blend the footprints into one field before tracing the shore. A stream can
 * bend across several lobes without a seam. In a bunker the long axis bows
 * around a grassy tongue, with one end broader than the other. */
function carve(oval: Oval, water: boolean, seed: number) {
  const rnd = randomOf(seed);
  const { x, y, rx, ry } = oval;
  const width = Math.min(rx, ry), span = Math.max(rx, ry);
  const bend = (rnd() > .5 ? 1 : -1) * (water ? .25 + rnd() * .19 : .47 + rnd() * .52);
  const tilt = rnd() * .48 - .24, neck = rnd() * .75 - .375, phase = rnd();
  const scale = Math.min(water ? 7.25 : 2.25, width * .22);
  return (px: number, py: number) => {
    const u = (rx > ry ? px - x : py - y) / span;
    const v = (rx > ry ? py - y : px - x) / width;
    const t = (u - neck) * 2.65;
    const pinch = (water ? .1 : .22) / (1 + t * t);
    const u2 = Math.min(1, u * u);
    const bow = bend * (u2 * (1.9 - .9 * u2) - .43) + tilt * u;
    const w = (v - bow * Math.min(1, 24 / width)) / (1 - pinch + tilt * u * .52);
    const curve = (1 - Math.sqrt(u * u + w * w)) * width;
    // Two wavelengths follow different bearings for irregular headlands,
    // sheltered coves and smaller changes in the bank.
    const a = (px - x) / scale, b = (py - y) / scale;
    const ripple = wave(.083 * a + .071 * b + phase) * .78
      + wave(.14 * b - .058 * a - phase) * .57 + wave(.21 * a + .096 * b) * .26;
    return curve + scale * (water ? ripple * .77 - .09 : ripple * .32 + .17);
  };
}

function smooth(loop: Spot[]) {
  return loop.map((pt, i) => {
    const a = loop[(i + loop.length - 1) % loop.length]!, b = loop[(i + 1) % loop.length]!;
    return { x: (a.x + 2 * pt.x + b.x) / 4, y: (a.y + 2 * pt.y + b.y) / 4 };
  });
}

/** Those same vertices are used by the Worker, the 3D turf and the minimap.
 * Sample only small rectangles around the features and cache each layout. */
export function hazardPaths(hole: GolfHole, kind: Kind): Paths {
  const ovals = hole[kind];
  if (!ovals.length) return [];
  const cached = cache.get(ovals);
  if (cached) return cached;
  const water = kind === 'water', step = water ? 2 : .8, pad = padding[kind];
  const left = Math.min(...ovals.map(o => o.x - o.rx)) - pad;
  const top = Math.min(...ovals.map(o => o.y - o.ry)) - pad;
  const cols = 1 + Math.ceil((Math.max(...ovals.map(o => o.x + o.rx)) + pad - left) / step);
  const rows = 1 + Math.ceil((Math.max(...ovals.map(o => o.y + o.ry)) + pad - top) / step);
  const field = new Float32Array(rows * cols).fill(-1000);
  const blend = water ? 15 : 4.2;
  ovals.forEach((o, index) => {
    const value = carve(o, water, hole.id * 67 + index);
    const x0 = Math.floor((o.x - o.rx - pad + 1 - left) / step), x1 = Math.ceil((o.x + o.rx + pad - 1 - left) / step);
    const y0 = Math.floor((o.y - o.ry - pad + 1 - top) / step), y1 = Math.ceil((o.y + o.ry + pad - 1 - top) / step);
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      const x = left + i * step, y = top + j * step;
      const extra = Math.min(6, Math.min(o.rx, o.ry) * .35);
      const dx = (x - o.x) / (o.rx + extra), dy = (y - o.y) / (o.ry + extra);
      // Preserve a strip of rough between the hazard and the island's edge.
      const limit = (1 - Math.sqrt(dx * dx + dy * dy)) * (Math.min(o.rx, o.ry) + extra);
      const a = field[j * cols + i]!, b = Math.min(limit, value(x, y));
      const overlap = Math.max(0, blend - Math.abs(a - b));
      field[j * cols + i] = Math.max(a, b) + overlap * overlap / (4 * blend);
    }
  });
  const paths = contours(field, cols, left, top, step).filter(loop => loop.length >= 18);
  for (let i = 0; i < paths.length; i++) {
    let loop = paths[i]!;
    const passes = Math.min(water ? 9 : 12, Math.floor(loop.length / 5));
    for (let pass = 0; pass < passes; pass++) loop = smooth(loop);
    paths[i] = loop;
  }
  cache.set(ovals, paths);
  return paths;
}

/** Skip tracing distant banks during server replay. An even-odd crossing
 * test keeps a dry island inside a lake playable. */
export function insideHazard(hole: GolfHole, kind: Kind, point: Spot): boolean {
  const pad = padding[kind];
  if (!hole[kind].some(o => Math.abs(o.x - point.x) <= o.rx + pad && Math.abs(o.y - point.y) <= o.ry + pad)) return false;
  let inside = false;
  for (const path of hazardPaths(hole, kind)) {
    let a = path[path.length - 1]!;
    for (const b of path) {
      if ((a.y > point.y) !== (b.y > point.y)
        && point.x < a.x + (b.x - a.x) * (point.y - a.y) / (b.y - a.y)) inside = !inside;
      a = b;
    }
  }
  return inside;
}
