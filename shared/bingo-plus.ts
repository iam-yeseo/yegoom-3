import { BINGO_LINES, CELLS, bingoLines, bingoMarks as withStamps, completedLines, settleBingoCall, type BingoPay, type BingoSeat, type BingoSettlement } from './bingo';
import { BINGO_RULES } from './balance';
import type { BingoInventory, BingoItem, BingoItemEvent, BingoPlusView } from './types';

export const BINGO_ITEMS: Record<BingoItem, { name: string; description: string }> = {
  swap: { name: '자리 바꾸기', description: '완성한 줄을 빼고 내 판에서 두 칸의 위치를 바꿔요.' },
  stamp: { name: '행운의 도장', description: '내 판에서만 한 칸 더 지워요. 얼어 있는 칸은 고를 수 없어요.' },
  peek: { name: '엿보기', description: '이번 차례 동안 상대의 가로 한 줄을 나만 봐요. 방어막은 그대로예요.' },
  box: { name: '깜짝 상자', description: '상자를 다른 아이템 하나로 바꿔요. 다음 차례부터 쓸 수 있어요.' },
  freeze: { name: '얼음 땡', description: '상대가 다음 차례에 한 칸을 고르지 못해요. 다른 사람이 부르면 지워져요.' },
  shuffle: { name: '뒤죽박죽', description: '완성한 줄을 빼고 상대 판에서 두 칸의 위치를 섞어요.' },
  lock: { name: '저격', description: '상대가 다음 차례에 아이템을 쓰지 못해요. 단어는 부를 수 있어요.' },
  shield: { name: '방어막', description: '들고 있으면 공격을 한 번 자동으로 막아 줘요.' },
};
export const BINGO_CHOICES = Object.keys(BINGO_ITEMS) as BingoItem[];
export const DEFAULT_BINGO_ITEM_COUNT = 2;
/** Keep room for line rewards as before, and always fit the starting hand. */
export const bingoHandLimit = (count = DEFAULT_BINGO_ITEM_COUNT) => count === 0 ? 0 : Math.max(3, count);
const isItem = (item: unknown): item is BingoItem => BINGO_CHOICES.includes(item as BingoItem);
export const validBingoItems = (value: unknown, count = DEFAULT_BINGO_ITEM_COUNT): value is BingoItem[] =>
  Array.isArray(value) && value.length === count && new Set(value).size === count && value.every(isItem);

/** Stored with the game. Plus games opened before the setting have no
 * itemCount and keep their two starters. Never expose the full player map. */
export interface BingoPlus { itemCount?: number; players: Record<string, BingoInventory>; events: BingoItemEvent[] }
export const newBingoPlus = (itemCount = DEFAULT_BINGO_ITEM_COUNT): BingoPlus => ({ itemCount, players: {}, events: [] });
export const bingoPlusView = (plus: BingoPlus, viewerId: string): BingoPlusView =>
  ({ mine: plus.players[viewerId] ?? null, events: plus.events });
export const bingoMarks = (called: ReadonlySet<string>, player?: BingoInventory) => withStamps(called, player?.stamped);

export function endBingoTurn(plus: BingoPlus, userId: string) {
  const player = plus.players[userId];
  if (!player) return;
  delete player.used;
  delete player.protected;
  delete player.locked;
  delete player.frozen;
  delete player.peek;
}

export type BingoMove = { word: string } | { item: unknown; targetId?: unknown; cells?: unknown; row?: unknown };
type Change = { userId: string; cells: string[] };
type Result = { problem: string } | { plus: BingoPlus; changedBoard?: Change; settlement: BingoSettlement | null };
type Random = () => number;
const pick = <T,>(options: readonly T[], random: Random) => options[Math.floor(random() * options.length)]!;
const cellIndex = (i: unknown): i is number => typeof i === 'number' && Number.isInteger(i) && i >= 0 && i < CELLS;
const protectedCells = (cells: readonly string[], marks: ReadonlySet<string>) =>
  new Set(completedLines(cells, marks).flatMap(index => BINGO_LINES[index]!));
function swap(cells: readonly string[], a: number, b: number) {
  const copy = [...cells];
  [copy[a], copy[b]] = [cells[b]!, cells[a]!];
  return copy;
}

/** Prefer moving a mark. Never break a completed line or finish a new one for
 * the target. With no movable marks, still mix up two uncalled words. */
function shuffle(cells: readonly string[], marks: ReadonlySet<string>, random: Random): string[] | null {
  const safe = protectedCells(cells, marks);
  const open: number[] = [], marked: number[] = [];
  cells.forEach((word, i) => {
    if (!safe.has(i)) (marks.has(word) ? marked : open).push(i);
  });
  const before = bingoLines(cells, marks);
  const moves: [number, number][] = [];
  for (const a of marked) for (const b of open) {
    if (bingoLines(swap(cells, a, b), marks) === before) moves.push([a, b]);
  }
  if (moves.length) return swap(cells, ...pick(moves, random));
  if (open.length < 2) return null;
  const first = pick(open, random);
  return swap(cells, first, pick(open.filter(i => i !== first), random));
}

/** Freeze a word that is close to finishing a line, breaking ties at random. */
function freeze(cells: readonly string[], marks: ReadonlySet<string>, random: Random) {
  const gaps = BINGO_LINES.map(line => line.filter(i => !marks.has(cells[i]!))).filter(line => line.length);
  const fewest = Math.min(...gaps.map(line => line.length));
  return cells[pick(gaps.filter(line => line.length === fewest).flat(), random)]!;
}

