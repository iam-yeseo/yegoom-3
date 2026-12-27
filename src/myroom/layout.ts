// Coordinates refer to the artwork's 1254px square, independent of viewport or zoom.
// x,y mark the center of a floor footprint (wall pieces use their visual center).
export const SIDE = 1254;
const origin = { x: 625, y: 484 };
const dx = 73.5, dy = 42.5;
export const slope = dy / dx;
export type Point = { x: number; y: number };
export type Kind = 'wall' | 'furniture' | 'prop' | 'rug' | 'avatar';
export interface Piece {
  name: string;
  kind: Kind;
  width: number;
  height: number;
  /** How far the closest pixels extend below the center of the footprint. */
  base: number;
  /** Length in tiles along the two floor axes, in the initial orientation. */
  size: [number, number];
  /** Distinct clockwise quarter turns. A piece that looks the same from both ends has two. */
  turns?: 4;
  /** Slots are points on a horizontal surface in local tile coordinates. */
  top?: { elevation: number; slots: [number, number][] };
}

function wall(name: string, width: number, height: number): Piece {
  return { name, kind: 'wall', width, height, base: height / 2, size: [0, 0] };
}
function prop(name: string, width: number, height: number, size = .44): Piece {
  return { name, kind: 'prop', width, height, base: width * .16, size: [size, size] };
}

export const catalogue = {
  sofa: { name: '딸기우유 소파', kind: 'furniture', width: 310, height: 280, base: 87, size: [1.38, 2.48],
    turns: 4 },
  shelf: { name: '인형 진열장', kind: 'furniture', width: 270, height: 437, base: 82, size: [.96, 2.42],
    turns: 4,
    top: { elevation: 280, slots: [[0, 0]] } },
  desk: { name: '민트 책상', kind: 'furniture', width: 310, height: 296, base: 91, size: [2.75, 1.22],
    turns: 4,
    top: { elevation: 121, slots: [[-1.04, .126], [0, 0], [1.046, -.246]] } },
  stool: { name: '체크 스툴', kind: 'furniture', width: 110, height: 134, base: 30, size: [.94, .94] },
  table: { name: '원목 티 테이블', kind: 'furniture', width: 222, height: 200, base: 65, size: [2.32, 1.42],
    turns: 4, top: { elevation: 64, slots: [[-.54, 0], [.54, 0]] } },
  plant: { name: '하트 몬스테라', kind: 'furniture', width: 130, height: 177, base: 26, size: [.82, .82] },
  rug: { name: '레이스 러그', kind: 'rug', width: 340, height: 200, base: 100, size: [3.6, 2.54] },
  trophy: { ...prop('우승 트로피', 80, 98), base: 16, turns: 4 },
  computer: { ...prop('레트로 컴퓨터', 166, 145, .93), base: 38, turns: 4 },
  books: { ...prop('파스텔 책', 58, 76), base: 17, turns: 4 },
  pencils: prop('연필꽂이', 39, 59),
  cake: prop('딸기 케이크', 78, 62),
  mug: prop('도트 머그컵', 52, 52),
  window: wall('벚꽃 창문', 256, 410),
  drawing: wall('캐치마인드 액자', 146, 212),
  stocks: wall('주식 전광판', 154, 172),
  door: wall('민트 하트 문', 146, 344),
  girl: { name: '내 캐릭터', kind: 'avatar', width: 218, height: 306, base: 12, size: [.76, .76] },
} satisfies Record<string, Piece>;

export type Id = keyof typeof catalogue;
export const ids = Object.keys(catalogue) as Id[];
export const piece = (id: Id): Piece => catalogue[id];
export const turns = (id: Id) => piece(id).turns ?? 2;
export interface Pose extends Point {
  turn: number;
  /** The avatar keeps a walkable floor position even while seated. */
  seat?: { id: 'sofa' | 'stool'; slot: number };
  /** Restore this pivot when a turned piece can fit at its original position again. */
  pivot?: Point;
  stored?: boolean;
  parent?: Id;
  slot?: number;
}
export type Layout = Record<Id, Pose>;
const at = (x: number, y: number): Pose => ({ x, y, turn: 0 });
const on = (parent: Id, slot: number): Pose => ({ ...at(0, 0), parent, slot });
export const initial: Layout = {
  window: at(214, 423), drawing: at(761, 314), stocks: at(947, 366), door: at(1128, 645),
  sofa: at(283, 746), shelf: at(512, 593), desk: at(880, 691),
  stool: at(790, 738), table: at(421, 893), plant: at(118, 825),
  rug: at(421, 893), girl: at(620, 910),
  trophy: on('shelf', 0), computer: on('desk', 1), books: on('desk', 0),
  pencils: on('desk', 2), cake: on('table', 0), mug: on('table', 1),
};

