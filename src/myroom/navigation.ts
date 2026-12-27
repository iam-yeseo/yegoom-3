import { footprint, ids, piece, point, tile, type Layout, type Point } from './layout';

type Tile = ReturnType<typeof tile>;
type Box = { u0: number; u1: number; v0: number; v1: number };
const radius = footprint('girl', 0).u / 2; // Her footprint is square in every pose.
const min = radius, max = 8 - radius;
const epsilon = 1e-9;
const length = (a: Tile, b: Tile) => Math.hypot(a.u - b.u, a.v - b.v);
const onFloor = (p: Tile) => p.u >= min - epsilon && p.u <= max + epsilon &&
  p.v >= min - epsilon && p.v <= max + epsilon;

// In floor coordinates the girl can be treated as a point by growing each
// obstacle by her half-width. Leave a hair of clearance at touching corners.
function obstacles(layout: Layout, start: Tile) {
  const boxes: Box[] = [];
  for (const id of ids) {
    const p = layout[id], { kind } = piece(id);
    if (p.stored || p.parent || (kind !== 'furniture' && kind !== 'prop')) continue;
    const c = tile(p), size = footprint(id, p.turn);
    let u = size.u / 2 + radius + 1e-6, v = size.v / 2 + radius + 1e-6;
    // The editor accepts .02 tile of overlap. A player starting flush with
    // such a piece can leave it without being pushed or snapped out of place.
    const du = Math.abs(start.u - c.u), dv = Math.abs(start.v - c.v);
    if (du < u && dv < v && Math.min(u - du, v - dv) <= .02001) {
      if (u - du <= v - dv) u = du;
      else v = dv;
    }
    boxes.push({ u0: c.u - u, u1: c.u + u, v0: c.v - v, v1: c.v + v });
  }
  return boxes;
}

function clear(boxes: Box[], p: Tile) {
  return onFloor(p) && !boxes.some(b => p.u > b.u0 + epsilon && p.u < b.u1 - epsilon &&
    p.v > b.v0 + epsilon && p.v < b.v1 - epsilon);
}

// Time interval within the open slab, for a segment parameterized from 0 to 1.
// Sliding exactly along a face is legal. Crossing even a sliver is not.
function interval(x: number, delta: number, lo: number, hi: number) {
  if (Math.abs(delta) < epsilon) return x > lo + epsilon && x < hi - epsilon ? [-Infinity, Infinity] : null;
  const a = (lo - x) / delta, b = (hi - x) / delta;
  return delta > 0 ? [a, b] : [b, a];
}

function firstHit(boxes: Box[], a: Tile, b: Tile) {
  let time = 1, stopU = false, stopV = false;
  for (const box of boxes) {
    const u = interval(a.u, b.u - a.u, box.u0, box.u1);
    const v = interval(a.v, b.v - a.v, box.v0, box.v1);
    if (!u || !v) continue;
    const enter = Math.max(0, u[0], v[0]);
    if (enter >= Math.min(1, u[1], v[1]) - epsilon || enter > time + epsilon) continue;
    if (enter < time - epsilon) stopU = stopV = false;
    time = Math.min(enter, time);
    stopU ||= u[0] >= v[0] - epsilon;
    stopV ||= v[0] >= u[0] - epsilon;
  }
  return { time, stopU, stopV };
}

// A blocked tap can approach the closest reachable face. The projection onto
// an exposed edge is either inside it or ends at a box/room intersection.
function approaches(boxes: Box[], goal: Tile) {
  if (clear(boxes, goal)) return [goal];
  const us = [goal.u, min, max], vs = [goal.v, min, max];
  for (const b of boxes) { us.push(b.u0, b.u1); vs.push(b.v0, b.v1); }
  const result: Tile[] = [];
  for (const u of us) for (const v of vs) {
    if (length({ u, v }, goal) <= 1.2 && clear(boxes, { u, v })) result.push({ u, v });
  }
  return result;
}

