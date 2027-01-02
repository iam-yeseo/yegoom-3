// 벼락퀴즈대회. The Worker, the screens and the local preview share the draw,
// the split and the wording. Texts follow the "벼락퀴즈대회" tab of the sheet.
import { QUIZ_RULES } from './balance';
import { rulesAt } from './live';

export const QUIZ_CATEGORIES = ['시사/사회', '경제/비즈니스', '문화/예술', '역사/지리', '과학/IT', '스포츠', '라이프스타일', '음식', '여행', '넌센스'] as const;
export const QUIZ_LEVELS = ['매우 쉬움', '쉬움', '보통', '어려움', '매우 어려움', '극악'] as const;
export type QuizCategory = typeof QUIZ_CATEGORIES[number];
export type QuizLevel = typeof QUIZ_LEVELS[number];

export interface QuizRound {
  id: string; opensAt: string; closesAt: string;
  prize: number; carry: number; total: number; score: number;
  category: QuizCategory; level: QuizLevel;
}
/** `new`: not opened yet. `solving`: my seconds are running.
 * `answered`: sealed until the round closes. `late`: they ran out. */
export type QuizMine = 'new' | 'solving' | 'answered' | 'late';
/** Neither the coming times nor how many rounds are left today: only what has
 * already happened. Who answered what stays hidden until the round closes. */
export interface QuizSummary {
  open: QuizRound | null; mine: QuizMine | null;
  /** When my seconds end, while they run. */
  solveUntil: string | null;
  /** How many have opened the question of the open round. */
  players: number;
  openedToday: number;
  /** What the next question inherits, while none is open. */
  carry: number;
  lastId: string | null;
}
/** The question itself, only for someone whose seconds have started. */
export interface QuizPaper { roundId: string; question: string; options: string[]; startedAt: string; until: string }
export interface QuizEntry {
  userId: string; displayName: string;
  /** The option chosen, 0–4; null when there was no answer in time. */
  answer: number | null;
  /** No answer because the round closed before this player's own time was up. */
  cut: boolean;
  seconds: number | null;
  gold: number; points: number;
}
export interface QuizResult extends QuizRound {
  question: string; options: string[]; answer: number; explanation: string;
  winners: number; entries: QuizEntry[];
}
export interface QuizResponse {
  summary: QuizSummary; paper: QuizPaper | null;
  /** Who has opened the open round's question, in order. Not what they chose. */
  tried: { userId: string; displayName: string }[];
  /** My sealed choice in the open round. */
  myAnswer: number | null;
  history: QuizResult[]; nextBefore: string | null;
  gold: number; viewerId: string; serverTime: string;
}

/** What a question pays and how long it can be solved: the rules of the moment it opened. */
export const quizRulesOf = (round: Pick<QuizRound, 'opensAt'>) => rulesAt(QUIZ_RULES, Date.parse(round.opensAt));
export const isQuizId = (id: string) => /^\d{4}-\d{2}-\d{2}:(?:[01]\d|2[0-3])[0-5]0$/.test(id);
/** When a round opened, read from its id. */
export const quizOpensAt = (id: string) => `${id.slice(0, 10)}T${id.slice(11, 13)}:${id.slice(13)}:00+09:00`;
/** Exclusive history cursor that puts the requested round first. */
export const quizCursor = (id: string) => `${id}~`;
export const isQuizCursor = (value: string) => isQuizId(value.replace(/~$/, ''));

const HOUR = 3_600_000;
const kst = (at: string) => new Date(Date.parse(at) + 9 * HOUR);
/** "14시 20분", "22시". */
export function quizTime(at: string): string {
  const local = kst(at), minutes = local.getUTCMinutes();
  return `${local.getUTCHours()}시${minutes ? ` ${minutes}분` : ''}`;
}
export const quizDate = (at: string): string => kst(at).toISOString().slice(0, 10);
/** Outside 09:00–22:00 KST no question can open. */
export function quizHours(now: number): 'before' | 'open' | 'after' {
  const hour = new Date(now + 9 * HOUR).getUTCHours();
  return hour < QUIZ_RULES.firstHour ? 'before' : hour < QUIZ_RULES.lastHour ? 'open' : 'after';
}
/** A question opens only on a ten-minute mark, so a waiting screen asks again then. */
export const nextQuizSlot = (now: number): number => (Math.floor(now / QUIZ_RULES.slotMs) + 1) * QUIZ_RULES.slotMs;

type RandomInt = (max: number) => number;
export interface QuizSlot { id: string; opensAt: string; closesAt: string; prize: number; score: number }
const between = (low: number, high: number, unit: number, randomInt: RandomInt) => low + unit * randomInt((high - low) / unit + 1);

