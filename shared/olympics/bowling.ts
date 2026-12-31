import { isWhole, randomOf, whole } from './math';

// 볼링. Ten frames scored on the spot (current frame scoring): a strike is 30,
// a spare is 10 and the first throw, anything else is the pins that fell.
// The lane is seen from above in metres: x to the right from the middle, y
// from the foul line toward the pins.
export const LANE = {
  half: 0.525, length: 18.29, ballRadius: 0.108, pinRadius: 0.06,
  /** Pins stand 0.305 m apart in a triangle, so rows are this far from each other. */
  pinGap: 0.305, rowGap: 0.264,
  pit: 19.6,
} as const;
export const BOWLING = {
  frames: 10, strike: 30, spare: 10,
  /** Full `pos` (±100) puts the ball this far from the middle. */
  posReach: 0.4,
  /** Full `aim` (±100) leans the throw by this much sideways per metre of lane. */
  aimSlope: 0.055,
  speed: { min: 5, max: 11.5 },
  /** Pins are never set twice in quite the same place. */
  jitter: 0.006,
  throwMs: 1_500,
} as const;
/** Three whole numbers: where the ball stands, how hard and which way it is pushed. */
export interface BowlInput { pos: number; aim: number; power: number }
export const clampBowl = (input: BowlInput): BowlInput => ({ pos: whole(input.pos, -100, 100), aim: whole(input.aim, -100, 100), power: whole(input.power, 0, 100) });
export const MAX_THROWS = BOWLING.frames * 2;
export function cleanBowling(value: unknown): BowlInput[] | string {
  if (!Array.isArray(value) || value.length > MAX_THROWS) return '볼링 기록이 올바르지 않아요.';
  const inputs: BowlInput[] = [];
  for (const entry of value as (Record<string, unknown> | null)[]) {
    if (!entry || !isWhole(entry.pos, -100, 100) || !isWhole(entry.aim, -100, 100) || !isWhole(entry.power, 0, 100)) return '굴린 자리와 세기가 올바르지 않아요.';
    inputs.push({ pos: entry.pos, aim: entry.aim, power: entry.power });
  }
  return inputs;
}

/** Pin spots 1–10 as [across, row]: the head pin first. */
const SPOTS: readonly (readonly [number, number])[] = [[0, 0], [-0.5, 1], [0.5, 1], [-1, 2], [0, 2], [1, 2], [-1.5, 3], [-0.5, 3], [0.5, 3], [1.5, 3]];
export const PIN_COUNT = SPOTS.length;
export interface PinSpot { x: number; y: number }
/** Where the ten pins stand in this frame. */
export function rackOf(seed: number, frame: number): PinSpot[] {
  const random = randomOf((seed ^ Math.imul(frame + 1, 0xc2b2ae35)) >>> 0);
  return SPOTS.map(([across, row]) => ({
    x: across * LANE.pinGap + (random() * 2 - 1) * BOWLING.jitter,
    y: LANE.length + row * LANE.rowGap + (random() * 2 - 1) * BOWLING.jitter,
  }));
}
export const ballStart = (pos: number): number => BOWLING.posReach * pos / 100;
export const ballSpeed = (power: number): number => BOWLING.speed.min + (BOWLING.speed.max - BOWLING.speed.min) * power / 100;
export const ballSlope = (aim: number): number => BOWLING.aimSlope * aim / 100;

const STEP = 1 / 240;
const STEPS_PER_FRAME = 4;
/** One recorded picture of the crash every this many seconds. */
export const PIN_FRAME_DT = STEP * STEPS_PER_FRAME;
const MAX_STEPS = 240 * 2.2;
/** A pin that moved this far or fast has lost its feet. */
const TIP = { shift: 0.026, speed: 0.75 };
/** A falling pin lies down, so it sweeps a wider circle than it stood on. */
const FALLEN_RADIUS = 0.084;
const MASS = { ball: 6.4, pin: 1.55 };
const BOUNCE = { ball: 0.52, pin: 0.6 };
/** Sliding drag on a loose pin (m/s²) and the little the ball loses. */
const DRAG = { pin: 3.8, ball: 0.35 };

