import { ROOM_RULES } from './balance';
import { plain, readLook, type Look } from './room-looks';

// Where everything in 마이룸 can stand. The app and the Worker decide it with the same rules.

// Coordinates refer to the artwork's 1254px square, independent of viewport or zoom.
// x,y mark the center of a floor footprint (wall pieces use their visual center).
export const SIDE = 1254;
/** The size every room begins with, in tiles along each wall. */
export const SMALLEST = ROOM_RULES.levels[0]!.tiles;
const origin = { x: 625, y: 484 };
const dx = 73.5, dy = 42.5;
export const slope = dy / dx;
const WALL = 446;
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
  pudding: { name: '푸딩 소파', kind: 'furniture', width: 272, height: 249, base: 67, size: [1.38, 2.48], turns: 4 },
  bed: { name: '식빵 침대', kind: 'furniture', width: 379, height: 332, base: 97, size: [3.14, 1.98], turns: 4 },
  nap: { name: '낮잠 책상', kind: 'furniture', width: 262, height: 249, base: 67, size: [2.42, 1.2], turns: 4 },
  closet: { name: '초콜릿 옷장', kind: 'furniture', width: 213, height: 357, base: 52, size: [1.04, 1.94], turns: 4 },
  fridge: { name: '우유갑 냉장고', kind: 'furniture', width: 150, height: 280, base: 37, size: [1.08, 1.02], turns: 4 },
  books2: { name: '라벤더 책장', kind: 'furniture', width: 234, height: 235, base: 60, size: [.9, 2.28], turns: 4,
    top: { elevation: 109, slots: [[0, -.72], [0, 0], [0, .72]] } },
  macaron: { name: '마카롱 테이블', kind: 'furniture', width: 154, height: 135, base: 25, size: [1.44, 1.44],
    turns: 4, top: { elevation: 68, slots: [[-.36, 0], [.36, 0]] } },
  lamp: { name: '버섯 스탠드', kind: 'furniture', width: 130, height: 197, base: 23, size: [.9, .9] },
  cloudpot: { name: '구름 화분', kind: 'furniture', width: 130, height: 133, base: 24, size: [1, 1] },
  marsh: { name: '마시멜로 스툴', kind: 'furniture', width: 102, height: 108, base: 22, size: [.94, .94] },
  butter: { name: '버터 러그', kind: 'rug', width: 284, height: 168, base: 81, size: [3.1, 2.3] },
  daisy: { name: '데이지 러그', kind: 'rug', width: 266, height: 158, base: 77, size: [2.54, 2.54] },
  jam: prop('잼병 조명', 48, 62),
  fishbowl: prop('붕어빵 어항', 65, 65),
  radio: { ...prop('도넛 라디오', 63, 81), base: 13, turns: 4 },
  clock: wall('우체통 벽시계', 110, 200),
  mirror: wall('구름 거울', 138, 215),
  garland: wall('별 가랜드', 256, 248),
  // 체리 다방
  cherrychair: { name: '체리 등받이 의자', kind: 'furniture', width: 134, height: 218, base: 28, size: [1, 1], turns: 4 },
  cafetable: { name: '크림 카페 테이블', kind: 'furniture', width: 140, height: 140, base: 26, size: [1.44, 1.44],
    turns: 4, top: { elevation: 75, slots: [[-.32, 0], [.32, 0]] } },
  showcase: { name: '쇼케이스', kind: 'furniture', width: 216, height: 258, base: 55, size: [1.06, 2.08], turns: 4 },
  cherrytart: { ...prop('체리 타르트', 75, 60), base: 20, turns: 4 },
  tulip: { name: '튤립 스탠드', kind: 'furniture', width: 88, height: 213, base: 19, size: [.74, .74], turns: 4 },
  menuboard: wall('메뉴판', 102, 200),
  // 한밤의 작업실
  navysofa: { name: '남색 독서 소파', kind: 'furniture', width: 266, height: 274, base: 64, size: [1.36, 2.5], turns: 4 },
  writingdesk: { name: '원고 책상', kind: 'furniture', width: 268, height: 270, base: 59, size: [2.5, 1.2],
    turns: 4, top: { elevation: 117, slots: [[-.85, .12], [.1, .12], [.92, .05]] } },
  starmap: wall('별 지도', 154, 200),
  moonlamp: { name: '초승달 조명', kind: 'furniture', width: 104, height: 206, base: 18, size: [.72, .72] },
  inkbottle: { ...prop('잉크병', 65, 86), base: 10, turns: 4 },
  moonrug: { name: '달무리 러그', kind: 'rug', width: 268, height: 158, base: 77, size: [2.52, 2.52], turns: 4 },
  // 유리 온실
  rattanbench: { name: '라탄 벤치', kind: 'furniture', width: 258, height: 228, base: 62, size: [1.24, 2.42], turns: 4 },
  plantstand: { name: '화분 받침대', kind: 'furniture', width: 210, height: 254, base: 57, size: [1.16, 2], turns: 4 },
  lemontree: { name: '미니 레몬나무', kind: 'furniture', width: 134, height: 189, base: 13, size: [.96, .96], turns: 4 },
  mister: { ...prop('분무기', 32, 54), base: 8, turns: 4 },
  ivy: wall('담쟁이 벽걸이', 112, 190),
  leafrug: { name: '잎사귀 러그', kind: 'rug', width: 260, height: 145, base: 74, size: [2.8, 2.1], turns: 4 },
  /** One legendary doll stands in it. Round, so it looks the same whichever way it is turned. */
  dome: { name: '유리 진열대', kind: 'furniture', width: 96, height: 173, base: 27, size: [1, 1] },
} satisfies Record<string, Piece>;