export function point(u: number, v: number): Point {
  return { x: origin.x + (u - v) * dx, y: origin.y + (u + v) * dy };
}
export function tile(p: Point) {
  const a = (p.y - origin.y) / dy, b = (p.x - origin.x) / dx;
  return { u: (a + b) / 2, v: (a - b) / 2 };
}
export function footprint(id: Id, turn: number) {
  const [u, v] = piece(id).size;
  return turn % 2 ? { u: v, v: u } : { u, v };
}
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const snap = (v: number) => Math.round(v * 8) / 8;
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
function wallSide(id: Id, turn: number) {
  return (id === 'window' ? -1 : 1) * (turn % 2 ? -1 : 1);
}

// Rotate in tile space before projecting. Mirroring screen X alone would
// exchange the left and right ends of a desk or a table on every other turn.
function slotPoint(parent: Id, p: Pose, slot: number): Point {
  const { slots, elevation } = piece(parent).top!;
  let [u, v] = slots[slot]!;
  for (let i = 0; i < p.turn; i++) [u, v] = [-v, u];
  return {
    x: p.x + (u - v) * dx,
    y: p.y - elevation + (u + v) * dy,
  };
}

export function position(layout: Layout, id: Id): Point {
  const p = layout[id];
  return p.parent ? slotPoint(p.parent, layout[p.parent], p.slot!) : p;
}
/** What stands on the floor, from the back of the room to the front, each piece
 * followed by what is on top of it. Comparing footprints instead of their
 * centers keeps her in front of a long desk whichever end she stands at. */
export function stacking(layout: Layout): Id[] {
  const floor = ids.filter(id => {
    const { stored, parent } = layout[id], { kind } = piece(id);
    return !stored && !parent && kind !== 'wall' && kind !== 'rug';
  }).sort((a, b) => layout[a].y - layout[b].y);
  const boxes = Object.fromEntries(floor.map(id => {
    const { u, v } = tile(layout[id]), size = footprint(id, layout[id].turn);
    return [id, { u0: u - size.u / 2, u1: u + size.u / 2, v0: v - size.v / 2, v1: v + size.v / 2 }];
  }));
  const beyond = (a: Id, b: Id) => boxes[a].u1 <= boxes[b].u0 + .03 || boxes[a].v1 <= boxes[b].v0 + .03;
  const order: Id[] = [], seen = new Set<Id>();
  function add(id: Id) {
    if (seen.has(id)) return;
    seen.add(id);
    for (const other of floor) if (beyond(other, id) && !beyond(id, other)) add(other);
    order.push(id, ...ids.filter(key => layout[key].parent === id && !layout[key].stored)
      .sort((a, b) => position(layout, a).y - position(layout, b).y));
  }
  floor.forEach(add);
  return order;
}

function wallPose(id: Id, target: Point, turn: number): Pose {
  const { width, height } = piece(id);
  const offset = clamp(Math.abs(target.x - origin.x), width / 2 + 5, 588 - width / 2 - 5);
  const floor = origin.y + offset * slope, half = (height - width * slope) / 2;
  return { x: origin.x + wallSide(id, turn) * offset,
    y: id === 'door' ? floor - half : clamp(target.y, floor - 446 + half, floor - half - 5), turn };
}

function floorPose(id: Id, target: Point, turn: number, round = true): Pose {
  const { u, v } = tile(target), size = footprint(id, turn);
  return { ...point(clamp(round ? snap(u) : u, size.u / 2, 8 - size.u / 2),
    clamp(round ? snap(v) : v, size.v / 2, 8 - size.v / 2)), turn };
}