export interface PinState { x: number; y: number; fallen: boolean; /** Out of the picture, past the pit or the side. */ gone: boolean }
export interface CrashFrame { ball: { x: number; y: number }; pins: (PinState | null)[] }
export interface BowlResult {
  input: BowlInput;
  /** Indexes of the pins this throw knocked down. */
  fallen: number[];
  /** Where along the lane the ball dropped into the gutter; null when it reached the pins. */
  gutterAt: number | null;
  /** Seconds the ball rolls before the first pin could be touched. */
  rollS: number;
  /** The crash from that moment on. */
  frames: CrashFrame[];
  /** Seconds into the crash of every knock that makes a sound, and how hard it was. */
  knocks: { t: number; force: number }[];
}
interface Body { x: number; y: number; vx: number; vy: number; r: number; m: number; pin: number; home: PinSpot | null; fallen: boolean; gone: boolean }

/** One throw at the pins still standing. `count` is for the judge, who only asks
 * which pins fall: no pictures are kept, and it stops once every pin is down. */
export function rollBall(raw: BowlInput, rack: readonly PinSpot[], standing: readonly boolean[], count = false): BowlResult {
  const input = clampBowl(raw), slope = ballSlope(input.aim), start = ballStart(input.pos), speed = ballSpeed(input.power);
  const norm = Math.sqrt(1 + slope * slope), vx = speed * slope / norm, vy = speed / norm;
  // The crash is worked out from just before the head pin.
  const near = LANE.length - 0.35, reachX = start + slope * near;
  const edge = LANE.half;
  if (start + slope * near > edge || reachX < -edge) {
    const side = slope > 0 ? edge : -edge;
    return { input, fallen: [], gutterAt: (side - start) / slope, rollS: near / vy, frames: [], knocks: [] };
  }
  const bodies: Body[] = [{ x: reachX, y: near, vx, vy, r: LANE.ballRadius, m: MASS.ball, pin: -1, home: null, fallen: false, gone: false }];
  rack.forEach((spot, pin) => { if (standing[pin]) bodies.push({ x: spot.x, y: spot.y, vx: 0, vy: 0, r: LANE.pinRadius, m: MASS.pin, pin, home: spot, fallen: false, gone: false }); });
  const ball = bodies[0]!, frames: CrashFrame[] = [], knocks: BowlResult['knocks'] = [];
  const snapshot = () => {
    if (count) return;
    const pins: (PinState | null)[] = rack.map(() => null);
    for (const body of bodies) if (body.pin >= 0) pins[body.pin] = { x: body.x, y: body.y, fallen: body.fallen, gone: body.gone };
    frames.push({ ball: { x: ball.x, y: ball.y }, pins });
  };
  snapshot();
  const wall = edge + 0.24;
  let up = bodies.length - 1;
  for (let step = 1; step <= MAX_STEPS; step++) {
    let moving = false;
    for (const body of bodies) {
      if (body.gone) continue;
      const fast = Math.sqrt(body.vx * body.vx + body.vy * body.vy);
      if (fast === 0) continue;
      const drop = (body.pin < 0 ? DRAG.ball : DRAG.pin) * STEP;
      if (fast <= drop) { body.vx = 0; body.vy = 0; continue; }
      const keep = (fast - drop) / fast;
      body.vx *= keep; body.vy *= keep;
      body.x += body.vx * STEP; body.y += body.vy * STEP;
      moving = true;
      if (body.home && !body.fallen) {
        const dx = body.x - body.home.x, dy = body.y - body.home.y;
        if (dx * dx + dy * dy > TIP.shift * TIP.shift || fast > TIP.speed) { body.fallen = true; body.r = FALLEN_RADIUS; up--; }
      }
      if (body.y > LANE.pit) body.gone = true;
      // Loose pins bounce off the side boards; the ball drops into the gutter beside the pins.
      if (body.pin >= 0) {
        if (body.x > wall && body.vx > 0) { body.x = wall; body.vx = -body.vx * 0.45; }
        if (body.x < -wall && body.vx < 0) { body.x = -wall; body.vx = -body.vx * 0.45; }
      } else if (body.x > edge + 0.1 || body.x < -edge - 0.1) { body.vx = 0; body.x = body.x > 0 ? edge + 0.1 : -edge - 0.1; }
    }
    for (let i = 0; i < bodies.length; i++) {
      const a = bodies[i]!;
      if (a.gone) continue;
      const still = a.vx === 0 && a.vy === 0;
      for (let j = i + 1; j < bodies.length; j++) {
        const b = bodies[j]!;
        // Two bodies at rest have nothing to do with each other.
        if (b.gone || (still && b.vx === 0 && b.vy === 0)) continue;
        const dx = b.x - a.x, dy = b.y - a.y, reach = a.r + b.r, gap2 = dx * dx + dy * dy;
        if (gap2 >= reach * reach || gap2 < 1e-12) continue;
        const gap = Math.sqrt(gap2), nx = dx / gap, ny = dy / gap, total = a.m + b.m, overlap = reach - gap;
        // Two pins that only came to touch because one of them lay down wider push apart gently.
        const ease = a.fallen && b.fallen ? 0.35 : 1;
        a.x -= nx * overlap * b.m / total * ease; a.y -= ny * overlap * b.m / total * ease;
        b.x += nx * overlap * a.m / total * ease; b.y += ny * overlap * a.m / total * ease;
        const closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        if (closing <= 0) continue;
        const push = (1 + (a.pin < 0 ? BOUNCE.ball : BOUNCE.pin)) * closing / total;
        a.vx -= nx * push * b.m; a.vy -= ny * push * b.m; b.vx += nx * push * a.m; b.vy += ny * push * a.m;
        if (closing > 0.8) knocks.push({ t: step * STEP, force: Math.min(1, closing / 9) });
      }
    }
    if (count && !up) break;
    if (step % STEPS_PER_FRAME === 0) snapshot();
    if (!moving || bodies.every(body => body.gone || (body.vx === 0 && body.vy === 0))) break;
  }
  snapshot();
  return { input, fallen: bodies.filter(body => body.pin >= 0 && body.fallen).map(body => body.pin), gutterAt: null, rollS: near / vy, frames, knocks };
}

