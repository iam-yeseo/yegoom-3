import { BINGO_RULES } from './balance';

// Bingo rules shared by the Worker and the preview (docs/plan-bingo.md). Words
// are plain text; everything here is pure, so the same board and the same
// calls always give the same lines, places and next turn.

/** What words are compared by: spaces removed and case folded, so "아이스 크림"
 * and "아이스크림" are one word. NFC keeps composed and decomposed Hangul equal. */
export const bingoKey = (value: string) => value.normalize('NFC').replace(/\s/gu, '').toLowerCase();
/** A word as stored and shown: trimmed, runs of spaces collapsed. */
export const cleanBingoWord = (value: string) => value.normalize('NFC').trim().replace(/\s+/gu, ' ');
export const cleanBingoTopic = cleanBingoWord;
export const CELLS = BINGO_RULES.size * BINGO_RULES.size;

/** Why this topic cannot start a game, or null when it can. */
export function bingoTopicProblem(value: unknown): string | null {
  if (typeof value !== 'string' || !bingoKey(value)) return '빙고 주제를 적어 주세요.';
  if (Array.from(cleanBingoTopic(value)).length > BINGO_RULES.maxTopicLength) return `주제는 ${BINGO_RULES.maxTopicLength}글자까지 적을 수 있어요.`;
  return null;
}
/** Words fit for a board: cleaned, not empty, short enough, no repeats. */
export function usableBingoWords(values: readonly unknown[]): string[] {
  const seen = new Set<string>(), words: string[] = [];
  for (const value of values) {
    if (typeof value !== 'string') continue;
    const word = cleanBingoWord(value), key = bingoKey(word);
    if (!key || Array.from(word).length > BINGO_RULES.maxWordLength || seen.has(key)) continue;
    seen.add(key); words.push(word);
  }
  return words;
}
/** Why this list cannot be a game's word pool of `count` words, or null when it can. */
export function bingoWordsProblem(values: unknown, count: number = BINGO_RULES.words): string | null {
  if (!Array.isArray(values)) return `단어 ${count}개가 필요해요.`;
  if (values.some(value => typeof value !== 'string' || Array.from(cleanBingoWord(value)).length > BINGO_RULES.maxWordLength)) return `단어는 ${BINGO_RULES.maxWordLength}글자까지 적을 수 있어요.`;
  const usable = usableBingoWords(values);
  if (usable.length !== values.length) return '빈 칸이나 겹치는 단어가 있어요.';
  if (usable.length !== count) return `단어가 정확히 ${count}개여야 해요. 지금은 ${usable.length}개예요.`;
  return null;
}
/** Why these 25 cells cannot be a board for this pool, or null when they can. */
export function bingoBoardProblem(cells: unknown, words: readonly string[]): string | null {
  if (!Array.isArray(cells) || cells.length !== CELLS || cells.some(cell => typeof cell !== 'string')) return `${CELLS}칸을 모두 채워 주세요.`;
  const pool = new Set(words);
  if ((cells as string[]).some(cell => !pool.has(cell))) return '단어 목록에 없는 단어가 있어요.';
  if (new Set(cells as string[]).size !== CELLS) return '같은 단어를 두 번 넣을 수 없어요.';
  return null;
}

/** The lowercase UUID v4 format produced by crypto.randomUUID(). */
export function validBingoShuffleId(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);
}

/** Reproduce the same draw on the device and in the Worker using only a
 * shuffle ID, the game's word pool and the identity of the seated player. */
export async function randomBingoBoard(words: readonly string[], gameId: string, userId: string, shuffleId: string): Promise<string[]> {
  if (!validBingoShuffleId(shuffleId)) throw new Error('빙고판을 다시 섞어 주세요.');
  const [min, max] = BINGO_RULES.wordLimits;
  if (words.length < min || words.length > max) throw new Error(`빙고 단어 수는 ${min}개부터 ${max}개까지 고를 수 있어요.`);
  const problem = bingoWordsProblem(words, words.length);
  if (problem) throw new Error(problem);
  const pool = [...words], encoder = new TextEncoder();
  let drawn = 0;
  for (let counter = 0; drawn < CELLS; counter++) {
    const seed = encoder.encode(JSON.stringify([gameId, userId, shuffleId, counter]));
    const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', seed));
    for (const byte of bytes) {
      const remaining = pool.length - drawn;
      // Partial Fisher–Yates. Reject the uneven tail before taking the remainder.
      if (byte >= 256 - (256 % remaining)) continue;
      const pick = drawn + byte % remaining;
      [pool[drawn], pool[pick]] = [pool[pick]!, pool[drawn]!];
      if (++drawn === CELLS) break;
    }
  }
  return pool.slice(0, CELLS);
}

