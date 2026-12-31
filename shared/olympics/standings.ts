import type { OlympicDetail } from './judge';
import {
  OLYMPIC_SPORTS, OLYMPIC_TAGS, compareRecords, compareTallies, finalGold, medalGold, medalPoints, placesOf,
  type MedalTally, type OlympicHalf, type OlympicSport, type RankedRecord,
} from './rules';
import type { OlympicFinal, OlympicStanding } from './types';

/** A finished game that has a record. */
export interface RankableAttempt extends RankedRecord { userId: string; sport: OlympicSport; half: OlympicHalf; detail: OlympicDetail }
export interface Medal { sport: OlympicSport; userId: string; place: number; points: number; gold: number; half: OlympicHalf; detail: OlympicDetail }

/** One day's places in every sport: each player's better game, the morning one when both are equal. */
export function dayMedals(attempts: readonly RankableAttempt[]): Medal[] {
  return OLYMPIC_SPORTS.flatMap(sport => {
    const best = new Map<string, RankableAttempt>();
    for (const attempt of attempts.filter(entry => entry.sport === sport).sort((a, b) => (a.half === b.half ? 0 : a.half === 'am' ? -1 : 1))) {
      const held = best.get(attempt.userId);
      if (!held || compareRecords(held, attempt) > 0) best.set(attempt.userId, attempt);
    }
    return placesOf([...best.values()], compareRecords)
      .map(({ userId, place, half, detail }) => ({ sport, userId, place, points: medalPoints(place), gold: medalGold(place), half, detail }));
  });
}
export interface PlacedMedal { userId: string; place: number; points: number }
/** The medal table of these players; one with no medal row stands at zero. */
export function standingsOf(userIds: readonly string[], medals: readonly PlacedMedal[]): OlympicStanding[] {
  const tallies = new Map<string, MedalTally>(userIds.map(id => [id, { points: 0, gold: 0, silver: 0, bronze: 0 }]));
  for (const medal of medals) {
    const tally = tallies.get(medal.userId);
    if (!tally) continue;
    tally.points += medal.points;
    if (medal.place === 1) tally.gold++; else if (medal.place === 2) tally.silver++; else if (medal.place === 3) tally.bronze++;
  }
  return placesOf([...tallies].map(([userId, tally]) => ({ userId, ...tally })), compareTallies);
}
/** The final places: only those who took part, everyone on a shared place with its whole reward. */
export function finalsOf(userIds: readonly string[], medals: readonly PlacedMedal[]): OlympicFinal[] {
  const played = new Set(medals.map(medal => medal.userId));
  return standingsOf(userIds.filter(id => played.has(id)), medals)
    .map(standing => ({ ...standing, reward: finalGold(standing.place), tag: OLYMPIC_TAGS[standing.place - 1]?.text ?? null }));
}
