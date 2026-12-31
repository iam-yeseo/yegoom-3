import { isWhole, randomOf, whole } from './math';

// 골프. Nine short holes seen from above. A hole is drawn on a 360 × 560 stage
// and played on the same numbers: distances are stage units, and one unit is
// UNIT_M metres of golf.
export const GREENWAY = { width: 360, height: 560, holes: 9, unitM: 0.3, cup: 7, ball: 5, edge: 10 } as const;
export const GOLF = {
  maxStrokes: 8, waterStrokes: 1,
  /** How far the ball flies at full power, by where it lies. */
  carry: { fairway: 300, rough: 235, sand: 150, green: 0 },
  /** The longest putt, and the longest chip that never leaves the ground. */
  putt: 170,
  /** Under this much power a shot off the green is a short chip; the ball needs some push to fly. */
  minPower: 3,
  /** Sideways and along: this many units per metre per second at a full 300 unit flight. */
  wind: 6.5, windMin: 5, windMax: 50,
  shotMs: 1_200,
} as const;
export type Lie = 'fairway' | 'rough' | 'sand' | 'green' | 'water' | 'tree';
export interface Spot { x: number; y: number }
export interface Oval extends Spot { rx: number; ry: number }
export interface GolfHole {
  par: number; tee: Spot; cup: Spot;
  /** The fairway is a rounded ribbon along this path. */
  path: readonly Spot[]; width: number;
  green: Oval; sand: readonly Oval[]; water: readonly Oval[]; trees: readonly (Spot & { r: number })[];
}
const at = (x: number, y: number): Spot => ({ x, y });
const oval = (x: number, y: number, rx: number, ry = rx): Oval => ({ x, y, rx, ry });
const tree = (x: number, y: number, r = 17) => ({ x, y, r });
/** Nine holes, each made to be reached in one or two shots and a putt. */
export const COURSE: readonly GolfHole[] = [
  { par: 3, tee: at(182, 500), cup: at(196, 172), path: [at(182, 500), at(190, 330), at(196, 176)], width: 118, green: oval(196, 176, 56, 50),
    sand: [oval(272, 208, 26, 20)], water: [], trees: [tree(52, 150), tree(76, 250), tree(312, 340), tree(300, 430), tree(58, 420)] },
  { par: 3, tee: at(120, 502), cup: at(238, 196), path: [at(120, 502), at(150, 370), at(238, 200)], width: 104, green: oval(236, 200, 52, 48),
    sand: [oval(168, 200, 22, 26)], water: [oval(282, 372, 46, 36)], trees: [tree(48, 190), tree(70, 300), tree(320, 110), tree(322, 470), tree(40, 520)] },
  { par: 4, tee: at(82, 508), cup: at(272, 112), path: [at(82, 508), at(96, 330), at(170, 220), at(270, 118)], width: 98, green: oval(270, 116, 50, 46),
    sand: [oval(206, 88, 24, 18), oval(322, 172, 20, 22)], water: [oval(238, 330, 60, 42)], trees: [tree(44, 130), tree(84, 176), tree(316, 420), tree(280, 480), tree(334, 260)] },
  { par: 3, tee: at(186, 506), cup: at(178, 150), path: [at(186, 506), at(184, 440)], width: 92, green: oval(178, 156, 60, 52),
    sand: [oval(106, 208, 22, 18)], water: [oval(182, 310, 124, 54)], trees: [tree(38, 200), tree(322, 196), tree(318, 110), tree(40, 440), tree(320, 450), tree(48, 90)] },
  { par: 4, tee: at(284, 510), cup: at(96, 128), path: [at(284, 510), at(276, 350), at(190, 250), at(100, 134)], width: 100, green: oval(98, 132, 50, 48),
    sand: [oval(164, 128, 20, 28), oval(206, 330, 22, 18)], water: [oval(70, 300, 48, 40)], trees: [tree(320, 120), tree(278, 164), tree(60, 420), tree(104, 478), tree(332, 260), tree(36, 210)] },
  { par: 3, tee: at(70, 470), cup: at(290, 214), path: [at(70, 470), at(170, 372), at(290, 218)], width: 96, green: oval(288, 218, 48, 50),
    sand: [oval(228, 168, 22, 20), oval(300, 292, 28, 16)], water: [oval(120, 262, 50, 34)], trees: [tree(56, 120), tree(130, 100), tree(230, 470), tree(300, 440), tree(332, 120)] },
  { par: 4, tee: at(180, 516), cup: at(180, 96), path: [at(180, 516), at(110, 380), at(110, 240), at(178, 104)], width: 92, green: oval(180, 102, 50, 44),
    sand: [oval(246, 120, 20, 26)], water: [oval(226, 300, 58, 62)], trees: [tree(38, 150), tree(36, 330), tree(326, 190), tree(322, 420), tree(290, 60), tree(48, 480)] },
  { par: 3, tee: at(300, 500), cup: at(120, 220), path: [at(300, 500), at(210, 390), at(122, 224)], width: 100, green: oval(122, 224, 48, 46),
    sand: [oval(66, 270, 24, 18), oval(184, 196, 18, 26)], water: [oval(110, 372, 50, 34)], trees: [tree(60, 110), tree(196, 90), tree(312, 160), tree(326, 300), tree(180, 510), tree(52, 470)] },
  { par: 4, tee: at(74, 512), cup: at(248, 88), path: [at(74, 512), at(110, 372), at(236, 300), at(284, 190), at(250, 96)], width: 94, green: oval(248, 94, 52, 44),
    sand: [oval(184, 116, 20, 24), oval(168, 262, 24, 18)], water: [oval(248, 424, 56, 40), oval(110, 190, 44, 36)], trees: [tree(48, 90), tree(120, 60), tree(332, 300), tree(330, 500), tree(36, 330)] },
];
const inOval = (spot: Spot, shape: Oval, grow = 0): boolean => {
  const dx = (spot.x - shape.x) / (shape.rx + grow), dy = (spot.y - shape.y) / (shape.ry + grow);
  return dx * dx + dy * dy <= 1;
};
function gapToPath(spot: Spot, path: readonly Spot[]): number {
  let best = Infinity;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!, b = path[i]!, dx = b.x - a.x, dy = b.y - a.y;
    const share = Math.max(0, Math.min(1, ((spot.x - a.x) * dx + (spot.y - a.y) * dy) / (dx * dx + dy * dy)));
    const ex = spot.x - a.x - dx * share, ey = spot.y - a.y - dy * share;
    best = Math.min(best, Math.sqrt(ex * ex + ey * ey));
  }
  return best;
}
/** What the ball lies on at this spot. */
export function lieAt(hole: GolfHole, spot: Spot): Lie {
  if (inOval(spot, hole.green)) return 'green';
  if (hole.water.some(pond => inOval(spot, pond))) return 'water';
  if (hole.sand.some(bunker => inOval(spot, bunker))) return 'sand';
  if (hole.trees.some(({ x, y, r }) => { const dx = spot.x - x, dy = spot.y - y; return dx * dx + dy * dy <= r * r; })) return 'tree';
  return gapToPath(spot, hole.path) <= hole.width / 2 ? 'fairway' : 'rough';
}