export type Id = keyof typeof catalogue;
export const ids = Object.keys(catalogue) as Id[];
export const piece = (id: Id): Piece => catalogue[id];
export const turns = (id: Id) => piece(id).turns ?? 2;
export const rugs = ids.filter(id => piece(id).kind === 'rug');
/** What can be sat on. A bench has two places next to each other, a round seat one. */
export const seats = ['sofa', 'pudding', 'stool', 'marsh', 'cherrychair', 'navysofa', 'rattanbench'] as const;
export type SeatId = typeof seats[number];
/** Without a back it can be sat on from every side. */
export const isRound = (id: SeatId) => id === 'stool' || id === 'marsh';
/** Room for one. */
export const isSingle = (id: SeatId) => isRound(id) || id === 'cherrychair';
export interface Pose extends Point {
  turn: number;
  /** The avatar keeps a walkable floor position even while seated. */
  seat?: { id: SeatId; slot: number };
  /** Restore this pivot when a turned piece can fit at its original position again. */
  pivot?: Point;
  stored?: boolean;
  parent?: Id;
  slot?: number;
}
/** `size` is how many tiles long each wall is. */
export type Layout = Record<Id, Pose> & { look: Look; size: number };
const at = (x: number, y: number): Pose => ({ x, y, turn: 0 });
const on = (parent: Id, slot: number): Pose => ({ ...at(0, 0), parent, slot });
/** In the cabinet until the player takes it out, to about this spot. */
const kept = (u: number, v: number, up = 0): Pose => {
  const { x, y } = point(u, v);
  return { ...at(x, y - up), stored: true };
};
export const initial: Layout = {
  window: at(214, 423), drawing: at(761, 314), stocks: at(947, 366), door: at(1128, 645),
  sofa: at(283, 746), shelf: at(512, 593), desk: at(880, 691),
  stool: at(790, 738), table: at(421, 893), plant: at(118, 825),
  rug: at(421, 893), girl: at(620, 910),
  trophy: on('shelf', 0), computer: on('desk', 1), books: on('desk', 0),
  pencils: on('desk', 2), cake: on('table', 0), mug: on('table', 1),
  pudding: kept(.756, 5.4), bed: kept(1.6, 6.4), nap: kept(5.4, .63), closet: kept(.55, 4.6), fridge: kept(.57, 6.9),
  books2: kept(.48, 5.1), macaron: kept(4.5, 6), lamp: kept(6.9, 6.9), cloudpot: kept(7, 5.6), marsh: kept(5.9, 5.9),
  butter: kept(4.6, 5.4), daisy: kept(4.6, 5.4), jam: kept(4.5, 6), fishbowl: kept(4.5, 6), radio: kept(4.5, 6),
  clock: kept(3.4, 0, 260), mirror: kept(4.6, 0, 270), garland: kept(2.4, 0, 340),
  cherrychair: kept(5.8, 4.4), cafetable: kept(5.6, 5.8), showcase: kept(.56, 4.4), cherrytart: kept(5.6, 5.8), tulip: kept(6.9, 6.9), menuboard: kept(5.2, 0, 260),
  navysofa: kept(.71, 5.4), writingdesk: kept(4.4, .63), starmap: kept(3.2, 0, 280), moonlamp: kept(7, 5.6), inkbottle: kept(4.4, .63), moonrug: kept(4.6, 5.4),
  rattanbench: kept(.65, 5.4), plantstand: kept(.61, 4.6), lemontree: kept(7, 6.9), mister: kept(4.4, .63), ivy: kept(6.2, 0, 300), leafrug: kept(4.6, 5.4),
  dome: kept(6.9, 4.4),
  look: plain, size: SMALLEST,
};

