import { PREDICTION_RULES } from './balance';
import { rulesAt } from './live';
import { placeReward } from './places';
import type { GameId, PredictionRules } from './types';

/** The rules in force at a moment (a round's own 0시). */
export const predictionRulesAt = (id: GameId, at = Date.now()): PredictionRules => ({ enabled: true, ...rulesAt(PREDICTION_RULES[id], at) });
/** The rules written into a round. Those from before 2027 had one amount for first place only. */
export function storedPredictionRules(id: GameId, json: string): PredictionRules {
  const { firstGold, ...rules } = JSON.parse(json) as PredictionRules & { firstGold?: number };
  return { ...predictionRulesAt(id, 0), ...rules, ...(firstGold !== undefined && { placeGold: [firstGold, 0, 0, 0] }) };
}
export function predictionPointsForRules(rules: PredictionRules, difference: number): number {
  return rules.scoreTable.find(row => difference <= row.maxDifference)?.points ?? 0;
}
/** Places by distance from the answer: 1·1·3 for a joint first. Null without a place. */
export function predictionPlaces(rules: PredictionRules, differences: readonly number[]): { place: number | null; score: number; gold: number }[] {
  return differences.map(difference => {
    const place = 1 + differences.filter(other => other < difference).length;
    if (differences.length < rules.minPlayers || (rules.placeWithin && difference > rules.placeWithin)) return { place: null, score: 0, gold: 0 };
    const tied = differences.filter(other => other === difference).length;
    return { place, score: placeReward(rules.placeScore, place, tied, rules.tie, .5), gold: placeReward(rules.placeGold, place, tied, rules.tie, 1) };
  });
}
export function scoreThresholdLabel(id: GameId, difference: number): string {
  if (difference === 0) return '정확히 일치';
  if (id === 'luck') return `${difference}점 차이 이내`;
  return `${durationLabel(difference)} 이내`;
}
/** 4727 -> "1시간 18분 47초" */
export function durationLabel(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor(totalSeconds % 3600 / 60);
  const seconds = totalSeconds % 60;
  return [hours ? `${hours}시간` : '', minutes ? `${minutes}분` : '', seconds ? `${seconds}초` : ''].filter(Boolean).join(' ') || '0초';
}
