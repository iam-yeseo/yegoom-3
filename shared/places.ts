/** What a place pays when `tied` players stand on it: everyone the place's own reward, or an equal
 * share of the rewards of all the places they cover, rounded down to `step`. */
export function placeReward(rewards: readonly number[], place: number, tied: number, tie: 'all' | 'split', step: number): number {
  if (tie === 'all' || tied < 2) return rewards[place - 1] ?? 0;
  const sum = rewards.slice(place - 1, place - 1 + tied).reduce((total, value) => total + value, 0);
  return Math.floor(sum / tied / step) * step;
}
