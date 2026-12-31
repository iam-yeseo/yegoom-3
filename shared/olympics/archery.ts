import { clamp, isWhole, randomOf, wave } from './math';

// 양궁. Five rounds of three arrows at a 122 cm face. Lengths are whole
// millimetres from the middle of the face: x to the right, y upward.
export const ARCHERY = {
  rounds: 5, arrows: 3,
  /** Ten rings of the same width; anything past the last is a miss. */
  ring: 61, face: 610,
  /** A miss counts as this far from the middle at most, for the average. */
  missMm: 1_000,
  /** The wind pushes an arrow this far to the side for each metre per second. */
  windMm: 40, windMin: 5, windMax: 45,
  /** The aim breathes a little from the start and shakes more the longer the bow is held. */
  sway: { base: 5, steadyMs: 1_400, perSecond: 26, max: 150 },
  maxHoldMs: 60_000, minGapMs: 900,
} as const;
export const ARCHERY_TOTAL = ARCHERY.rounds * ARCHERY.arrows;
/** Where the sight pointed when the arrow was let go (without the shake), and how long the bow was held. */
export interface ArrowInput { x: number; y: number; hold: number }
const AIM_LIMIT = 900;
export function cleanArchery(value: unknown): ArrowInput[] | string {
  if (!Array.isArray(value) || value.length > ARCHERY_TOTAL) return '양궁 기록이 올바르지 않아요.';
  const arrows: ArrowInput[] = [];
  for (const entry of value as (Record<string, unknown> | null)[]) {
    if (!entry || !isWhole(entry.x, -AIM_LIMIT, AIM_LIMIT) || !isWhole(entry.y, -AIM_LIMIT, AIM_LIMIT) || !isWhole(entry.hold, 0, ARCHERY.maxHoldMs)) return '조준한 자리가 올바르지 않아요.';
    arrows.push({ x: entry.x, y: entry.y, hold: entry.hold });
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
export interface ArrowResult { x: number; y: number; /** Millimetres from the middle. */ gap: number; points: number }
export const ringPoints = (gap: number): number => (gap > ARCHERY.face ? 0 : Math.max(1, 10 - Math.floor(gap / ARCHERY.ring)));
export function shootArrow(input: ArrowInput, index: number, seed: number, winds: readonly number[] = archeryWinds(seed)): ArrowResult {
  const wind = winds[Math.floor(index / ARCHERY.arrows)] ?? 0, sway = swayAt(seed, index, input.hold);
  const x = Math.round(input.x + sway.x + wind / 10 * ARCHERY.windMm), y = Math.round(input.y + sway.y);
  const gap = Math.round(Math.sqrt(x * x + y * y));
  return { x, y, gap, points: ringPoints(gap) };
}
export interface ArcheryResult { arrows: ArrowResult[]; points: number; tens: number; /** Average gap in millimetres over all fifteen; an arrow not shot is a miss. */ average: number; complete: boolean; playedMs: number }
export function judgeArchery(inputs: readonly ArrowInput[], seed: number): ArcheryResult {
  const winds = archeryWinds(seed), arrows = inputs.map((input, index) => shootArrow(input, index, seed, winds));
  const gaps = arrows.reduce((sum, arrow) => sum + Math.min(ARCHERY.missMm, arrow.gap), 0) + (ARCHERY_TOTAL - arrows.length) * ARCHERY.missMm;
  return {
    arrows, points: arrows.reduce((sum, arrow) => sum + arrow.points, 0), tens: arrows.filter(arrow => arrow.points === 10).length,
    average: Math.round(gaps / ARCHERY_TOTAL), complete: inputs.length === ARCHERY_TOTAL,
    playedMs: inputs.reduce((sum, input) => sum + input.hold, 0) + inputs.length * ARCHERY.minGapMs,
  };
}