/** Waypoints in artwork pixels after start, or null for an unreachable tap. */
export function walkPath(layout: Layout, start: Point, target: Point): Point[] | null {
  const a = tile(start), tap = tile(target), boxes = obstacles(layout, a);
  const clamp = (n: number) => Math.max(min, Math.min(max, n));
  const goal = { u: clamp(tap.u), v: clamp(tap.v) };
  if (!clear(boxes, a) || !Number.isFinite(tap.u + tap.v) ||
      Math.min(tap.u, tap.v) < -.25 || Math.max(tap.u, tap.v) > 8.25) return null;
  const project = (p: Tile) => p === goal && onFloor(tap) ? { x: target.x, y: target.y } : point(p.u, p.v);
  if (clear(boxes, goal) && firstHit(boxes, a, goal).time === 1)
    return length(a, goal) < epsilon ? [] : [project(goal)];

  // Shortest free-space routes only turn at exposed corners. With a dozen
  // pieces or fewer this visibility graph is both small and independent of grid resolution.
  const nodes = [a];
  for (const box of boxes) {
    for (const u of [box.u0, box.u1]) for (const v of [box.v0, box.v1]) {
      if (clear(boxes, { u, v })) nodes.push({ u, v });
    }
  }
  const corners = nodes.length;
  nodes.push(...approaches(boxes, goal));
  const cost = nodes.map(() => Infinity), previous = nodes.map(() => -1);
  const visited = new Set<number>();
  cost[0] = 0;
  while (true) {
    let i = -1;
    for (let j = 0; j < corners; j++) {
      if (!visited.has(j) && cost[j] < (i < 0 ? Infinity : cost[i])) i = j;
    }
    if (i < 0) break;
    visited.add(i);
    for (let j = 1; j < nodes.length; j++) {
      const d = cost[i] + length(nodes[i], nodes[j]);
      if (d < cost[j] - epsilon && firstHit(boxes, nodes[i], nodes[j]).time === 1) {
        cost[j] = d;
        previous[j] = i;
      }
    }
  }
  let end = -1, nearest = Infinity;
  for (let i = corners; i < nodes.length; i++) {
    if (!Number.isFinite(cost[i])) continue;
    const d = length(goal, nodes[i]);
    if (d < nearest - epsilon || (Math.abs(d - nearest) <= epsilon && cost[i] < cost[end])) {
      nearest = d;
      end = i;
    }
  }
  if (end < 0) return null;
  const path: Point[] = [];
  for (let i = end; i > 0; i = previous[i]) {
    if (cost[i] - cost[previous[i]] > epsilon) path.push(project(nodes[i]));
  }
  return path.reverse();
}

/** The furniture has cut her off from most of the open floor. */
export function trapped(layout: Layout): boolean {
  if (layout.girl.stored) return false;
  const start = tile(layout.girl), boxes = obstacles(layout, start);
  const open: Tile[] = [];
  for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) {
    const p = { u: min + (max - min) * i / 8, v: min + (max - min) * j / 8 };
    if (clear(boxes, p)) open.push(p);
  }
  const reached = open.filter(p => {
    const goal = point(p.u, p.v), path = walkPath(layout, layout.girl, goal), end = path?.at(-1) ?? layout.girl;
    return path && Math.hypot(end.x - goal.x, end.y - goal.y) < 1;
  });
  return reached.length * 2 < open.length;
}

const walls: Box[] = [
  { u0: -Infinity, u1: min, v0: -Infinity, v1: Infinity },
  { u0: max, u1: Infinity, v0: -Infinity, v1: Infinity },
  { u0: -Infinity, u1: Infinity, v0: -Infinity, v1: min },
  { u0: -Infinity, u1: Infinity, v0: max, v1: Infinity },
];

/** Integrate a keyboard displacement in artwork pixels, sliding along any face hit. */
export function stepWalk(layout: Layout, start: Point, delta: Point): Point {
  const a = tile(start), boxes = obstacles(layout, a);
  if (!clear(boxes, a) || !Number.isFinite(delta.x + delta.y)) return start;
  boxes.push(...walls);
  const target = { x: start.x + delta.x, y: start.y + delta.y };
  const b = tile(target), hit = firstHit(boxes, a, b);
  if (hit.time === 1) return target;
  const u = a.u + (b.u - a.u) * hit.time, v = a.v + (b.v - a.v) * hit.time;
  const slide = { u: hit.stopU ? u : b.u, v: hit.stopV ? v : b.v };
  const { time } = firstHit(boxes, { u, v }, slide);
  return point(u + (slide.u - u) * time, v + (slide.v - v) * time);
}