function valid(layout: Layout, id: Id, p: Pose) {
  const def = piece(id);
  if (def.kind === 'rug') return true;
  const size = footprint(id, p.turn), center = tile(p);
  return ids.every(other => {
    const q = layout[other], b = piece(other);
    if (other === id || q.stored || q.parent || b.kind === 'rug') return true;
    if (def.kind === 'wall' || b.kind === 'wall') {
      if (def.kind !== b.kind || (q.x - origin.x) * (p.x - origin.x) < 0) return true;
      // Unskew the two wall rectangles before comparing them.
      const gap = Math.abs((q.y - Math.abs(q.x - origin.x) * slope) - (p.y - Math.abs(p.x - origin.x) * slope));
      return Math.abs(q.x - p.x) >= (b.width + def.width) / 2 ||
        gap >= (def.height + b.height - (def.width + b.width) * slope) / 2;
    }
    const s = footprint(other, q.turn), c = tile(q);
    return Math.abs(center.u - c.u) >= (size.u + s.u) / 2 - .02 ||
      Math.abs(center.v - c.v) >= (size.v + s.v) / 2 - .02;
  });
}

const surfaces = ids.filter(id => piece(id).top);
export function move(layout: Layout, id: Id, target: Point) {
  const def = piece(id), p = layout[id];
  if (def.kind === 'prop') {
    let closest = 66, match: Pose | undefined;
    for (const parent of surfaces) {
      if (layout[parent].stored) continue;
      piece(parent).top!.slots.forEach((_, slot) => {
        if (ids.some(key => key !== id && layout[key].parent === parent && layout[key].slot === slot)) return;
        const delta = distance(target, slotPoint(parent, layout[parent], slot));
        if (delta < closest) {
          closest = delta;
          match = { ...on(parent, slot), turn: p.turn };
        }
      });
    }
    if (match) return { pose: match, ok: true };
  }
  const side = Math.sign(target.x - origin.x);
  const pose = def.kind === 'wall'
    ? wallPose(id, target, side === wallSide(id, 0) ? 0 : 1)
    : floorPose(id, target, p.turn);
  return { pose, ok: valid(layout, id, pose) };
}

// Keep interactive wall pieces clear of the cabinet during rotation and
// restoration. Manual dragging is unrestricted, including on crowded walls.
function displayVisible(layout: Layout, id: Id, p: Pose) {
  if (id !== 'drawing' && id !== 'stocks') return true;
  // Paper and screen bounds before applying the wall slope.
  const halfWidth = id === 'drawing' ? 55 : 65;
  const base = id === 'drawing' ? 55 : 38;
  const tilt = Math.sign(p.x - origin.x) * slope;
  return ids.every(id => {
    const def = piece(id);
    if (layout[id].stored || (def.kind !== 'furniture' && def.kind !== 'prop')) return true;
    const q = position(layout, id);
    const left = Math.max(-halfWidth, q.x - def.width / 2 - p.x);
    const right = Math.min(halfWidth, q.x + def.width / 2 - p.x);
    if (left > right) return true;
    const bottom = p.y + base + Math.max(tilt * left, tilt * right);
    return bottom <= q.y + def.base - def.height + 6;
  });
}

// Rotate in place when possible. Near a wall or another piece, find the closest
// open center so a player never has to manually clear space to turn a sofa.
function openSpot(layout: Layout, id: Id, p: Pose): Pose | null {
  const wall = piece(id).kind === 'wall', place = wall ? wallPose : floorPose;
  const start = wall ? wallPose(id, p, p.turn) : floorPose(id, p, p.turn, false);
  const validStart = valid(layout, id, start);
  if (validStart && displayVisible(layout, id, start)) return start;
  let best: Pose | null = null, min = Infinity;
  function check(target: Point) {
    const candidate = place(id, target, p.turn);
    // One room width is greater than the distance between any two places
    // on this wall. If none is clear, fall back to the nearest valid spot.
    const d = distance(start, candidate) + (displayVisible(layout, id, candidate) ? 0 : SIDE);
    if (d < min && valid(layout, id, candidate)) { min = d; best = candidate; }
  }
  if (wall) {
    if (validStart) check(start);
    for (let x = 0; x <= 588; x += 10) {
      for (let y = 0; y <= 450; y += 16) check({ x: origin.x + x, y: y + 34 + x * slope });
    }
  } else {
    for (let i = 0; i <= 32; i++) for (let j = 0; j <= 32; j++) check(point(i / 4, j / 4));
  }
  return best;
}

