import { COURSE, GREENWAY, type GolfHole, type Lie, type Oval, type Spot } from './golf-course';
import { insideHazard } from './golf-hazards';
import { greenSlope } from './golf-slope';
import { isWhole, randomOf, record, whole } from './math';

export { COURSE, GREENWAY, type GolfHole, type Lie, type Oval, type Spot } from './golf-course';

export const GOLF = {
  maxStrokes: 8, waterStrokes: 1, minPower: 1,
  /** Metres of sideways or lengthwise drift per m/s on a full drive. */
  wind: 2, windMin: 5, windMax: 50,
  shotMs: 800,
} as const;

export type Club = 'driver' | 'wood' | 'iron' | 'putter';
interface ClubSpec {
  name: string;
  /** Full carry on the fairway, or range of a putt on the green, in metres. */
  metres: number;
  /** Height as a share of carry, additional roll on a fairway and wind exposure. */
  loft: number; roll: number; wind: number;
  /** Fraction of the normal range available with a poor lie. */
  rough: number; sand: number; tree: number;
}
export const CLUBS: Record<Club, ClubSpec> = {
  driver: { name: '드라이버', metres: 235, loft: .14, roll: 14, wind: 1, rough: .65, sand: .22, tree: .34 },
  wood:   { name: '우드',     metres: 190, loft: .17, roll: 8,  wind: .9, rough: .84, sand: .34, tree: .48 },
  iron:   { name: '아이언',   metres: 135, loft: .23, roll: 3,  wind: .75, rough: .9, sand: .7, tree: .68 },
  putter: { name: '퍼터',     metres: 30,  loft: 0,   roll: 0,  wind: 0, rough: .3, sand: .1, tree: .2 },
};

// Six sessions in three days. Each par has its own permutation so the three
// landscapes change within a round and every hole is played exactly once.
function rotation(par: GolfHole['par'], order: number[]) {
  const holes = COURSE.filter(hole => hole.par === par);
  return order.map(index => holes[index]!);
}
const ROTATIONS = [
  rotation(3, [0, 1, 2, 3, 4, 5]),
  rotation(4, [4, 5, 3, 0, 1, 2]),
  rotation(5, [1, 0, 4, 2, 5, 3]),
];
export function courseFor(seed: number): readonly GolfHole[] {
  const session = (seed & 255) % 6;
  return ROTATIONS.map(holes => holes[session]!);
}
/** Consecutive rounds of practice cover every hole, with fresh wind each time. */
export function practiceGolfSeed(first: number, random: number, round: number) {
  return ((random & 0xffffff00) | (((first & 255) + round) % 6)) >>> 0;
}

const inOval = (spot: Spot, shape: Oval): boolean => {
  const dx = (spot.x - shape.x) / shape.rx, dy = (spot.y - shape.y) / shape.ry;
  return dx * dx + dy * dy <= 1;
};
// A polynomial smooth maximum rounds the join between two overlapping banks.
function joinBanks(a: number, b: number): number {
  const blend = 20, overlap = Math.max(0, blend - Math.abs(a - b));
  return Math.max(a, b) + overlap * overlap / (4 * blend);
}
function pathMargin(hole: GolfHole, x: number, z: number, smooth: boolean): number {
  const path = hole.path;
  let best = -Infinity;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!, b = path[i]!, dx = b.x - a.x, dy = b.y - a.y;
    const share = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.y) * dy) / (dx * dx + dy * dy || 1)));
    const ex = x - a.x - dx * share, ey = z - a.y - dy * share;
    const margin = hole.width / 2 - Math.sqrt(ex * ex + ey * ey);
    best = smooth ? joinBanks(best, margin) : Math.max(best, margin);
  }
  return best;
}
function ovalMargin(shape: Oval, x: number, z: number): number {
  const rx = shape.rx + 14, ry = shape.ry + 14;
  const dx = (x - shape.x) / rx, dz = (z - shape.y) / ry;
  return (1 - Math.sqrt(dx * dx + dz * dz)) * Math.min(rx, ry);
}
/** Shared by the island mesh and scoring. Positive inland, zero on the edge.
 * Coordinates are in metres, with z corresponding to the map's y. */