/** One day's draw. Every set of slots with a gap between rounds is equally likely. */
export function quizSchedule(date: string, randomInt: RandomInt): QuizSlot[] {
  const midnight = Date.parse(`${date}T00:00:00+09:00`);
  const { firstHour, lastHour, slotMs, minRounds, maxRounds, unit, minPrize, maxPrize, minScore, maxScore } = rulesAt(QUIZ_RULES, midnight);
  const slots = (lastHour - firstHour) * HOUR / slotMs;
  const count = minRounds + randomInt(maxRounds - minRounds + 1);
  // Draw from a day shorter by the reserved gaps, then put one gap after each.
  const choices = Array.from({ length: slots - (count - 1) }, (_, i) => i);
  const picked = Array.from({ length: count }, () => choices.splice(randomInt(choices.length), 1)[0]!).sort((a, b) => a - b);
  const start = midnight + firstHour * HOUR;
  return picked.map((slot, i) => {
    const at = start + (slot + i) * slotMs, local = new Date(at + 9 * HOUR).toISOString();
    return { id: `${date}:${local.slice(11, 13)}${local.slice(14, 16)}`, opensAt: new Date(at).toISOString(), closesAt: new Date(at + slotMs).toISOString(),
      prize: between(minPrize, maxPrize, unit, randomInt), score: between(minScore, maxScore, unit, randomInt) };
  });
}
const COUNTS = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열'];
/** "두 명": people are counted in words. */
export const quizPeople = (count: number): string => `${COUNTS[count] || count} 명`;
/** Equal shares. With four or more winners what does not divide is dropped. */
export const quizShare = (amount: number, winners: number): number => winners ? Math.floor(amount / winners) : 0;
/** The gold of the `place`-th fastest winner (0 first). The Worker does the same arithmetic where it pays. */
export function quizPrize(total: number, winners: number, place: number, { split, shares }: Pick<typeof QUIZ_RULES, 'split' | 'shares'>): number {
  if (split === 'even') return quizShare(total, winners);
  const paid = shares.slice(0, winners).reduce((sum, share) => sum + share, 0);
  return paid ? Math.floor(total * (shares[place] ?? 0) / paid) : 0;
}
const solveMs = (closesAt: string) => rulesAt(QUIZ_RULES, Date.parse(closesAt) - QUIZ_RULES.slotMs).solveMs;
/** When this player's answer stops counting: their own time (`solveMs`), or the round's end. */
export const quizUntil = (startedAt: string, closesAt: string): string =>
  new Date(Math.min(Date.parse(startedAt) + solveMs(closesAt), Date.parse(closesAt))).toISOString();

/** The round closes before this player has had the whole time. */
export const quizCut = (startedAt: string, closesAt: string): boolean => Date.parse(startedAt) + solveMs(closesAt) > Date.parse(closesAt);
/** The summary as it stands at `now`, on the server's clock. A screen left open,
 * or an answer that is a while old, still says a question can be solved: once
 * my time or the round is over it no longer can. What the next question
 * inherits is known only when the server has settled the round. */
export function quizAt(summary: QuizSummary, now: number): QuizSummary {
  const { open, mine, solveUntil } = summary;
  if (!open) return summary;
  if (now >= Date.parse(open.closesAt)) return { ...summary, open: null, mine: null, solveUntil: null, players: 0 };
  return mine === 'solving' && solveUntil && now >= Date.parse(solveUntil) ? { ...summary, mine: 'late', solveUntil: null } : summary;
}

export interface QuizQuestion { category: QuizCategory; level: QuizLevel; question: string; options: string[]; answer: number; explanation: string }
/** Letters and digits only: "8분 20초" and "8분20초." are the same option. */
export const quizKey = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '') || text.trim();
const text = (value: unknown, min: number, max: number): string | null => {
  if (typeof value !== 'string') return null;
  const clean = value.replace(/\s+/g, ' ').trim();
  return clean.length >= min && clean.length <= max ? clean : null;
};
/** The rules a written question must meet before anyone checks whether it is
 * right: five different options, one of them the answer, and no option or
 * explanation that leans on the order, which is shuffled afterwards. */
export function usableQuestion(value: unknown): QuizQuestion | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  const question = text(raw.question, 8, 120), explanation = text(raw.explanation, 10, 240);
  const options = Array.isArray(raw.options) ? raw.options.map(option => text(option, 1, 40)) : [];
  const { answer, category, level } = raw;
  if (!question || !explanation || options.length !== QUIZ_RULES.options || options.some(option => option === null)) return null;
  if (new Set(options.map(option => quizKey(option!))).size !== options.length) return null;
  if (typeof answer !== 'number' || !Number.isInteger(answer) || answer < 0 || answer >= options.length) return null;
  if (!QUIZ_CATEGORIES.includes(category as QuizCategory) || !QUIZ_LEVELS.includes(level as QuizLevel)) return null;
  if (options.some(option => /모두 (?:정답|맞|옳|해당)|정답 ?없음|해당 ?없음|위의|보기 ?중/.test(option!))) return null;
  if (/(?:정답|보기|답)[은는이가]?\s*(?:[1-5]\s*번|[①-⑤])/.test(explanation)) return null;
  return { question, explanation, options: options as string[], answer, category: category as QuizCategory, level: level as QuizLevel };
}
export function shuffleOptions(item: QuizQuestion, randomInt: RandomInt): QuizQuestion {
  const order = item.options.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const other = randomInt(i + 1);
    [order[i], order[other]] = [order[other]!, order[i]!];
  }
  return { ...item, options: order.map(i => item.options[i]!), answer: order.indexOf(item.answer) };
}
