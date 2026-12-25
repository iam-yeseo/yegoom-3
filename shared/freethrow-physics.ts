import { FREETHROW_MAX_SHOTS, FREETHROW_RULES } from './balance';
import type { FreeThrowShotInput, FreeThrowShotRecord } from './types';

// Deterministic free-throw physics shared by the browser and the Worker.
// Fixed time steps and polynomial motion keep each replay in sync.
//
// World units are metres and seconds. x points right, y up, z from the shooter
// toward the hoop. Sizes follow a regulation court: 4.19 m from the release
// point to the rim centre (the free-throw line), rim at 3.05 m.

/** A shot is two integers so it can be stored and re-simulated exactly. */
export interface ShotInput {
  /** 0–100: how hard the ball is thrown (swipe speed). */
  power: number;
  /** −100–100: left/right tilt of the swipe. 0 is straight down the lane. */
  aim: number;
}
export type ShotKind = 'swish' | 'bank' | 'rim-in' | 'rim-out' | 'board-out' | 'short' | 'long' | 'left' | 'right';
export type ShotEventType = 'rim' | 'board' | 'net' | 'floor';
export interface ShotEvent { t: number; type: ShotEventType }
export interface ShotFrame { x: number; y: number; z: number }
export interface ShotResult {
  input: ShotInput;
  made: boolean;
  kind: ShotKind;
  rimHits: number;
  boardHits: number;
  /** Ball centre every FRAME_DT seconds, starting at release. */
  frames: ShotFrame[];
  events: ShotEvent[];
  /** Seconds from release until the ball went through (made shots). */
  madeAt: number | null;
  /** Where the ball passed rim height on the way down, relative to the rim centre. */
  miss: { dx: number; dz: number } | null;
  /** Which part of the rim the ball touched first: front means short, back means long. */
  firstRim: RimSide | null;
  /** What the ball hit first. A shot off the glass first was long, whatever the rim did next. */
  firstContact: 'rim' | 'board' | null;
}
export type RimSide = 'front' | 'back' | 'left' | 'right';

export const COURT = {
  gravity: 9.81,
  ballRadius: 0.12,
  release: { x: 0, y: 2.05, z: 0 },
  rim: { x: 0, y: 3.05, z: 4.19, radius: 0.2286, tube: 0.01 },
  /** Front face of the backboard; the rim hangs 0.15 m in front of it. */
  board: { z: 4.57, halfWidth: 0.915, bottom: 2.9, top: 3.97 },
  /** The net hangs this far below the rim and narrows to this share of its radius. */
  net: { depth: 0.42, bottomScale: 0.62 },
} as const;
/** Launch elevation is fixed (≈52°); stored as cos/sin so no trigonometry runs here. */
const LAUNCH_COS = 0.615661475;
const LAUNCH_SIN = 0.788010754;
/** Swipe power 0–100 maps linearly onto this release speed range (m/s). */
export const SPEED = { min: 6.4, max: 8.0 } as const;
/** Full aim (±100) tilts the throw sideways by this ratio (≈ ±14°): the ball passes the hoop
 * 1.05 m to the side, which is the edge of the picture, so it visibly goes where it was thrown. */
export const AIM_RATIO = 0.25;
/** Engines 2 and 3 leaned by ≈ 6° at most. A set started with them is finished with them. */
const NARROW_AIM_RATIO = 0.105;
const aimRatio = (engine: number) => engine <= 3 ? NARROW_AIM_RATIO : AIM_RATIO;
const STEP = 1 / 240;
const STEPS_PER_FRAME = 4;
export const FRAME_DT = STEP * STEPS_PER_FRAME;
/** Hard cap on simulated time (also bounds Worker CPU). */
const MAX_STEPS = 240 * 5;
/** Simulation keeps running this long after the outcome is known, for the animation. */
const TAIL_STEPS = 240 * 1.1;
const RIM_RESTITUTION = 0.42;
const RIM_FRICTION = 0.8;
const BOARD_RESTITUTION = 0.85;
/** The glass keeps most sideways speed but soaks up the fall, so hard shots bounce long. */
const BOARD_SIDE_FRICTION = 0.9;
const BOARD_FALL_FRICTION = 0.45;
const FLOOR_RESTITUTION = 0.62;