export function landMargin(hole: GolfHole, x: number, z: number): number {
  let margin = joinBanks(pathMargin(hole, x, z, true) + 42, ovalMargin(hole.green, x, z));
  for (const pond of hole.water) margin = joinBanks(margin, ovalMargin(pond, x, z));
  for (const bunker of hole.sand) margin = joinBanks(margin, ovalMargin(bunker, x, z));
  for (const tree of hole.trees) {
    const dx = x - tree.x, dz = z - tree.y;
    margin = joinBanks(margin, tree.r + 15 - Math.sqrt(dx * dx + dz * dz));
  }
  return margin;
}
/** What the ball lies on at this spot. */
export function lieAt(hole: GolfHole, spot: Spot): Lie {
  if (inOval(spot, hole.green)) return 'green';
  if (insideHazard(hole, 'water', spot)) return 'water';
  if (insideHazard(hole, 'sand', spot)) return 'sand';
  if (hole.trees.some(({ x, y, r }) => { const dx = spot.x - x, dy = spot.y - y; return dx * dx + dy * dy <= r * r; })) return 'tree';
  return pathMargin(hole, spot.x, spot.y, false) >= 0 ? 'fairway' : 'rough';
}

/** The saved club, direction (length 1,000) and power in percent. */
export interface GolfInput { dx: number; dy: number; power: number; club: Club }
export const MAX_SHOTS = GREENWAY.holes * GOLF.maxStrokes;
export function golfInput(dx: number, dy: number, power: number, club: Club): GolfInput {
  const length = Math.sqrt(dx * dx + dy * dy) || 1;
  return { dx: whole(dx / length * 1000, -1000, 1000), dy: whole(dy / length * 1000, -1000, 1000), power: whole(power, GOLF.minPower, 100), club };
}
const isClub = (value: unknown): value is Club => typeof value === 'string' && Object.hasOwn(CLUBS, value);
export function cleanGolf(value: unknown): GolfInput[] | string {
  if (!Array.isArray(value) || value.length > MAX_SHOTS) return '골프 기록이 올바르지 않아요.';
  const inputs: GolfInput[] = [];
  for (const raw of value) {
    const entry = record(raw);
    if (!entry || !isClub(entry.club)) return '골프채를 확인해 주세요.';
    const { dx, dy, power, club } = entry;
    if (!isWhole(dx, -1000, 1000) || !isWhole(dy, -1000, 1000) || !isWhole(power, GOLF.minPower, 100)
      || Math.abs(Math.sqrt(dx * dx + dy * dy) - 1000) > 1) return '친 방향과 세기가 올바르지 않아요.';
    inputs.push({ dx, dy, power, club });
  }
  return inputs;
}

const at = (x: number, y: number): Spot => ({ x, y });

/** Sixteen ways the wind can blow, as unit steps on the stage (y grows downward). */
const COMPASS: readonly Spot[] = [
  at(1, 0), at(0.9239, 0.3827), at(0.7071, 0.7071), at(0.3827, 0.9239), at(0, 1), at(-0.3827, 0.9239), at(-0.7071, 0.7071), at(-0.9239, 0.3827),
  at(-1, 0), at(-0.9239, -0.3827), at(-0.7071, -0.7071), at(-0.3827, -0.9239), at(0, -1), at(0.3827, -0.9239), at(0.7071, -0.7071), at(0.9239, -0.3827),
];
export interface GolfWind extends Spot { /** Tenths of a metre per second. */ force: number; /** 0–15, clockwise from a wind to the right. */ turn: number }
export function golfWinds(seed: number): GolfWind[] {
  const random = randomOf(seed);
  return Array.from({ length: GREENWAY.holes }, () => {
    const turn = Math.floor(random() * COMPASS.length), force = GOLF.windMin + Math.floor(random() * (GOLF.windMax - GOLF.windMin + 1));
    return { ...COMPASS[turn]!, force, turn };
  });
}