/** The Worker and preview both validate whose turn it is before calling this.
 * Take a private copy so an invalid move never spends an item or changes a board.
 * Only a normal call or a winning item can pass the turn. */
export function playBingoPlus(current: BingoPlus, seats: BingoSeat[], lines: number, called: ReadonlySet<string>,
  userId: string, at: string, move: BingoMove, random: Random = Math.random, pay?: BingoPay): Result {
  const mine = seats.find(seat => seat.userId === userId);
  const plus = structuredClone(current), player = plus.players[userId];
  if (!mine?.active || mine.rank !== null || !player) return { problem: '이번 판에 참여한 사람만 할 수 있어요.' };
  const marks = bingoMarks(called, player);
  let nextCalled = called, changedBoard: Change | undefined;
  if ('word' in move) {
    if (!mine.cells.includes(move.word) || marks.has(move.word)) return { problem: '내 판에서 아직 지워지지 않은 단어를 골라 주세요.' };
    if (player.frozen === move.word) return { problem: '얼어 있는 칸이에요. 다른 단어를 골라 주세요.' };
    nextCalled = new Set([...called, move.word]);
    for (const other of Object.values(plus.players)) if (other.frozen === move.word) delete other.frozen;
  } else {
    const { item, cells, row } = move;
    if (player.locked) return { problem: '이번 차례에는 아이템을 쓸 수 없어요.' };
    if (player.used) return { problem: '아이템은 한 차례에 하나만 쓸 수 있어요.' };
    if (!isItem(item) || !player.hand.includes(item)) return { problem: '가진 아이템을 골라 주세요.' };
    if (item === 'shield') return { problem: '방어막은 공격받을 때 자동으로 써요.' };
    player.hand.splice(player.hand.indexOf(item), 1);
    player.used = true;
    const event: BingoItemEvent = { by: userId, at, item };
    if (item === 'stamp') {
      if (!Array.isArray(cells) || cells.length !== 1 || !cellIndex(cells[0])) return { problem: '도장을 찍을 한 칸을 골라 주세요.' };
      const word = mine.cells[cells[0]]!;
      if (marks.has(word) || player.frozen === word) return { problem: '이미 지워졌거나 얼어 있는 칸이에요.' };
      player.stamped.push(word);
    } else if (item === 'swap') {
      const safe = protectedCells(mine.cells, marks);
      if (!Array.isArray(cells) || cells.length !== 2 || !cellIndex(cells[0]) || !cellIndex(cells[1]) || cells[0] === cells[1] || cells.some(i => safe.has(i))) {
        return { problem: '완성한 줄을 빼고 서로 다른 두 칸을 골라 주세요.' };
      }
      changedBoard = { userId, cells: swap(mine.cells, cells[0], cells[1]) };
    } else if (item === 'box') {
      player.hand.push(pick(BINGO_CHOICES.filter(choice => choice !== 'box'), random));
    } else {
      const target = seats.find(seat => seat.userId === move.targetId);
      if (!target?.active || target.rank !== null || target.userId === userId) return { problem: '아직 등수가 정해지지 않은 상대를 골라 주세요.' };
      event.targetId = target.userId;
      const other = plus.players[target.userId]!;
      if (item === 'peek') {
        const n = BINGO_RULES.size;
        if (typeof row !== 'number' || !Number.isInteger(row) || row < 0 || row >= n) return { problem: '엿볼 가로줄을 골라 주세요.' };
        player.peek = { targetId: target.userId, row, cells: target.cells.slice(row * n, row * n + n) };
      } else {
        if (other.protected) return { problem: '다음 차례를 마칠 때까지 보호받는 상대예요.' };
        other.protected = true;
        const shield = other.hand.indexOf('shield'), theirMarks = bingoMarks(called, other);
        if (shield >= 0) {
          other.hand.splice(shield, 1);
          event.blocked = true;
        } else if (item === 'lock') {
          other.locked = true;
        } else if (item === 'freeze') {
          if (target.cells.filter(word => !theirMarks.has(word)).length < 2) return { problem: '얼릴 수 있는 칸이 부족해요.' };
          other.frozen = freeze(target.cells, theirMarks, random);
        } else {
          const mixed = shuffle(target.cells, theirMarks, random);
          if (!mixed) return { problem: '섞을 수 있는 칸이 부족해요.' };
          changedBoard = { userId: target.userId, cells: mixed };
        }
      }
    }
    plus.events = [...plus.events.slice(-19), event];
  }

  const updated = seats.map(seat => {
    const cells = seat.userId === changedBoard?.userId ? changedBoard.cells : seat.cells;
    const inventory = plus.players[seat.userId]!;
    if (seat.rank === null && (nextCalled !== called || seat.userId === userId)) {
      const before = bingoLines(seat.cells, bingoMarks(called, current.players[seat.userId]));
      const gained = bingoLines(cells, bingoMarks(nextCalled, inventory)) - before;
      for (let i = 0; i < gained && inventory.hand.length < bingoHandLimit(plus.itemCount); i++) inventory.hand.push(pick(BINGO_CHOICES, random));
    }
    return { ...seat, cells, stamped: inventory.stamped };
  });
  const result = settleBingoCall(updated, lines, nextCalled, userId, pay);
  const settlement = 'word' in move || result.ranked.length ? result : null;
  if (settlement) {
    endBingoTurn(plus, userId);
    for (const place of settlement.ranked) endBingoTurn(plus, place.userId);
  }
  return { plus, changedBoard, settlement };
}