// A full opposite wall can block a wide window. Exchange only the decorations
// whose reflected areas intersect, preserving their heights and spacing.
function exchangeWalls(layout: Layout, id: Id): Layout {
  const result = { ...layout };
  const pending = new Set([id]);
  for (const key of pending) {
    const p = layout[key];
    result[key] = { ...p, x: 2 * origin.x - p.x, turn: 1 - p.turn };
    for (const other of ids) {
      if (piece(other).kind !== 'wall' || layout[other].stored || pending.has(other)) continue;
      if (!valid(result, other, layout[other])) pending.add(other);
    }
  }
  return result;
}

export function rotate(layout: Layout, id: Id): Layout | null {
  const p = layout[id];
  const next = { ...p, turn: (p.turn + 1) % turns(id) };
  const pivot = p.pivot ?? { x: p.x, y: p.y };
  const spot = p.parent ? next : openSpot(layout, id, { ...next, ...pivot });
  if (!spot) return piece(id).kind === 'wall' ? exchangeWalls(layout, id) : null;
  if (!p.parent && distance(spot, pivot) > .01) spot.pivot = pivot;
  const result = { ...layout, [id]: spot };
  for (const key of ids) {
    const child = layout[key];
    if (child.parent === id) result[key] = { ...child, turn: (child.turn + 1) % turns(key) };
  }
  return result;
}

/** Pieces the player has left where they cannot stay, such as on top of another. */
export function misplaced(layout: Layout): Id[] {
  return ids.filter(id => {
    const p = layout[id];
    return !p.stored && !p.parent && piece(id).kind !== 'rug' && !valid(layout, id, p);
  });
}

/** Back to where the piece was in `before`. Its props come along by themselves. */
export function putBack(layout: Layout, before: Layout, id: Id): Layout | null {
  const p = before[id];
  if (p.stored) return null;
  if (p.parent) {
    const { parent, slot } = p;
    if (layout[parent].stored || ids.some(key => key !== id && layout[key].parent === parent && layout[key].slot === slot)) return null;
    return { ...layout, [id]: p };
  }
  const next = { ...layout, [id]: p };
  // Turning a full wall trades places, so what hangs in the way goes back as well.
  if (piece(id).kind === 'wall') {
    const pending = new Set([id]);
    for (const key of pending) {
      if (before[key].stored) return null;
      next[key] = before[key];
      for (const other of ids) {
        if (piece(other).kind === 'wall' && !next[other].stored && !pending.has(other) && !valid(next, other, next[other])) pending.add(other);
      }
    }
  }
  if (piece(id).kind !== 'rug' && !valid(next, id, p)) return null;
  // Props turned along with the piece, so they turn back with it as well.
  const back = (p.turn - layout[id].turn + 4) % 4;
  for (const key of ids) {
    const child = layout[key];
    if (child.parent === id) next[key] = { ...child, turn: (child.turn + back) % turns(key) };
  }
  return next;
}

export function storePiece(layout: Layout, id: Id): Layout {
  const result = { ...layout };
  for (const key of ids) {
    if (key === id || layout[key].parent === id) {
      result[key] = { ...position(layout, key), turn: layout[key].turn, stored: true };
    }
  }
  return result;
}
export function restore(layout: Layout, id: Id): Layout | null {
  const preferred = initial[id];
  if (preferred.parent && !layout[preferred.parent].stored &&
    !ids.some(key => layout[key].parent === preferred.parent && layout[key].slot === preferred.slot)) {
    return { ...layout, [id]: { ...preferred, turn: layout[id].turn } };
  }
  const spot = openSpot(layout, id, layout[id]);
  return spot ? { ...layout, [id]: spot } : null;
}

export const storageKey = 'yegoom:myroom:preview:1';
export function loadRoom(key = storageKey): Layout {
  try {
    const layout: Layout = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (layout && ids.every(id => {
      const p = layout[id];
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y) ||
        !Number.isInteger(p.turn) || p.turn < 0 || p.turn >= turns(id)) return false;
      if (p.pivot && (!Number.isFinite(p.pivot.x) || !Number.isFinite(p.pivot.y))) return false;
      if (p.parent) return piece(id).kind === 'prop' && surfaces.includes(p.parent) &&
        Number.isInteger(p.slot) && !!piece(p.parent).top?.slots[p.slot!] && !layout[p.parent].stored;
      return p.x > 0 && p.x < SIDE && p.y > 0 && p.y < SIDE;
    })) return layout;
  } catch { /* Local storage may be unavailable in private browsing. */ }
  return initial;
}