export interface HoopMotion {
  /** Centre in world metres and sideways speed in metres per second. */
  x: number;
  vx: number;
  stage: 0 | 1 | 2 | 3 | 4;
}

// Turning points [ms since the first grab, metres right of centre]. Even at
// 40 cm the hoop is well inside the ±1.05 m reachable at the free-throw line.
const STILL = { x: COURT.rim.x, vx: 0, stage: 0 } as const;
const TRACK = [
  [5_000, 0], [6_400, 0.16], [9_200, -0.16], [12_000, 0.16],
  [14_000, -0.28], [16_000, 0.28], [18_000, -0.28], [20_000, 0.28],
  [21_250, -0.35], [22_500, 0.35], [23_750, -0.35], [25_000, 0.35],
] as const;
const LAST_TURN = TRACK[TRACK.length - 1];
const CENTRE = [FREETHROW_RULES.durationMs, 0] as const;
const FINISHES = [
  [LAST_TURN, [26_000, -0.30], [27_200, 0.40], [28_100, -0.25], [29_400, 0.36], CENTRE],
  [LAST_TURN, [26_200, -0.40], [27_100, 0.25], [28_400, -0.36], [29_450, 0.30], CENTRE],
] as const;

/** A slot selects the starting side and final rhythm for everyone playing it.
 * The hoop coasts to rest at centre for buzzer shots and the next practice lap. */
export function hoopMotion(elapsedMs: number, slot = 0): HoopMotion {
  const ms = elapsedMs % FREETHROW_RULES.durationMs;
  if (ms < 5_000) return STILL;
  const stage = ms < 12_000 ? 1 : ms < 20_000 ? 2 : ms < 25_000 ? 3 : 4;
  const stops = stage === 4 ? FINISHES[(slot >> 1) & 1] : TRACK;
  let i = 1;
  while (ms > stops[i][0]) i++;
  const [start, from] = stops[i - 1], [end, to] = stops[i];
  // Smoothstep and its derivative: position and velocity agree at every turn.
  const u = (ms - start) / (end - start);
  const direction = slot & 1 ? -1 : 1;
  const x = from + (to - from) * u * u * (3 - 2 * u);
  const vx = (to - from) * 6 * u * (1 - u) * 1000 / (end - start);
  return { x: direction * x, vx: direction * vx, stage };
}

export function clampShot(input: ShotInput): ShotInput {
  const round = (value: number, low: number, high: number) => Math.max(low, Math.min(high, Math.round(Number.isFinite(value) ? value : 0)));
  return { power: round(input.power, 0, 100), aim: round(input.aim, -100, 100) };
}
export function validShot(value: unknown): value is ShotInput {
  const input = value && typeof value === 'object' ? value as Record<string, unknown> : null;
  return !!input && Number.isInteger(input.power) && Number.isInteger(input.aim)
    && (input.power as number) >= 0 && (input.power as number) <= 100
    && (input.aim as number) >= -100 && (input.aim as number) <= 100;
}

/** Only the swipe and release time are inputs. Discard any supplied outcomes. */
export function cleanShots(value: unknown): FreeThrowShotInput[] | string {
  if (!Array.isArray(value) || value.length > FREETHROW_MAX_SHOTS) return '던진 공의 기록이 올바르지 않아요.';
  const { minGapMs, durationMs } = FREETHROW_RULES;
  let last = -minGapMs;
  const shots: FreeThrowShotInput[] = [];
  for (const shot of value as unknown[]) {
    if (!validShot(shot)) return '세기와 방향이 올바르지 않아요.';
    const t = 't' in shot ? shot.t : undefined;
    if (typeof t !== 'number' || !Number.isInteger(t) || t < 0 || t > durationMs || t - last < minGapMs) return '던진 시간이 올바르지 않아요.';
    last = t;
    shots.push({ power: shot.power, aim: shot.aim, t });
  }
  return shots;
}