/** The twelve lines of a board as cell indexes: five rows, five columns, two diagonals. */
export const BINGO_LINES: readonly (readonly number[])[] = (() => {
  const n = BINGO_RULES.size, range = Array.from({ length: n }, (_, i) => i);
  return [
    ...range.map(row => range.map(column => row * n + column)),
    ...range.map(column => range.map(row => row * n + column)),
    range.map(i => i * n + i), range.map(i => i * n + (n - 1 - i)),
  ];
})();
/** The lines of a board that are fully called. */
export function completedLines(cells: readonly string[], called: ReadonlySet<string>): number[] {
  return BINGO_LINES.flatMap((line, index) => (line.every(cell => called.has(cells[cell]!)) ? [index] : []));
}
export const bingoLines = (cells: readonly string[], called: ReadonlySet<string>): number => completedLines(cells, called).length;

/** A stamp belongs only to its board, even when another player later calls that word. */
export const bingoMarks = (called: ReadonlySet<string>, stamped?: readonly string[]): ReadonlySet<string> =>
  stamped?.length ? new Set([...called, ...stamped]) : called;

export interface BingoSeat { userId: string; username: string; cells: readonly string[]; stamped?: readonly string[]; rank: number | null; active: boolean }
/** Turns go round in username order, like Catchmind's drawers. */
const inOrder = (seats: readonly BingoSeat[]) => [...seats].sort((a, b) => (a.username < b.username ? -1 : a.username > b.username ? 1 : 0));
/** The next seat still playing after `username` (which need not be seated), going round once. */
export function nextBingoTurn(seats: readonly BingoSeat[], username: string, includeSelf = false): BingoSeat | null {
  const order = inOrder(seats);
  const from = order.findIndex(seat => (includeSelf ? seat.username >= username : seat.username > username));
  const start = from < 0 ? 0 : from;
  for (let step = 0; step < order.length; step++) {
    const seat = order[(start + step) % order.length]!;
    if (seat.rank === null && seat.active && (includeSelf || seat.username !== username)) return seat;
  }
  return null;
}
/** What a game pays: the rules at the moment it was made. */
export type BingoPay = Pick<typeof BINGO_RULES, 'rankScores' | 'rankGold' | 'paidPlayers'>;
export interface BingoSettlement {
  /** Places decided by this call, in the order they were given. */
  ranked: { userId: string; rank: number; points: number; gold: number }[];
  ended: boolean;
  /** Who calls next; null when the game is over. */
  next: BingoSeat | null;
}
/** What a call changes. `called` already holds the new word. Everyone who
 * reaches the winning line count at once is placed caller first, then in turn
 * order. When a single player is left without a place they take the next one,
 * and the game ends there, or as soon as the scoring places are all taken. */
export function settleBingoCall(seats: readonly BingoSeat[], lines: number, called: ReadonlySet<string>, caller: string, rules: BingoPay = BINGO_RULES): BingoSettlement {
  const callerSeat = seats.find(seat => seat.userId === caller);
  const order = inOrder(seats), pivot = callerSeat ? order.findIndex(seat => seat.userId === caller) : 0;
  const fromCaller = [...order.slice(pivot), ...order.slice(0, pivot)];
  let place = seats.filter(seat => seat.rank !== null).length;
  const ranked: BingoSettlement['ranked'] = [], paid = seats.length >= rules.paidPlayers;
  const give = (seat: BingoSeat) => { place++; ranked.push({ userId: seat.userId, rank: place, points: paid ? rules.rankScores[place - 1] ?? 0 : 0, gold: paid ? rules.rankGold[place - 1] ?? 0 : 0 }); };
  // Earlier places survive deactivation. Only active boards can earn a new
  // place, keep the round open or take another turn.
  for (const seat of fromCaller) if (seat.active && seat.rank === null && bingoLines(seat.cells, bingoMarks(called, seat.stamped)) >= lines) give(seat);
  const decided = new Set(ranked.map(entry => entry.userId));
  const left = seats.filter(seat => seat.active && seat.rank === null && !decided.has(seat.userId));
  if (left.length === 1 && place >= 1) { give(left[0]!); left.length = 0; }
  const ended = left.length === 0 || place >= rules.rankScores.length;
  // Until a first place has been earned, the last active caller can keep playing.
  return { ranked, ended, next: ended ? null : nextBingoTurn(left, callerSeat?.username ?? '') ?? left[0]! };
}
/** Who calls first: the leader if seated, else whoever follows them. */
export const firstBingoTurn = (seats: readonly BingoSeat[], leaderUsername: string): BingoSeat | null => nextBingoTurn(seats, leaderUsername, true);
