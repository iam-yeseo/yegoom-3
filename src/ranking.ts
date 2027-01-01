export interface RankingPlayer {
  id?: string;
  username: string;
  displayName: string;
  weeklyScore: number;
  /** The operator keeps this person out of the standings. */
  rankHidden?: boolean;
}
export type RankedPlayer<T extends RankingPlayer = RankingPlayer> = T & { rank: number };

/** Block, text and bar colours of 1st to 4th place, on home and the ranking screen. */
const places = [
  { tone: "yellow", block: "#FFF4CC", ink: "#7A5A00", bar: "#FFD866" },
  { tone: "lavender", block: "#EEE8FC", ink: "#7556C4", bar: "#B9A3F0" },
  { tone: "mint", block: "#E3F6EE", ink: "#256F55", bar: "#8FD9C0" },
  { tone: "sky", block: "#E3F1FC", ink: "#2F6A99", bar: "#8CC8F2" },
] as const;
export const placeOf = (rank: number) => places[Math.min(rank, places.length) - 1]!;

/** Competition ranking: equal scores share a rank and skip the occupied places.
 * Stable sorting preserves the incoming order within a tie. */
export function standings<T extends RankingPlayer>(players: readonly T[]): RankedPlayer<T>[] {
  const sorted = players.filter(player => !player.rankHidden).sort((left, right) => right.weeklyScore - left.weeklyScore);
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

/** The card under the podium: how far first place is, or how safe it is. */
export function standingLine(table: readonly RankedPlayer[], userId: string, period: { place: string; now: string }): { text: string; place: string | null; rank: number; share: number } | null {
  const viewer = table.find(player => player.id === userId);
  if (!viewer) return null;
  const top = table[0]!.weeklyScore;
  if (!top) return { text: `아직 ${period.now} 점수가 없어요`, place: null, rank: viewer.rank, share: 0 };
  const shared = table.some(player => player.rank === viewer.rank && player !== viewer);
  const place = `${period.place} ${shared ? '공동 ' : ''}${viewer.rank}위`;
  if (viewer.rank > 1) return { text: `1위까지 ${(top - viewer.weeklyScore).toLocaleString('ko-KR')}점 남았어요`, place, rank: viewer.rank, share: Math.max(0, viewer.weeklyScore) / top };
  const next = table.find(player => player.rank > 1);
  return { text: shared ? '공동 1위예요. 한 점이면 갈려요' : next ? `2위보다 ${(top - next.weeklyScore).toLocaleString('ko-KR')}점 앞서 있어요` : '지금 1위예요', place, rank: 1, share: 1 };
}