/** Which way (a direction of length 1,000 in whole numbers) and how hard. */
export interface GolfInput { dx: number; dy: number; power: number }
export const MAX_SHOTS = GREENWAY.holes * GOLF.maxStrokes;
/** A drag as an input: any direction, scaled to length 1,000. */
export function golfInput(dx: number, dy: number, power: number): GolfInput {
  const length = Math.sqrt(dx * dx + dy * dy) || 1;
  return { dx: whole(dx / length * 1000, -1000, 1000), dy: whole(dy / length * 1000, -1000, 1000), power: whole(power, GOLF.minPower, 100) };
}
export function cleanGolf(value: unknown): GolfInput[] | string {
  if (!Array.isArray(value) || value.length > MAX_SHOTS) return '골프 기록이 올바르지 않아요.';
  const inputs: GolfInput[] = [];
  for (const entry of value as (Record<string, unknown> | null)[]) {
    if (!entry || !isWhole(entry.dx, -1000, 1000) || !isWhole(entry.dy, -1000, 1000) || !isWhole(entry.power, GOLF.minPower, 100)
      || entry.dx * entry.dx + entry.dy * entry.dy < 250_000) return '친 방향과 세기가 올바르지 않아요.';
    inputs.push({ dx: entry.dx, dy: entry.dy, power: entry.power });
  }
  return inputs;
}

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
/** How quickly the ground stops a rolling ball (units/s²). */
const DRAG: Record<Lie, number> = { green: 62, fairway: 150, rough: 360, sand: 1_100, tree: 900, water: 0 };
/** Speed left when a flown ball lands, as a share of how far it flew. */
const LANDING = 0.42;
/** A ball slower than this drops when it meets the cup. */
const DROP_SPEED = 92;
/** Seconds in the air for a flight this long. */
const flightTime = (distance: number): number => 0.55 + distance / 330;

