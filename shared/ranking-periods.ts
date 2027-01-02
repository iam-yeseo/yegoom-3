import { GAME_RULES, PREDICTION_IDS } from './balance';
import type { GameId } from './types';

/** Ranking periods and score attribution shared by the Worker, screens and previews.
 * Every date is a KST calendar date (YYYY-MM-DD). */
export type RankingPeriod = 'day' | 'week' | 'month';
export const RANKING_PERIODS: readonly RankingPeriod[] = ['day', 'week', 'month'];
export const RANKING_RULES = { historyPageSize: 20, clientCacheMs: 30_000 } as const;
export const isRankingPeriod = (value: unknown): value is RankingPeriod =>
  typeof value === 'string' && (RANKING_PERIODS as readonly string[]).includes(value);

export const ROUND_SCORE_PREFIXES = [...PREDICTION_IDS.map(game => `score:${game}:`), 'snack:'];
export type ScoreGame = GameId | 'catchmind' | 'kuji' | 'claw' | 'freethrow' | 'curling' | 'penalty' | 'bingo' | 'toilet' | 'yacht' | 'quiz' | 'snack' | 'santa' | 'other';
export const SCORE_GAME_ORDER: readonly ScoreGame[] = [...PREDICTION_IDS, 'catchmind', 'kuji', 'claw', 'freethrow', 'curling', 'penalty', 'bingo', 'toilet', 'yacht', 'quiz', 'snack', 'santa', 'other'];
export const SCORE_GAME_LABELS: Record<ScoreGame, string> = {
  wake: GAME_RULES.wake.title, commute: GAME_RULES.commute.title, offwork: GAME_RULES.offwork.title, luck: GAME_RULES.luck.title,
  catchmind: '캐치마인드', kuji: '예굼쿠지', claw: '캐릭터 뽑기', freethrow: '자유투 익스트림', curling: '컬링', penalty: '승부차기', bingo: '빙고 플러스', toilet: '변기 폭파', yacht: '야추다이스', quiz: '벼락퀴즈대회', snack: '예기요', santa: '산타 선물 배달', other: '기타',
};
/** Short bar labels for the daily per-game chart. */
export const SCORE_GAME_SHORT: Record<ScoreGame, string> = {
  wake: '기상', commute: '출근', offwork: '퇴근', luck: '행운', catchmind: '캐치', kuji: '쿠지', claw: '뽑기', freethrow: '자유투', curling: '컬링', penalty: '승부', bingo: '빙고', toilet: '변기', yacht: '야추', quiz: '퀴즈', snack: '예기요', santa: '산타', other: '기타',
};

/** An event's bonus ('bonus:<event>:<reference>') belongs to the reward it came with. */
const rewardOf = (reference: string) => reference.replace(/^bonus:[^:]*:/, '');
/** The game is read from the ledger reference prefix, never from reason text.
 * An unknown prefix keeps its stored reason as the label. */
export function scoreSource(reference: string, reason: string): { game: ScoreGame; label: string } {
  const paidFor = rewardOf(reference);
  if (paidFor !== reference) { const { game, label } = scoreSource(paidFor, reason); return { game, label: game === 'other' ? reason : `${label} · 이벤트 보너스` }; }
  const prediction = PREDICTION_IDS.find(game => reference.startsWith(`score:${game}:`));
  if (prediction) return { game: prediction, label: SCORE_GAME_LABELS[prediction] };
  if (reference.startsWith('catchmind:score:')) return { game: 'catchmind', label: SCORE_GAME_LABELS.catchmind };
  if (reference.startsWith('kuji:')) return { game: 'kuji', label: SCORE_GAME_LABELS.kuji };
  if (reference.startsWith('claw:clear:')) return { game: 'claw', label: `${SCORE_GAME_LABELS.claw} · 클리어 보너스` };
  if (reference.startsWith('claw:')) return { game: 'claw', label: SCORE_GAME_LABELS.claw };
  const best = /^(freethrow|curling|penalty|subway):best:/.exec(reference)?.[1];
  if (best && best !== 'subway') return { game: best as ScoreGame, label: `${SCORE_GAME_LABELS[best as ScoreGame]} · 오늘의 1등` };
  if (reference.startsWith('freethrow:')) return { game: 'freethrow', label: SCORE_GAME_LABELS.freethrow };
  if (reference.startsWith('curling:')) return { game: 'curling', label: SCORE_GAME_LABELS.curling };
  if (reference.startsWith('penalty:')) return { game: 'penalty', label: SCORE_GAME_LABELS.penalty };
  if (reference.startsWith('bingo:')) return { game: 'bingo', label: SCORE_GAME_LABELS.bingo };
  if (reference.startsWith('toilet:')) return { game: 'toilet', label: SCORE_GAME_LABELS.toilet };
  if (reference.startsWith('yacht:')) return { game: 'yacht', label: SCORE_GAME_LABELS.yacht };
  if (reference.startsWith('quiz:')) return { game: 'quiz', label: SCORE_GAME_LABELS.quiz };
  if (reference.startsWith('snack:')) return { game: 'snack', label: SCORE_GAME_LABELS.snack };
  if (reference.startsWith('santa:perfect:')) return { game: 'santa', label: `${SCORE_GAME_LABELS.santa} · 10곳 모두 성공` };
  if (reference.startsWith('santa:')) return { game: 'santa', label: SCORE_GAME_LABELS.santa };
  return { game: 'other', label: reason };
}

export function kstDateOf(iso: string): string {
  return new Date(Date.parse(iso) + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
export function addDays(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}
/** Monday of the KST week containing the date. */
export function mondayOf(date: string): string {
  const value = new Date(`${date}T00:00:00Z`);
  return addDays(date, -((value.getUTCDay() + 6) % 7));
}
function lastDayOfMonth(date: string): string {
  const value = new Date(`${date.slice(0, 7)}-01T00:00:00Z`);
  value.setUTCMonth(value.getUTCMonth() + 1, 0);
  return value.toISOString().slice(0, 10);
}

/** Inclusive KST date range of the period that contains `today`. */
export function rankingRange(period: RankingPeriod, today: string): { start: string; end: string } {
  if (period === 'day') return { start: today, end: today };
  if (period === 'week') { const start = mondayOf(today); return { start, end: addDays(start, 6) }; }
  return { start: `${today.slice(0, 7)}-01`, end: lastDayOfMonth(today) };
}
/** Week keys (`ledger.week_start`) that can hold a game date in the range. */
export function weeksOverlapping(range: { start: string; end: string }): string[] {
  const weeks: string[] = [];
  for (let monday = mondayOf(range.start); monday <= range.end; monday = addDays(monday, 7)) weeks.push(monday);
  return weeks;
}
const roundDatePattern = new RegExp(`^(?:${ROUND_SCORE_PREFIXES.join('|')})(\\d{4}-\\d{2}-\\d{2}):`);
/** The calendar date a score belongs to: a prediction or snack round's date, a Catchmind
 * round's publication date, otherwise the KST date it was earned. Matches the
 * week key every score row is written with. */
export function scoreGameDate(reference: string, createdAt: string, catchmindRoundDate: string | null): string {
  return catchmindRoundDate
    ?? roundDatePattern.exec(rewardOf(reference))?.[1]
    ?? kstDateOf(createdAt);
}
/** 1-based week of the month used by the monthly chart (days 1–7 are week 1). */
export const monthWeek = (date: string) => Math.ceil(Number(date.slice(8, 10)) / 7);