const STEP = 1 / 120;
export const GOLF_FRAME_DT = STEP * 2;
/** Rolling resistance in m/s², in the shortened time of a shot animation. */
const DRAG: Record<Lie, number> = { green: 24, fairway: 30, rough: 80, sand: 240, tree: 120, water: 0 };
// A 2% grade supplies a quarter of the rolling resistance. Even the steepest
// green is below the threshold at which a ball could accelerate indefinitely.
const GRAVITY = 300;
const REBOUNDS = [
  { travel: .44, height: 1 }, { travel: .29, height: .34 }, { travel: .17, height: .105 },
];
/** A fast shot still carrying more than 2.5 m of roll skips over the cup. */
const DROP_SPEED = Math.sqrt(2 * DRAG.green * 2.5);

export interface GolfShot {
  input: GolfInput;
  putt: boolean;
  from: Spot;
  /** The flight: where it lands and how long it is in the air. Null for a ball that only rolls. */
  flight: { to: Spot; seconds: number; height: number } | null;
  /** Path after first contact, sampled every GOLF_FRAME_DT, including hops. */
  roll: Spot[];
  /** Indices into roll bounding each airborne arc. */
  bounces: { start: number; end: number; height: number }[];
  /** Where the ball lies afterwards, including a return after water or out of bounds. */
  to: Spot;
  lie: Lie;
  holed: boolean; splash: boolean; out?: boolean;
}
/** No club is forced by the lie. A putter always rolls and all other clubs fly. */
export function reachOf(lie: Lie, power: number, club: Club): number {
  const spec = CLUBS[club];
  const factor = lie === 'water' ? 0 : lie === 'green' || lie === 'fairway' ? 1 : spec[lie];
  return spec.metres * factor * power / 100;
}
/** Landing point without wind or the end of a putt on a uniform surface. */
export function golfAim(from: Spot, lie: Lie, input: GolfInput): Spot {
  const reach = reachOf(lie, input.power, input.club), length = Math.sqrt(input.dx * input.dx + input.dy * input.dy);
  return { x: from.x + input.dx / length * reach, y: from.y + input.dy / length * reach };
}
export function hitGolf(hole: GolfHole, from: Spot, lie: Lie, input: GolfInput, wind: GolfWind): GolfShot {
  const club = CLUBS[input.club], putt = input.club === 'putter';
  const length = Math.sqrt(input.dx * input.dx + input.dy * input.dy), ux = input.dx / length, uy = input.dy / length;
  const reach = reachOf(lie, input.power, input.club);
  let p = { ...from }, flight: GolfShot['flight'] = null;
  if (!putt) {
    const drift = GOLF.wind * wind.force / 10 * club.wind * reach / club.metres;
    p = { x: from.x + ux * reach + wind.x * drift, y: from.y + uy * reach + wind.y * drift };
    flight = { to: p, seconds: .4 + reach / 225, height: reach * club.loft };
  }
  // Use v² = 2ad to set the launch or landing speed. Subsequent deceleration
  // follows the surface under the rolling ball, even when it crosses a fringe.
  let speed = Math.sqrt(2 * (putt ? DRAG[lie] * reach : DRAG.fairway * club.roll * reach / club.metres));
  const roll: Spot[] = [], bounces: GolfShot['bounces'] = [];
  const base = { input, putt, from: { ...from }, flight, roll, bounces };
  let on = lieAt(hole, p);
  let vx = ux * speed, vy = uy * speed;
  for (let step = 0; ;) {
    // Every marked surface has a bank around it. Only rough can reach the edge.
    const out = on === 'rough' && landMargin(hole, p.x, p.y) <= 0;
    if (step % 2 === 0 || on === 'water' || out || speed === 0) roll.push(p);
    if (out) return { ...base, to: { ...from }, lie, holed: false, splash: false, out: true };
    if (on === 'water') return { ...base, to: { ...from }, lie, holed: false, splash: true };
    const cx = p.x - hole.cup.x, cy = p.y - hole.cup.y;
    if (cx * cx + cy * cy <= GREENWAY.cup * GREENWAY.cup && speed <= DROP_SPEED) {
      roll.push({ ...hole.cup });
      return { ...base, to: { ...hole.cup }, lie: 'green', holed: true, splash: false };
    }
    if (speed <= 0) break;
    const drag = DRAG[on];
    // Spend part of the remaining rollout on each rebound. Only test for a
    // cup, new lie or penalty at actual contacts, never at the top of an arc.
    const rebound = REBOUNDS[bounces.length];
    if (step === 0 && flight && rebound) {
      const spring = on === 'fairway' ? 1 : on === 'green' ? .86 : on === 'rough' ? .35 : 0;
      const fraction = rebound.travel * spring;
      const distance = fraction * speed * speed / (2 * drag);
      const height = flight.height * .055 * spring * rebound.height;
      if (distance > .2 && height > .08) {
        const frames = Math.max(3, Math.round(distance / speed / GOLF_FRAME_DT));
        const start = roll.length - 1;
        bounces.push({ start, end: start + frames, height });
        for (let i = 1; i < frames; i++) {
          roll.push(at(p.x + ux * distance * i / frames, p.y + uy * distance * i / frames));
        }
        p = at(p.x + ux * distance, p.y + uy * distance);
        speed *= Math.sqrt(1 - fraction);
        vx = ux * speed; vy = uy * speed;
        on = lieAt(hole, p);
        continue;
      }
    }
    // Accelerate down the local fall line, then brake along the new velocity.
    // Never reverse a nearly stationary ball in the last fraction of a step.
    let ax = 0, ay = 0;
    if (on === 'green') {
      const slope = greenSlope(hole, p.x, p.y);
      ax = slope.x * GRAVITY; ay = slope.y * GRAVITY;
    }
    let nx = vx + ax * STEP, ny = vy + ay * STEP;
    const free = Math.sqrt(nx * nx + ny * ny);
    const next = Math.max(0, free - drag * STEP);
    const dt = next ? STEP : STEP * speed / (speed + drag * STEP - free);
    const factor = next ? next / free : 0;
    nx *= factor; ny *= factor;
    p = at(p.x + (vx + nx) * dt * .5, p.y + (vy + ny) * dt * .5);
    vx = nx; vy = ny; speed = next;
    on = lieAt(hole, p);
    step++;
  }
  return { ...base, to: { ...p }, lie: on, holed: false, splash: false };
}

