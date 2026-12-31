import { clamp, isWhole, randomOf, wave } from './math';

// 양궁. Five rounds of three arrows at a 122 cm face. Lengths are whole
// millimetres from the middle of the face: x to the right, y upward.
export const ARCHERY = {
  rounds: 5, arrows: 3,
  /** Ten rings of the same width; anything past the last is a miss. */
  ring: 61, face: 610, x10Radius: 30.5,
  /** A miss counts as this far from the middle at most, for the average. */
  missMm: 1_000,
  /** The wind pushes an arrow this far to the side for each metre per second. */
  windMm: 40, windMin: 5, windMax: 45,
  /** The aim breathes a little from the start and shakes more the longer the bow is held. */
  sway: { base: 5, steadyMs: 1_400, perSecond: 26, max: 150 },
  maxHoldMs: 60_000, minGapMs: 900, maxElapsedMs: 24 * 60 * 60_000,
} as const;
export const ARCHERY_TOTAL = ARCHERY.rounds * ARCHERY.arrows;
/** Where the sight pointed when the arrow was let go (without the shake), and how long the bow was held. */
export interface ArrowInput {
  x: number; y: number; hold: number;
  /** Game clock at release. Older arrows had only the round's base wind. */
  elapsedMs?: number;
}
const AIM_LIMIT = 900;
export function cleanArchery(value: unknown): ArrowInput[] | string {
  if (!Array.isArray(value) || value.length > ARCHERY_TOTAL) return '양궁 기록이 올바르지 않아요.';
  const arrows: ArrowInput[] = [];
  let previous = -1;
  for (const entry of value as (Record<string, unknown> | null)[]) {
    if (!entry || !isWhole(entry.x, -AIM_LIMIT, AIM_LIMIT) || !isWhole(entry.y, -AIM_LIMIT, AIM_LIMIT) || !isWhole(entry.hold, 0, ARCHERY.maxHoldMs)) return '조준한 자리가 올바르지 않아요.';
    // New records must include the wind clock on every release. Only replay
    // of older records in shootArrow can use the original fixed wind.
    if (!isWhole(entry.elapsedMs, previous + 1, ARCHERY.maxElapsedMs)) return '화살을 쏜 시간이 올바르지 않아요.';
    previous = entry.elapsedMs;
    arrows.push({ x: entry.x, y: entry.y, hold: entry.hold, elapsedMs: entry.elapsedMs });
  }
  return arrows;
}
export const clampAim = (value: number): number => Math.round(clamp(value, -AIM_LIMIT, AIM_LIMIT));

/** The wind of a round in tenths of a metre per second: minus blows to the left. */
export function archeryWinds(seed: number): number[] {
  const random = randomOf(seed);
  return Array.from({ length: ARCHERY.rounds }, () => {
    const force = ARCHERY.windMin + Math.floor(random() * (ARCHERY.windMax - ARCHERY.windMin + 1));
    return random() < 0.5 ? -force : force;
  });
}
/** A slow gust and a smaller ripple around each round's base. All three
 * arrows share the same wind at a given instant, including after a replay. */
export function archeryWindAt(seed: number, index: number, elapsedMs: number, winds: readonly number[] = archeryWinds(seed)): number {
  const round = Math.floor(index / ARCHERY.arrows), base = winds[round];
  if (!base) return 0;
  const random = randomOf(seed ^ Math.imul(round + 1, 0x9e3779b1));
  const t = clamp(elapsedMs, 0, ARCHERY.maxElapsedMs);
  const gust = 3.5 * wave(t / 7_000 + random()) + 1.5 * wave(t / 2_800 + random());
  return Math.sign(base) * clamp(Math.round(Math.abs(base) + gust), ARCHERY.windMin, ARCHERY.windMax);
}
/** How far the sight has wandered after the bow has been held this long. */
export function swayAt(seed: number, arrow: number, hold: number): { x: number; y: number } {
  const random = randomOf((seed ^ Math.imul(arrow + 1, 0x85ebca6b)) >>> 0);
  const a = random(), b = random(), c = random(), late = Math.max(0, hold - ARCHERY.sway.steadyMs) / 1000;
  const size = Math.min(ARCHERY.sway.max, ARCHERY.sway.base + ARCHERY.sway.perSecond * late);
  const t = hold / 1000;
  return {
    x: size * (0.7 * wave(t / 1.7 + a) + 0.3 * wave(t / 0.61 + c)),
    y: size * (0.7 * wave(t / 1.3 + b) + 0.3 * wave(t / 0.53 + a)),
  };
}
export interface ArrowResult { x: number; y: number; /** Millimetres from the middle. */ gap: number; points: number; x10: boolean }
/** A line belongs to the higher scoring ring. */
export const ringPoints = (gap: number): number => gap > ARCHERY.face ? 0 : Math.min(10, 11 - Math.ceil(gap / ARCHERY.ring));
export function shootArrow(input: ArrowInput, index: number, seed: number, winds: readonly number[] = archeryWinds(seed)): ArrowResult {
  const wind = input.elapsedMs === undefined ? winds[Math.floor(index / ARCHERY.arrows)] ?? 0 : archeryWindAt(seed, index, input.elapsedMs, winds);
  const sway = swayAt(seed, index, input.hold);
  const x = Math.round(input.x + sway.x + wind / 10 * ARCHERY.windMm), y = Math.round(input.y + sway.y);
  const gap = Math.sqrt(x * x + y * y);
  return { x, y, gap: Math.round(gap), points: ringPoints(gap), x10: gap <= ARCHERY.x10Radius };
}
/** Pack the three tie-breakers into one integer. Each place value exceeds
 * the full range of the lower one, so every ten beats any number of X10s. */
export const archeryTie = (tens: number, x10: number, average: number): number =>
  (tens * (ARCHERY_TOTAL + 1) + x10) * (ARCHERY.missMm + 1) - average;
export interface ArcheryResult { arrows: ArrowResult[]; points: number; tens: number; x10: number; /** Average gap in millimetres over all fifteen; an arrow not shot is a miss. */ average: number; complete: boolean; playedMs: number }
export function judgeArchery(inputs: readonly ArrowInput[], seed: number): ArcheryResult {
  const winds = archeryWinds(seed), arrows = inputs.map((input, index) => shootArrow(input, index, seed, winds));
  const gaps = arrows.reduce((sum, arrow) => sum + Math.min(ARCHERY.missMm, arrow.gap), 0) + (ARCHERY_TOTAL - arrows.length) * ARCHERY.missMm;
  const minimumMs = inputs.reduce((sum, input) => sum + input.hold, 0) + inputs.length * ARCHERY.minGapMs;
  return {
    arrows, points: arrows.reduce((sum, arrow) => sum + arrow.points, 0), tens: arrows.filter(arrow => arrow.points === 10).length,
    x10: arrows.filter(arrow => arrow.x10).length,
    average: Math.round(gaps / ARCHERY_TOTAL), complete: inputs.length === ARCHERY_TOTAL,
    playedMs: Math.max(minimumMs, inputs.at(-1)?.elapsedMs ?? 0),
  };
}
