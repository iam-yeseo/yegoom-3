import { describe, expect, it } from 'vitest';
import { completedLines, settleBingoCall, type BingoSeat } from '../shared/bingo';
import { BINGO_CHOICES, bingoMarks, endBingoTurn, playBingoPlus, type BingoMove, type BingoPlus } from '../shared/bingo-plus';
import type { BingoItem } from '../shared/types';

const cells = Array.from({ length: 25 }, (_, i) => String(i));
const seats: BingoSeat[] = ['a', 'b', 'c'].map(userId => ({ userId, username: userId, cells, active: true, rank: null }));
const table = (hand: BingoItem[] = []): BingoPlus => ({
  players: { a: { hand, stamped: [] }, b: { hand: [], stamped: [] }, c: { hand: [], stamped: [] } }, events: [],
});
const words = (...indexes: number[]) => new Set(indexes.map(String));
const play = (plus: BingoPlus, move: BingoMove, called = words(), goal = 5, id = 'a') =>
  playBingoPlus(plus, seats, goal, called, id, '2026-12-15T00:00:00Z', move, () => 0);
function accepted(result: ReturnType<typeof play>) {
  if ('problem' in result) throw new Error(result.problem);
  return result;
}

describe('Bingo Plus turns and rewards', () => {
  it('awards each new line on every board once, including a private line and the three-item cap', () => {
    const before = table(['lock', 'shield']);
    before.players.b.stamped = ['12'];
    const called = words(2, 7, 17, 22, 10, 11, 13, 14);
    const result = accepted(play(before, { word: '12' }, called));
    expect(result.plus.players.a.hand).toEqual(['lock', 'shield', 'swap']);
    expect(result.plus.players.b.hand).toEqual([]);
    expect(result.plus.players.c.hand).toEqual(['swap', 'swap']);
    expect(before.players.a.hand).toHaveLength(2);
    expect(result.settlement?.ranked).toEqual([]);
    expect(result.settlement?.next?.userId).toBe('b');
  });

  it('preserves the three-item minimum for rewards and can refill a larger hand', () => {
    const called = words(0, 1, 2, 3);
    for (const itemCount of [0, 1, 2, 3, 5, 8]) {
      const before = { ...table(BINGO_CHOICES.slice(0, itemCount)), itemCount };
      const full = accepted(play(before, { word: '4' }, called));
      expect(full.plus.players.a.hand).toHaveLength(itemCount === 1 || itemCount === 2 ? itemCount + 1 : itemCount);
      if (itemCount >= 3) {
        before.players.a.hand.pop();
        expect(accepted(play(before, { word: '4' }, called)).plus.players.a.hand).toHaveLength(itemCount);
      }
    }
  });

  it('settles a winning swap on the new board before calling a word', () => {
    const called = words(0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 20);
    const result = accepted(play(table(['swap']), { item: 'swap', cells: [14, 20] }, called, 3));
    expect(result.changedBoard?.cells[14]).toBe('20');
    expect(result.settlement?.ranked).toEqual([{ userId: 'a', rank: 1, points: 5, gold: 0 }]);
    expect(result.settlement?.next?.userId).toBe('b');
    expect(cells[14]).toBe('14');
  });

  it('keeps a stamp private, counts it in future calls, and gives the caller first place on a tie', () => {
    const before = table(['stamp']);
    const called = words(0, 1, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13);
    const stamped = accepted(play(before, { item: 'stamp', cells: [4] }, called, 3));
    expect(stamped.settlement).toBeNull();
    expect(stamped.plus.players.a.hand).toEqual(['swap']);
    expect(play(stamped.plus, { word: '4' }, called)).toHaveProperty('problem');
    expect(play(stamped.plus, { item: 'swap', cells: [15, 16] }, called)).toHaveProperty('problem');
    stamped.plus.players.b.stamped = ['4'];
    const settled = accepted(play(stamped.plus, { word: '14' }, called, 3, 'b'));
    expect(settled.settlement?.ranked.map(entry => entry.userId)).toEqual(['b', 'a', 'c']);
    expect(settled.settlement?.ended).toBe(true);
  });

  it('turns a box into one different item and spends the turn’s item allowance', () => {
    const original = table(['box', 'shield']);
    const result = accepted(play(original, { item: 'box' }));
    expect(result.plus.players.a).toMatchObject({ hand: ['shield', 'swap'], used: true });
    expect(play(original, { item: 'shield' })).toHaveProperty('problem');
    expect(play(result.plus, { item: 'swap', cells: [1, 4] })).toHaveProperty('problem');
    endBingoTurn(result.plus, 'a');
    expect(result.plus.players.a.used).toBeUndefined();
  });

  it('moves marks while preserving every completed line, including diagonals and stamps', () => {
    const before = table(['shuffle']);
    before.players.b.stamped.push('24');
    const called = words(0, 1, 2, 3, 4, 6, 12, 18, 15);
    const result = accepted(play(before, { item: 'shuffle', targetId: 'b' }, called));
    const after = result.changedBoard!.cells;
    const marks = bingoMarks(called, before.players.b);
    expect(result.changedBoard?.userId).toBe('b');
    expect(completedLines(after, marks)).toEqual([0, 10]);
    expect(after[15]).not.toBe('15');
    for (const i of [0, 1, 2, 3, 4, 6, 12, 18, 24]) expect(after[i]).toBe(cells[i]);
    expect([...after].sort()).toEqual([...cells].sort());
    expect(result.plus.players.b.protected).toBe(true);
    expect(result.settlement).toBeNull();
  });

  it('prevents bypassing a freeze with a stamp or swap and thaws on a shared call', () => {
    const before = table(['freeze']);
    before.players.b.hand = ['stamp', 'swap'];
    const called = words(0, 1, 2, 3);
    const { plus } = accepted(play(before, { item: 'freeze', targetId: 'b' }, called));
    expect(plus.players.b.frozen).toBe('4');
    expect(play(plus, { item: 'stamp', cells: [4] }, called, 5, 'b')).toHaveProperty('problem');
    const swapped = accepted(play(plus, { item: 'swap', cells: [4, 9] }, called, 5, 'b'));
    expect(play(swapped.plus, { word: '4' }, called, 5, 'b')).toHaveProperty('problem');
    const thawed = accepted(play(plus, { word: '4' }, called));
    expect(thawed.plus.players.b.frozen).toBeUndefined();
    expect(thawed.plus.players.b.protected).toBe(true);
  });

  it('limits lock to the target’s next turn and allows a normal call', () => {
    const before = table(['lock']);
    before.players.b.hand = ['box'];
    const { plus } = accepted(play(before, { item: 'lock', targetId: 'b' }));
    expect(play(plus, { item: 'box' }, words(), 5, 'b')).toHaveProperty('problem');
    const next = accepted(play(plus, { word: '3' }, words(), 5, 'b'));
    expect(next.plus.players.b).toEqual(before.players.b);
  });

  it('does not hand play back to a ranked caller when no opponents remain active', () => {
    const others = seats.slice(1).map(seat => ({ ...seat, active: false, cells: cells.map(word => 'x' + word) }));
    const settled = settleBingoCall([seats[0], ...others], 3, new Set(cells.slice(0, 15)), 'a');
    expect(settled).toMatchObject({ ranked: [{ userId: 'a', rank: 1 }], ended: true, next: null });
  });
});