/** Replay using the set's original slot, even during the next slot's grace period. */
export function replayShots(shots: FreeThrowShotInput[], slot: number, engine: number): FreeThrowShotRecord[] {
  return shots.map((shot, index) => {
    const result = simulateShot(shot, engine === FREETHROW_RULES.fixedEngine ? 0 : shot.t, slot, aimRatio(engine));
    return { index, power: shot.power, aim: shot.aim, made: result.made, kind: result.kind };
  });
}

export function launchVelocity(input: ShotInput, ratio: number = AIM_RATIO): ShotFrame {
  const speed = SPEED.min + (SPEED.max - SPEED.min) * input.power / 100;
  const side = ratio * input.aim / 100;
  const flat = speed * LAUNCH_COS;
  const norm = Math.sqrt(1 + side * side);
  return { x: flat * side / norm, y: speed * LAUNCH_SIN, z: flat / norm };
}

/** elapsedMs is the release time, measured from the first grab. With the
 * default zero, the full five-second simulation stays on the original court. */
export function simulateShot(raw: ShotInput, elapsedMs = 0, slot = 0, ratio: number = AIM_RATIO): ShotResult {
  const input = clampShot(raw);
  const { ballRadius: r, gravity: g, rim, board, net } = COURT;
  const reach = r + rim.tube;
  const frontEdge = rim.z - rim.radius - reach;
  const boardBottom = board.bottom - r * 0.5;
  const p: ShotFrame = { ...COURT.release };
  const v = launchVelocity(input, ratio);
  const frames: ShotFrame[] = [{ x: p.x, y: p.y, z: p.z }];
  const events: ShotEvent[] = [];
  let rimHits = 0, boardHits = 0, touchingRim = false, touchingBoard = false;
  let boardX = 0, firstRim: RimSide | null = null, firstContact: 'rim' | 'board' | null = null;
  let made = false, madeAt: number | null = null, miss: { dx: number; dz: number } | null = null;
  let decidedAt = -1, peaked = false, inNet = false;
  for (let step = 1; step <= MAX_STEPS; step++) {
    const t = step * STEP;
    const before = p.y;
    v.y -= g * STEP;
    p.x += v.x * STEP; p.y += v.y * STEP; p.z += v.z * STEP;
    if (v.y < 0) peaked = true;

    // Only sample the track near the hoop, in the net or when measuring a
    // miss. Skipping the approach and floor bounces keeps 121-ball replays cheap.
    const nearHoop = p.z >= frontEdge && p.y >= boardBottom;
    const crossing = before >= rim.y && p.y < rim.y;
    const hoop = elapsedMs && (nearHoop || inNet || crossing) ? hoopMotion(elapsedMs + t * 1000, slot) : STILL;
    // Rim: a thin torus. The closest point on its centre circle pushes the ball out.
    const rx = p.x - hoop.x, rz = p.z - rim.z;
    const flat = Math.sqrt(rx * rx + rz * rz);
    const ux = flat > 1e-9 ? rx / flat : 1, uz = flat > 1e-9 ? rz / flat : 0;
    const nx = p.x - (hoop.x + ux * rim.radius), ny = p.y - rim.y, nz = p.z - (rim.z + uz * rim.radius);
    const gap = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (gap < reach && gap > 1e-9) {
      const ox = nx / gap, oy = ny / gap, oz = nz / gap;
      const push = reach - gap;
      p.x += ox * push; p.y += oy * push; p.z += oz * push;
      const relativeX = v.x - hoop.vx;
      const into = relativeX * ox + v.y * oy + v.z * oz;
      if (into < 0) {
        const tx = relativeX - into * ox, ty = v.y - into * oy, tz = v.z - into * oz;
        const bounce = -into * RIM_RESTITUTION;
        v.x = tx * RIM_FRICTION + ox * bounce + hoop.vx; v.y = ty * RIM_FRICTION + oy * bounce; v.z = tz * RIM_FRICTION + oz * bounce;
      }
      if (!touchingRim) {
        rimHits++; events.push({ t, type: 'rim' }); firstContact ??= 'rim';
        if (!firstRim) firstRim = uz < -0.6 ? 'front' : uz > 0.6 ? 'back' : ux < 0 ? 'left' : 'right';
      }
      touchingRim = true;
    } else touchingRim = false;

    // Backboard: the front face only. A ball wide of the board flies past it.
    if (p.z + r > board.z && p.z < board.z && Math.abs(p.x - hoop.x) < board.halfWidth + r * 0.5
      && p.y > boardBottom && p.y < board.top + r * 0.5) {
      p.z = board.z - r;
      if (v.z > 0) {
        v.z = -v.z * BOARD_RESTITUTION; v.x = (v.x - hoop.vx) * BOARD_SIDE_FRICTION + hoop.vx; v.y *= BOARD_FALL_FRICTION;
        if (!touchingBoard) {
          boardHits++; events.push({ t, type: 'board' });
          if (!firstContact) { firstContact = 'board'; boardX = p.x - hoop.x; }
        }
      }
      touchingBoard = true;
    } else touchingBoard = false;

    // Through the hoop: the centre crosses rim height downward inside the ring.
    if (!made && decidedAt < 0 && before >= rim.y && p.y < rim.y) {
      const dx = p.x - hoop.x, dz = p.z - rim.z;
      if (dx * dx + dz * dz < rim.radius * rim.radius) {
        made = true; madeAt = t; decidedAt = step; inNet = true;
        events.push({ t, type: 'net' });
      } else if (!miss && peaked) miss = { dx, dz };
    }
    // The net slows the ball and pulls it toward the centre while it falls through.
    if (inNet) {
      if (p.y > rim.y - net.depth) {
        v.x = (v.x - hoop.vx) * 0.9 + hoop.vx; v.z *= 0.9; v.y *= 0.985;
        p.x += (hoop.x - p.x) * 0.06; p.z += (rim.z - p.z) * 0.06;
      } else inNet = false;
    }

    // Floor: a miss is final once the ball lands; keep bouncing for the animation.
    if (p.y < r) {
      p.y = r;
      if (v.y < 0) {
        if (v.y < -1) events.push({ t, type: 'floor' });
        v.y = -v.y * FLOOR_RESTITUTION; v.x *= 0.8; v.z *= 0.8;
      }
      if (decidedAt < 0) decidedAt = step;
    }
    if (step % STEPS_PER_FRAME === 0) frames.push({ x: p.x, y: p.y, z: p.z });
    if (decidedAt >= 0 && step - decidedAt >= TAIL_STEPS) break;
  }
  return { input, made, kind: classify(made, firstContact, boardX, miss), rimHits, boardHits, frames, events, madeAt, miss, firstRim, firstContact };
}

function classify(made: boolean, first: 'rim' | 'board' | null, boardX: number, miss: { dx: number; dz: number } | null): ShotKind {
  if (made) return first === 'board' ? 'bank' : first === 'rim' ? 'rim-in' : 'swish';
  // Glass wide of the rim means the direction was off, not the power.
  if (first === 'board') return boardX < -COURT.rim.radius ? 'left' : boardX > COURT.rim.radius ? 'right' : 'board-out';
  if (first === 'rim') return 'rim-out';
  if (!miss) return 'short';
  const side = Math.abs(miss.dx), depth = Math.abs(miss.dz);
  if (side > depth) return miss.dx < 0 ? 'left' : 'right';
  return miss.dz < 0 ? 'short' : 'long';
}
