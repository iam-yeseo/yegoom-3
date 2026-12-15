import { SANTA_RULES, santaHalf } from './balance';
import type { SantaRecap } from './types';

/** Recorded houses in slot and house order, including the original per-house runs.
 * Misses break a streak. Crossing a slot or midnight does not. */
export function summarizeSanta(
  drops: readonly { slot: number; date: string; hit: number; kind: string }[],
  totals: Pick<SantaRecap, 'points' | 'gold' | 'totalHits'>,
): SantaRecap {
  const result: SantaRecap = {
    ...totals, completedRuns: 0, visits: drops.length, hits: 0, perfectRuns: 0, longestStreak: 0,
    morning: { visits: 0, hits: 0 }, afternoon: { visits: 0, hits: 0 },
    misses: { early: 0, late: 0, rim: 0, pass: 0 }, bestDay: null,
  };
  let slot = -1, visits = 0, hits = 0, streak = 0, date = '', dayHits = 0;
  for (const drop of drops) {
    if (slot !== drop.slot) { slot = drop.slot; visits = hits = 0; }
    if (date !== drop.date) { date = drop.date; dayHits = 0; }
    const half = santaHalf(slot) === '오전' ? result.morning : result.afternoon;
    half.visits++;
    if (drop.hit) {
      half.hits++; result.hits++; hits++; dayHits++; streak++;
      result.longestStreak = Math.max(result.longestStreak, streak);
      if (!result.bestDay || dayHits > result.bestDay.hits) result.bestDay = { date, hits: dayHits };
    } else {
      streak = 0;
      if (drop.kind === 'rim-early' || drop.kind === 'rim-late') result.misses.rim++;
      else if (drop.kind === 'early' || drop.kind === 'late' || drop.kind === 'pass') result.misses[drop.kind]++;
    }
    if (++visits === SANTA_RULES.houses) {
      result.completedRuns++;
      if (hits === visits) result.perfectRuns++;
    }
  }
  return result;
}
