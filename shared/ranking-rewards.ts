/** Weekly and monthly ranking payouts, shared by the settlement job, the ranking
 * screen and the preview. A payout is the period's own score times the rank's
 * multiplier, never below that rank's floor, so a quiet week still pays
 * something. Ranks are competition ranks (1·1·3): joint firsts both take the
 * first multiplier and the next player takes third. Ranks past the table get `others`.
 * A period is paid by the rules at its own start (`rewardsOf`). */
import { live, rulesAt } from './live';

export type RewardPeriod = 'week' | 'month';

interface Reward {
  label: string; reason: string;
  multipliers: readonly number[]; minimums: readonly number[];
  /** Fifth place and below. */
  others: { multiplier: number; minimum: number };
  /** To be paid: days with a score in the period, points, and people who scored at all. 0 asks for nothing. */
  minDays: number; minScore: number; minPlayers: number;
  /** Joint places: everyone takes the reward of the place, or they share the places they cover. */
  tie: 'all' | 'split';
  /** The first period paid. */
  from: string;
}
const open = { others: { multiplier: 0, minimum: 0 }, minDays: 0, minScore: 0, minPlayers: 0, tie: 'all' as 'all' | 'split' };
export const RANKING_REWARDS = live('rank', {
  /** Weeks whose Monday is on or after `from`. */
  week: { label: '주간 랭킹 보상', reason: '주간 랭킹 보상', multipliers: [5, 4, 3, 2], minimums: [300, 200, 100, 50], from: '2026-11-02', ...open } as Reward,
  /** Months (`YYYY-MM`), settled on the first of the next month. */
  month: { label: '월간 랭킹 보상', reason: '월간 랭킹 보상', multipliers: [2, 1.5, 1, 0.5], minimums: [600, 400, 200, 100], from: '2026-11', ...open } as Reward,
});
/** The rewards of the period that starts on `start` (a KST date). */
export const rewardsOf = (period: RewardPeriod, start: string): Reward => rulesAt(RANKING_REWARDS, Date.parse(`${start}T00:00:00+09:00`))[period];

/** How many finished periods a late settlement may still pay. */
export const RANKING_SETTLEMENT_CATCHUP = { week: 8, month: 3 } as const;

const placed = (rules: Reward, rank: number, score: number) =>
  Math.max(Math.round(score * (rules.multipliers[rank - 1] ?? rules.others.multiplier)), rules.minimums[rank - 1] ?? rules.others.minimum, 0);
/** `tied` people share the rank. */
export function rankingReward(period: RewardPeriod, rank: number, score: number, rules: Reward = RANKING_REWARDS[period], tied = 1): number {
  if (rules.tie === 'all' || tied < 2) return placed(rules, rank, score);
  let sum = 0;
  for (let place = rank; place < rank + tied; place++) sum += placed(rules, place, score);
  return Math.floor(sum / tied);
}

/** `×5`, `×1.5` — the multiplier as the screens print it. */
export function multiplierLabel(period: RewardPeriod, rank: number): string {
  return `×${RANKING_REWARDS[period].multipliers[rank - 1] ?? 0}`;
}

export interface RankedScore { userId: string; score: number; rank: number }

/** Competition ranks over totals sorted highest first; equal totals share a
 * rank and skip the places they occupy. The caller decides the tie order. */
export function rankScores(totals: readonly { userId: string; score: number }[]): RankedScore[] {
  let rank = 0;
  let previous: number | undefined;
  return totals.map((entry, index) => {
    if (index === 0 || entry.score !== previous) rank = index + 1;
    previous = entry.score;
    return { ...entry, rank };
  });
}

export interface RankResultKey { period: RewardPeriod; key: string }
/** One player's settled place in a finished period (the result dialog). */
export interface RankResult extends RankResultKey {
  /** Inclusive KST dates of the period. */
  start: string; end: string;
  place: number; score: number; gold: number; players: number;
}