export function point(u: number, v: number): Point {
  return { x: origin.x + (u - v) * dx, y: origin.y + (u + v) * dy };
}
/** Where the picture of a room of this size begins and how wide it is. The back corner
 * and the tiles stay where they are, so what stands in the room does too. */
export function board(size: number) {
  const more = size - 8;
  return { x: -dx * more, y: -32 * more, side: SIDE + 2 * dx * more };
}
/** The corners of the floor and of the top of the walls. */
export function corners(size: number) {
  const back = point(0, 0), left = point(0, size), right = point(size, 0), up = (p: Point) => ({ x: p.x, y: p.y - WALL });
  return { back, left, right, front: point(size, size), top: up(back), leftTop: up(left), rightTop: up(right) };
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

function wallPose({ size }: Layout, id: Id, target: Point, turn: number): Pose {
  const { width, height } = piece(id);
  const offset = clamp(Math.abs(target.x - origin.x), width / 2 + 5, size * dx - width / 2 - 5);
  const floor = origin.y + offset * slope, half = (height - width * slope) / 2;
  return { x: origin.x + wallSide(id, turn) * offset,
    y: id === 'door' ? floor - half : clamp(target.y, floor - WALL + half, floor - half - 5), turn };
}

function floorPose({ size }: Layout, id: Id, target: Point, turn: number, round = true): Pose {
  const { u, v } = tile(target), own = footprint(id, turn);
  return { ...point(clamp(round ? snap(u) : u, own.u / 2, size - own.u / 2),
    clamp(round ? snap(v) : v, own.v / 2, size - own.v / 2)), turn };
}

/** Check the whole footprint against the actual floor, with the same tolerance as walking. */
function inBounds(layout: Layout, id: Id, p: Pose) {
  if (piece(id).kind === 'wall') {
    const wall = wallPose(layout, id, p, p.turn);
    // The door's original height is rounded to the nearest artwork pixel.
    return Math.abs(wall.x - p.x) <= 1e-9 && Math.abs(wall.y - p.y) <= (id === 'door' ? .5 : 1e-9);
  }
  const { u, v } = tile(p), own = footprint(id, p.turn);
  return Math.min(u, layout.size - u) >= own.u / 2 - 1e-9 &&
    Math.min(v, layout.size - v) >= own.v / 2 - 1e-9;
}

/** Whether a piece can stand there, with everything else where it is. */
export function valid(layout: Layout, id: Id, p: Pose) {
  if (!inBounds(layout, id, p)) return false;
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
    ? wallPose(layout, id, target, side === wallSide(id, 0) ? 0 : 1)
    : floorPose(layout, id, target, p.turn);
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
  const start = wall ? wallPose(layout, id, p, p.turn) : floorPose(layout, id, p, p.turn, false);
  const validStart = valid(layout, id, start);
  if (validStart && displayVisible(layout, id, start)) return start;
  let best: Pose | null = null, min = Infinity;
  function check(target: Point) {
    const candidate = place(layout, id, target, p.turn);
    // The width of the room is greater than the distance between any two places
    // on this wall. If none is clear, fall back to the nearest valid spot.
    const d = distance(start, candidate) + (displayVisible(layout, id, candidate) ? 0 : board(layout.size).side);
    if (d < min && valid(layout, id, candidate)) { min = d; best = candidate; }
  }
  if (wall) {
    if (validStart) check(start);
    for (let x = 0; x <= layout.size * dx; x += 10) {
      for (let y = 0; y <= 450; y += 16) check({ x: origin.x + x, y: y + 34 + x * slope });
    }
  } else {
    const end = layout.size * 4;
    for (let i = 0; i <= end; i++) for (let j = 0; j <= end; j++) check(point(i / 4, j / 4));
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
    return !p.stored && !p.parent && !valid(layout, id, p);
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
      if (before[key].stored || !inBounds(next, key, before[key])) return null;
      next[key] = before[key];
      for (const other of ids) {
        if (piece(other).kind === 'wall' && !next[other].stored && !pending.has(other) && !valid(next, other, next[other])) pending.add(other);
      }
    }
  }
  if (!valid(next, id, p)) return null;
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
  if (piece(id).kind === 'prop') for (const parent of surfaces) {
    if (layout[parent].stored) continue;
    const slot = piece(parent).top!.slots.findIndex((_, i) => !ids.some(key => layout[key].parent === parent && layout[key].slot === i));
    if (slot >= 0) return { ...layout, [id]: { ...on(parent, slot), turn: layout[id].turn } };
  }
  const spot = openSpot(layout, id, layout[id]);
  return spot ? { ...layout, [id]: spot } : null;
}

