import { judgeKick, validKick, type Keeper, type KickInput, type KickResult } from '../penalty-engine';
import { randomOf } from './math';

// 올림픽 승부차기: the penalty shoot-out's own ball and dive (shared/penalty-engine.ts)
// with twenty kicks, no time limit, and a keeper who is quick from the first one.
export const SHOOTOUT = {
  kicks: 20,
  /** There is no limit; this only bounds what a record may say. */
  windowMs: 24 * 60 * 60_000,
  /** The least a kick takes on screen besides the time to the kick. */
  kickMs: 1_000,
} as const;
/** The keepers of a session. Every one of them steps faster and reaches wider
 * than the last keeper of the ordinary game. */
export function shootoutKeepers(seed: number, count: number = SHOOTOUT.kicks): Keeper[] {
  const random = randomOf(seed);
  return Array.from({ length: count }, () => {
    const period = 0.86 + random() * 0.26;
    return {
      amplitude: 1.15 + random() * 0.3, period, phase: random(),
      wobble: 0.3 + random() * 0.08, wobblePeriod: period * (0.37 + random() * 0.1), wobblePhase: random(),
      reach: 1.24 + random() * 0.07,
    };
  });
}
export function cleanShootout(value: unknown): KickInput[] | string {
  if (!Array.isArray(value) || value.length > SHOOTOUT.kicks || !value.every(kick => validKick(kick, SHOOTOUT.windowMs) && kick.t >= 0)) return '승부차기 기록이 올바르지 않아요.';
  return (value as KickInput[]).map(({ power, aim, t }) => ({ power, aim, t }));
}
export interface ShootoutOutcome { kicks: KickResult[]; goals: number; complete: boolean; /** Hundredths of a second from the whistles to the kicks, all added up. */ cs: number; playedMs: number }
export function judgeOlympicShootout(inputs: readonly KickInput[], seed: number): ShootoutOutcome {
  const keepers = shootoutKeepers(seed), kicks = inputs.map((input, index) => judgeKick(keepers[index]!, input, SHOOTOUT.windowMs));
  const waited = inputs.reduce((sum, input) => sum + input.t, 0);
  return { kicks, goals: kicks.filter(kick => kick.made).length, complete: inputs.length === SHOOTOUT.kicks, cs: Math.round(waited / 10), playedMs: waited + inputs.length * SHOOTOUT.kickMs };
}