export interface HoleScore { strokes: number; holed: boolean; water: number }
export interface GolfGame {
  readonly course: readonly GolfHole[];
  readonly hole: number; readonly over: boolean;
  readonly ball: Spot; readonly lie: Lie;
  readonly strokes: number;
  readonly wind: GolfWind;
  /** Finished holes. */
  readonly scores: readonly HoleScore[];
  hit(input: GolfInput): GolfShot;
}
export function startGolf(seed: number): GolfGame {
  const course = courseFor(seed), winds = golfWinds(seed), scores: HoleScore[] = [];
  let hole = 0, over = false, strokes = 0, water = 0;
  let ball: Spot = { ...course[0]!.tee }, lie: Lie = 'fairway';
  return {
    course,
    get hole() { return hole; }, get over() { return over; }, get ball() { return ball; }, get lie() { return lie; },
    get strokes() { return strokes; }, get wind() { return winds[hole]!; }, get scores() { return scores; },
    hit(input) {
      const shot = hitGolf(course[hole]!, ball, lie, input, winds[hole]!);
      if (over) return shot;
      strokes += 1 + (shot.splash || shot.out ? GOLF.waterStrokes : 0);
      if (shot.splash) water++;
      ball = shot.to; lie = shot.lie;
      if (shot.holed || strokes >= GOLF.maxStrokes) {
        scores.push({ strokes: Math.min(strokes, GOLF.maxStrokes), holed: shot.holed && strokes <= GOLF.maxStrokes, water });
        strokes = 0; water = 0;
        if (hole + 1 >= GREENWAY.holes) over = true;
        else { hole++; ball = { ...course[hole]!.tee }; lie = 'fairway'; }
      }
      return shot;
    },
  };
}
export interface GolfResult { holes: HoleScore[]; /** Holes not played count as the most strokes. */ strokes: number; complete: boolean; used: number; playedMs: number }
export function judgeGolf(inputs: readonly GolfInput[], seed: number): GolfResult {
  const game = startGolf(seed);
  let used = 0;
  for (const input of inputs) { if (game.over) break; game.hit(input); used++; }
  const played = game.scores.reduce((sum, hole) => sum + hole.strokes, 0);
  return { holes: [...game.scores], strokes: played + (GREENWAY.holes - game.scores.length) * GOLF.maxStrokes, complete: game.over, used, playedMs: used * GOLF.shotMs };
}