/** The same room with longer walls. In a smaller one, what no longer fits goes into the cabinet. */
export function resize(layout: Layout, size: number): Layout {
  if (size === layout.size) return layout;
  let next: Layout = { ...layout, size };
  if (size > layout.size) return next;
  for (const id of ids) {
    const p = next[id];
    if (id !== 'girl' && !p.stored && !p.parent && !inBounds(next, id, p)) next = storePiece(next, id);
  }
  // Even furniture listed after the character has to be out of the way first.
  const girl = next.girl;
  if (!inBounds(next, 'girl', girl)) {
    next.girl = openSpot(next, 'girl', girl) ?? floorPose(next, 'girl', girl, girl.turn, false);
  } else if (girl.seat && next[girl.seat.id]?.stored) {
    next.girl = { x: girl.x, y: girl.y, turn: girl.turn };
  }
  // The cabinet gives a piece back near where it stood, so that has to be a place in this room.
  for (const id of ids) {
    const p = next[id];
    if (!p.stored || inBounds(next, id, p)) continue;
    const pose = piece(id).kind === 'wall' ? wallPose(next, id, p, p.turn) : floorPose(next, id, p, p.turn, false);
    next[id] = { ...p, ...pose };
  }
  return next;
}

/** Whether a saved pose can be used at all, wherever it is. */
export function sound(id: Id, p: Pose | undefined): p is Pose {
  return !!p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isInteger(p.turn) && p.turn >= 0 && p.turn < turns(id)
    && (!p.pivot || (Number.isFinite(p.pivot.x) && Number.isFinite(p.pivot.y)));
}
/** Whether a piece can be in this room the way it was saved. In the cabinet its old place does not matter. */
function fits(layout: Layout, id: Id): boolean {
  const p = layout[id];
  if (!sound(id, p)) return false;
  if (p.stored) return id !== 'girl';
  if (p.parent) return piece(id).kind === 'prop' && surfaces.includes(p.parent)
    && Number.isInteger(p.slot) && !!piece(p.parent).top?.slots[p.slot!] && !layout[p.parent].stored;
  return inBounds(layout, id, p);
}

/** A room as it was kept, with everything in it that can stand where it was. */
export function readRoom(saved: Record<string, unknown> | null): Layout {
  const size = ROOM_RULES.levels.find(({ tiles }) => tiles === saved?.size)?.tiles ?? SMALLEST;
  const layout: Layout = saved ? { ...initial, look: readLook(saved.look), size } : { ...initial };
  if (saved) {
    // Furniture that came after the room was saved waits in the cabinet.
    for (const id of ids) if (saved[id] !== undefined) layout[id] = saved[id] as Pose;
    // One entry that cannot be read does not take the rest of the room with it: that piece
    // goes into the cabinet. What small things stand on is looked at before they are.
    for (const id of [...ids].sort((a, b) => Number(piece(a).kind === 'prop') - Number(piece(b).kind === 'prop'))) {
      if (fits(layout, id)) continue;
      const { x, y } = position(initial, id);
      layout[id] = { x, y, turn: 0, stored: true };
    }
    if (layout.girl.stored) layout.girl = openSpot({ ...layout, girl: initial.girl }, 'girl', initial.girl) ?? initial.girl;
  }
  return layout;
}