export interface GolfShot {
  input: GolfInput;
  putt: boolean;
  from: Spot;
  /** The flight: where it lands and how long it is in the air. Null for a ball that only rolls. */
  flight: { to: Spot; seconds: number; height: number } | null;
  /** The roll, one spot every GOLF_FRAME_DT seconds from the landing. */
  roll: Spot[];
  /** Where the ball lies afterwards: in the cup, or back where it was after water. */
  to: Spot;
  lie: Lie;
  holed: boolean; splash: boolean;
}
export const isPutt = (lie: Lie): boolean => lie === 'green';
/** How far this power sends the ball from this lie: flying, or rolling on the green. */
export function reachOf(lie: Lie, power: number): number {
  if (isPutt(lie)) return GOLF.putt * power / 100;
  const full = lie === 'sand' ? GOLF.carry.sand : lie === 'fairway' ? GOLF.carry.fairway : GOLF.carry.rough;
  return full * power / 100;
}
/** Where a shot would come down (or a putt stop) with no wind: the dotted line. */
export function golfAim(from: Spot, lie: Lie, input: GolfInput): Spot {
  const reach = reachOf(lie, input.power), length = Math.sqrt(input.dx * input.dx + input.dy * input.dy);
  return { x: from.x + input.dx / length * reach, y: from.y + input.dy / length * reach };
}
export function hitGolf(hole: GolfHole, from: Spot, lie: Lie, input: GolfInput, wind: GolfWind): GolfShot {
  const putt = isPutt(lie), length = Math.sqrt(input.dx * input.dx + input.dy * input.dy), ux = input.dx / length, uy = input.dy / length;
  const reach = reachOf(lie, input.power);
  const p: Spot = { x: from.x, y: from.y };
  let vx: number, vy: number, flight: GolfShot['flight'] = null;
  if (putt) {
    const speed = Math.sqrt(2 * DRAG.green * reach);
    vx = ux * speed; vy = uy * speed;
  } else {
    const drift = GOLF.wind * wind.force / 10 * reach / GOLF.carry.fairway;
    p.x += ux * reach + wind.x * drift; p.y += uy * reach + wind.y * drift;
    flight = { to: keepIn({ ...p }), seconds: flightTime(reach), height: 12 + reach * 0.24 };
    p.x = flight.to.x; p.y = flight.to.y;
    // A short chip runs on a little; a long shot lands soft.
    const speed = Math.min(90, reach * LANDING + 14);
    vx = ux * speed; vy = uy * speed;
  }
  const roll: Spot[] = [{ ...p }];
  const base = { input, putt, from: { x: from.x, y: from.y }, flight, roll };
  let on = lieAt(hole, p);
  if (on === 'water') return { ...base, to: { x: from.x, y: from.y }, lie, holed: false, splash: true };
  for (let step = 1; step <= 120 * 12; step++) {
    const fast = Math.sqrt(vx * vx + vy * vy), drop = DRAG[on] * STEP;
    const cx = p.x - hole.cup.x, cy = p.y - hole.cup.y;
    if (cx * cx + cy * cy <= GREENWAY.cup * GREENWAY.cup && fast <= DROP_SPEED) {
      roll.push({ ...hole.cup });
      return { ...base, to: { ...hole.cup }, lie: 'green', holed: true, splash: false };
    }
    if (fast <= drop) break;
    const keep = (fast - drop) / fast;
    vx *= keep; vy *= keep;
    p.x += vx * STEP; p.y += vy * STEP;
    const kept = keepIn(p);
    if (kept.x !== p.x || kept.y !== p.y) { p.x = kept.x; p.y = kept.y; vx = 0; vy = 0; }
    on = lieAt(hole, p);
    if (step % 2 === 0) roll.push({ ...p });
    if (on === 'water') return { ...base, to: { x: from.x, y: from.y }, lie, holed: false, splash: true };
  }
  roll.push({ ...p });
  return { ...base, to: { ...p }, lie: on, holed: false, splash: false };
}
/** The course is fenced: a ball that would leave it stays at the edge. */
const keepIn = (spot: Spot): Spot => ({
  x: Math.max(GREENWAY.edge, Math.min(GREENWAY.width - GREENWAY.edge, spot.x)), y: Math.max(GREENWAY.edge, Math.min(GREENWAY.height - GREENWAY.edge, spot.y)),
});

export interface HoleScore { strokes: number; holed: boolean; water: number }
export interface GolfGame {
  readonly hole: number; readonly over: boolean;
  readonly ball: Spot; readonly lie: Lie;
  readonly strokes: number;
  readonly wind: GolfWind;
  /** Finished holes. */
  readonly scores: readonly HoleScore[];
  hit(input: GolfInput): GolfShot;
}
export function startGolf(seed: number): GolfGame {
  const winds = golfWinds(seed), scores: HoleScore[] = [];
  let hole = 0, over = false, strokes = 0, water = 0;
  let ball: Spot = { ...COURSE[0]!.tee }, lie: Lie = 'fairway';
  return {
    get hole() { return hole; }, get over() { return over; }, get ball() { return ball; }, get lie() { return lie; },
    get strokes() { return strokes; }, get wind() { return winds[hole]!; }, get scores() { return scores; },
    hit(input) {
      const shot = hitGolf(COURSE[hole]!, ball, lie, input, winds[hole]!);
      if (over) return shot;
      strokes += 1 + (shot.splash ? GOLF.waterStrokes : 0);
      if (shot.splash) water++;
      ball = shot.to; lie = shot.lie;
      if (shot.holed || strokes >= GOLF.maxStrokes) {
        scores.push({ strokes: Math.min(strokes, GOLF.maxStrokes), holed: shot.holed && strokes <= GOLF.maxStrokes, water });
        strokes = 0; water = 0;
        if (hole + 1 >= GREENWAY.holes) over = true;
        else { hole++; ball = { ...COURSE[hole]!.tee }; lie = 'fairway'; }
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
