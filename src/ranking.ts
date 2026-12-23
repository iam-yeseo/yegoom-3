export interface RankingPlayer {
  id?: string;
  username: string;
  displayName: string;
  weeklyScore: number;
}
export type RankedPlayer<T extends RankingPlayer = RankingPlayer> = T & { rank: number };

/** Competition ranking: equal scores share a rank and skip the occupied places.
 * Stable sorting preserves the incoming order within a tie. */
export function standings<T extends RankingPlayer>(players: readonly T[]): RankedPlayer<T>[] {
  const sorted = [...players].sort((left, right) => right.weeklyScore - left.weeklyScore);
  let rank = 0;
  let previousScore: number | undefined;
  return sorted.map((player, index) => {
    if (index === 0 || player.weeklyScore !== previousScore) rank = index + 1;
    previousScore = player.weeklyScore;
    return { ...player, rank };
  });
}

/** Where the viewer stands this week, short enough for one line beside the
 * character. Uses the already-ranked table; it never sorts or recalculates. */
export function rankSummary(table: readonly RankedPlayer[], me: string): string | null {
  const viewer = table.find(player => player.username === me);
  if (!viewer) return null;
  if (table.every(player => player.weeklyScore === 0)) return '아직 이번 주 점수가 없어요';
  const shared = table.some(player => player.rank === viewer.rank && player.username !== me);
  const place = `주간 ${shared ? '공동 ' : ''}${viewer.rank}위`;
  if (viewer.rank > 1) return `${place} · 1위까지 ${table[0]!.weeklyScore - viewer.weeklyScore}점`;
  const next = shared ? undefined : table.find(player => player.rank > 1);
  return next ? `${place} · ${next.rank}위와 ${viewer.weeklyScore - next.weeklyScore}점 차` : place;
}