const taken = (layout: Layout, id: Id, pose = layout[id]) =>
  !!pose.parent && ids.some(other => other !== id && !layout[other].stored && layout[other].parent === pose.parent && layout[other].slot === pose.slot);
/** Everything in the cabinet, but the player. */
function emptied({ look, size }: Pick<Layout, 'look' | 'size'>): Layout {
  const layout: Layout = { ...initial, look, size };
  for (const id of ids) if (id !== 'girl') layout[id] = { ...position(initial, id), turn: 0, stored: true };
  return layout;
}

export interface Fault { id: string; why: 'unknown' | 'place' | 'overlap' }
/** What is wrong with a room that is to be kept: things there are not, things that cannot be where
 * they are, and things on top of each other. */
export function faults(saved: Record<string, unknown>): Fault[] {
  const found: Fault[] = [], look = readLook(saved.look), was = (saved.look ?? {}) as Record<string, unknown>;
  const parts = was.parts as Record<string, unknown> | null | undefined;
  if (look.who !== was.who || look.paper !== was.paper || look.floor !== was.floor
    || (parts && (look.parts?.hair !== parts.hair || look.parts?.wear !== parts.wear || look.parts?.acc !== parts.acc))) found.push({ id: 'look', why: 'unknown' });
  const layout = emptied({ look, size: saved.size as number });
  for (const id of Object.keys(saved)) {
    if (id === 'look' || id === 'size') continue;
    if (Object.hasOwn(catalogue, id)) layout[id as Id] = saved[id] as Pose;
    else found.push({ id, why: 'unknown' });
  }
  for (const id of ids) {
    const { seat } = layout[id];
    if (fits(layout, id) && (!seat || (id === 'girl' && seats.includes(seat.id) && (seat.slot === 0 || seat.slot === 1)))) continue;
    found.push({ id, why: 'place' });
  }
  // What cannot be anywhere is in nothing else's way either.
  const wrong = new Set(found.map(({ id }) => id)), rest = { ...layout }, empty = emptied(layout);
  for (const id of ids) if (wrong.has(id)) rest[id] = id === 'girl' ? initial.girl : empty[id];
  const over = new Set(misplaced(rest));
  for (const id of ids) if (!wrong.has(id) && !rest[id].stored && (over.has(id) || taken(rest, id))) found.push({ id, why: 'overlap' });
  return found;
}
/** The room as others see it: only what stands in it, and nothing of what waits in the cabinet or
 * cannot be where it was left. */
export function visible(saved: Record<string, unknown> | null): Layout {
  let layout = readRoom(saved);
  for (const id of ids) if (!layout[id].stored && taken(layout, id)) layout = storePiece(layout, id);
  // Two things on top of each other: the one that came later goes, and the other one stays.
  for (let over = misplaced(layout).filter(id => id !== 'girl'); over.length; over = misplaced(layout).filter(id => id !== 'girl')) {
    layout = storePiece(layout, over.at(-1)!);
  }
  const { x, y, turn, seat } = layout.girl, girl: Pose = { x, y, turn };
  layout.girl = valid(layout, 'girl', girl) ? girl : openSpot(layout, 'girl', girl) ?? girl;
  if (layout.girl === girl && seat && seats.includes(seat.id) && !layout[seat.id].stored && (seat.slot === 0 || seat.slot === 1)) girl.seat = { id: seat.id, slot: seat.slot };
  return layout;
}
/** What a visitor is sent of it, and the room that they make of that. */
export function outside(layout: Layout): Record<string, unknown> & { size: number } {
  const seen: Record<string, unknown> & { size: number } = { size: layout.size, look: layout.look };
  for (const id of ids) {
    const { x, y, turn, stored, parent, slot, seat } = layout[id];
    if (!stored) seen[id] = { x, y, turn, ...(parent && { parent, slot }), ...(seat && { seat }) };
  }
  return seen;
}
export const readOutside = (seen: Record<string, unknown> & { size: number }): Layout =>
  readRoom({ ...emptied({ look: readLook(seen.look), size: seen.size }), ...seen });