export interface FrameScore { throws: number[]; kind: 'strike' | 'spare' | 'open' | null; points: number | null }
/** What one frame is worth from the pins of its throws; null until it is over. */
export function scoreFrame(throws: readonly number[]): FrameScore {
  const [first, second] = throws;
  if (first === PIN_COUNT) return { throws: [...throws], kind: 'strike', points: BOWLING.strike };
  if (first === undefined || second === undefined) return { throws: [...throws], kind: null, points: null };
  return first + second === PIN_COUNT ? { throws: [...throws], kind: 'spare', points: BOWLING.spare + first } : { throws: [...throws], kind: 'open', points: first + second };
}
/** A game in progress: feed it throws one by one. */
export interface BowlingGame {
  readonly frame: number;
  /** 0 for the first throw of a frame, 1 for the second. */
  readonly turn: number;
  readonly over: boolean;
  readonly standing: readonly boolean[];
  readonly rack: readonly PinSpot[];
  scores(): FrameScore[];
  roll(input: BowlInput): BowlResult;
}
export function startBowling(seed: number, count = false): BowlingGame {
  const frames: number[][] = [[]];
  let frame = 0, rack = rackOf(seed, 0), standing = rack.map(() => true), over = false;
  return {
    get frame() { return frame; }, get turn() { return frames[frame]!.length; }, get over() { return over; },
    get standing() { return standing; }, get rack() { return rack; },
    scores: () => Array.from({ length: BOWLING.frames }, (_, index) => scoreFrame(frames[index] ?? [])),
    roll(input) {
      const result = rollBall(input, rack, standing, count);
      if (over) return result;
      standing = standing.map((up, pin) => up && !result.fallen.includes(pin));
      frames[frame]!.push(result.fallen.length);
      if (scoreFrame(frames[frame]!).points !== null) {
        if (frame + 1 >= BOWLING.frames) over = true;
        else { frame++; frames.push([]); rack = rackOf(seed, frame); standing = rack.map(() => true); }
      }
      return result;
    },
  };
}
export interface BowlingResult { frames: FrameScore[]; points: number; strikes: number; spares: number; complete: boolean; /** Inputs that were used; more than a game needs is a wrong record. */ used: number; playedMs: number }
export function judgeBowling(inputs: readonly BowlInput[], seed: number): BowlingResult {
  const game = startBowling(seed, true);
  let used = 0;
  for (const input of inputs) { if (game.over) break; game.roll(input); used++; }
  const frames = game.scores();
  return {
    frames, points: frames.reduce((sum, frame) => sum + (frame.points ?? 0), 0),
    strikes: frames.filter(frame => frame.kind === 'strike').length, spares: frames.filter(frame => frame.kind === 'spare').length,
    complete: game.over, used, playedMs: used * BOWLING.throwMs,
  };
}
