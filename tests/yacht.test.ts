import { describe, expect, it, vi } from 'vitest';
import { YACHT_RULES } from '../shared/balance';
import type { CatchmindPlayer } from '../shared/types';
import {
  YACHT_CATEGORIES, YachtRuleError, moveYacht, startSingleYacht, startYacht, yachtLeaders, yachtResults, yachtScore, yachtSummary, yachtTotals,
  type YachtGame, type YachtMove,
} from '../shared/yacht';

const players: CatchmindPlayer[] = ['yeseo', 'siwon', 'min'].map((username, i) => ({
  id: String(i), username, displayName: username, character: 'axolotl', photoVersion: null,
}));
const start = () => startYacht('game', players, '1', 0);
const move = (game: YachtGame, actor: string, action: YachtMove, now = game.lastActionAt + 1) =>
  moveYacht(game, actor, action, now, () => 4);
const roll = { action: 'roll' } as const;
const takeover = { action: 'takeover' } as const;
const hold = { action: 'hold', index: 2 } as const;
const choice = { action: 'score', category: 'choice' } as const;
const wait = YACHT_RULES.skipAfterMs;

describe('야추다이스 scorecard', () => {
  it('scores every category, including the two ways to make a full house', () => {
    expect(YACHT_CATEGORIES.map(category => yachtScore(category, [6, 2, 2, 6, 6])))
      .toEqual([0, 4, 0, 0, 0, 18, 22, 0, 22, 0, 0, 0]);
    expect(YACHT_CATEGORIES.map(category => yachtScore(category, [4, 4, 4, 4, 4])))
      .toEqual([0, 0, 0, 20, 0, 0, 20, 20, 20, 0, 0, 50]);
    expect(yachtScore('fourKind', [3, 3, 1, 3, 3])).toBe(13);
    expect(yachtScore('fullHouse', [3, 3, 1, 3, 3])).toBe(0);
    expect(yachtScore('smallStraight', [4, 6, 3, 4, 5])).toBe(15);
    expect(yachtScore('smallStraight', [1, 2, 3, 5, 6])).toBe(0);
    expect(yachtScore('largeStraight', [5, 3, 1, 2, 4])).toBe(30);
    expect(yachtScore('largeStraight', [5, 3, 6, 2, 4])).toBe(30);
    expect(yachtScore('yacht', [])).toBe(0);
  });

  it('recognizes all winning combinations among the 6⁵ possible throws', () => {
    const categories = ['fourKind', 'fullHouse', 'smallStraight', 'largeStraight', 'yacht'] as const;
    const wins = categories.map(() => 0);
    for (let n = 0; n < 6 ** 5; n++) {
      const dice = Array.from({ length: 5 }, (_, i) => Math.floor(n / 6 ** i) % 6 + 1);
      categories.forEach((category, i) => { if (yachtScore(category, dice)) wins[i]++; });
    }
    expect(wins).toEqual([156, 306, 1200, 240, 6]);
  });

  it('adds a single 35-point bonus at 63 points in the number categories alone', () => {
    const card = { ones: 2, twos: 6, threes: 9, fours: 12, fives: 15, sixes: 18, yacht: 50 };
    expect(yachtTotals(card)).toEqual({ upper: 62, bonus: 0, total: 112 });
    expect(yachtTotals({ ...card, ones: 3 })).toEqual({ upper: 63, bonus: 35, total: 148 });
    expect(yachtTotals({ ...card, ones: 4 })).toEqual({ upper: 64, bonus: 35, total: 149 });
  });
});

describe('야추다이스 싱글', () => {
  it('orders tied personal bests by username but keeps the same place', () => {
    const leaders = yachtLeaders(players.map((player, index) => ({ player, best: index === 1 ? 0 : 130 })));
    expect(leaders.map(row => [row.player.username, row.rank])).toEqual([['min', 1], ['yeseo', 1], ['siwon', 3]]);
  });

  it('starts with five dice, fills one card in twelve turns, and never awards ranking points', () => {
    expect(() => startYacht('multi', [players[0]!], '0', 0)).toThrow(YachtRuleError);
    const die = vi.fn(() => 4);
    let game = startSingleYacht('single', players[0]!, 0, die);
    expect(die).toHaveBeenCalledTimes(5);
    expect(game).toMatchObject({ dice: [4, 4, 4, 4, 4], rolls: 1, turnId: '0' });
    for (const [index, category] of YACHT_CATEGORIES.entries()) {
      expect(game.round).toBe(index + 1);
      if (index) game = move(game, '0', roll);
      game = move(game, '0', { action: 'score', category });
    }
    expect(game).toMatchObject({ status: 'ended', turnId: null, controllerId: null });
    expect(Object.keys(game.seats[0]!.card)).toHaveLength(12);
    expect(yachtResults(game)).toEqual([{ userId: '0', total: 130, points: 0, gold: 0, rank: 1 }]);
  });
});

describe('야추다이스 turn changes', () => {
  it('starts at the initiating player and rotates by username without changing the roster', () => {
    expect(() => startYacht('game', players.slice(0, 1), '0', 0)).toThrow(YachtRuleError);
    expect(() => startYacht('game', players, 'visitor', 0)).toThrow(YachtRuleError);
    expect(start().seats.map(seat => seat.player.username)).toEqual(['siwon', 'yeseo', 'min']);
    expect(players.map(player => player.username)).toEqual(['yeseo', 'siwon', 'min']);
    expect(yachtSummary(null, '0').status).toBe('idle');
    const game = start();
    expect(() => move(game, '2', roll)).toThrow(YachtRuleError);
    expect(() => move(game, '1', hold)).toThrow(YachtRuleError);
    expect(() => move(game, '1', choice)).toThrow(YachtRuleError);
  });

  it('keeps only held dice, toggles a hold off, and stops after three rolls', () => {
    const first = move(start(), '1', roll);
    const held = move(first, '1', hold);
    const die = vi.fn(() => 2);
    const second = moveYacht(held, '1', roll, 3, die);
    expect(die).toHaveBeenCalledTimes(4);
    expect(first.held).toEqual([false, false, false, false, false]);
    expect(held.dice).toEqual([4, 4, 4, 4, 4]);
    expect(second.dice).toEqual([2, 2, 4, 2, 2]);
    const released = move(second, '1', hold);
    const third = moveYacht(released, '1', roll, 5, die);
    expect(die).toHaveBeenCalledTimes(9);
    expect(third.dice).toEqual([2, 2, 2, 2, 2]);
    expect(() => move(third, '1', roll)).toThrow(YachtRuleError);
    expect(() => move(third, '1', hold)).toThrow(YachtRuleError);
    expect(move(third, '1', choice).seats[0]!.card).toEqual({ choice: 10 });
  });

  it('rejects malformed moves and cannot spend a roll with all dice held', () => {
    let game = move(start(), '1', roll);
    for (const index of [-1, 5, 1.5, NaN]) {
      expect(() => move(game, '1', { action: 'hold', index })).toThrow(YachtRuleError);
    }
    for (const input of [null, { action: 'pass' }, { action: 'score', category: '__proto__' }]) {
      expect(() => move(game, '1', input as YachtMove)).toThrow(YachtRuleError);
    }
    for (let index = 0; index < 5; index++) game = move(game, '1', { action: 'hold', index });
    expect(() => move(game, '1', roll)).toThrow(YachtRuleError);
    expect(move(game, '1', choice).seats[0]!.card).toEqual({ choice: 20 });
  });

  it('resets the ten-minute clock for each action, then lets a proxy play the original card', () => {
    expect(wait).toBe(600_000);
    const game = start();
    expect(() => move(game, '2', takeover, wait - 1)).toThrow(YachtRuleError);
    expect(() => move(game, '1', takeover, wait)).toThrow(YachtRuleError);
    expect(() => move(game, 'visitor', takeover, wait)).toThrow(YachtRuleError);
    const first = move(game, '1', roll, wait - 1);
    expect(() => move(first, '0', takeover, wait)).toThrow(YachtRuleError);
    const held = move(first, '1', hold, wait + 50);
    expect(() => move(held, '0', takeover, wait * 2)).toThrow(YachtRuleError);
    const proxy = move(held, '0', takeover, held.lastActionAt + wait);
    expect(yachtSummary(proxy, '0')).toMatchObject({ turn: { id: '1' }, controller: { id: '0' }, points: 0 });
    expect(() => move(proxy, '1', choice)).toThrow(YachtRuleError);
    expect(() => move(proxy, '2', takeover)).toThrow(YachtRuleError);
    expect(move(proxy, '1', takeover, proxy.lastActionAt + wait).controllerId).toBe('1');
    const rerolled = moveYacht(proxy, '0', roll, proxy.lastActionAt + 1, () => 1);
    expect(rerolled).toMatchObject({ rolls: 2, dice: [1, 1, 4, 1, 1] });
    const scored = move(rerolled, '0', { action: 'score', category: 'sixes' });
    expect(scored).toMatchObject({
      round: 1, turnId: '0', controllerId: '0', rolls: 0, dice: [], held: [false, false, false, false, false],
      lastScore: { by: '0', for: '1', category: 'sixes', score: 0, dice: [1, 1, 4, 1, 1] },
    });
    expect(scored.seats.map(seat => seat.card)).toEqual([{ sixes: 0 }, {}, {}]);
    expect(scored.seats[0]!.playedBy).toEqual({ sixes: '0' });
    expect(rerolled.seats[0]!.playedBy).toBeUndefined();
    expect(rerolled.seats[0]!.card).toEqual({});
    const afterTwo = move(move(scored, '0', roll), '0', choice);
    const afterThree = move(move(afterTwo, '2', roll), '2', choice);
    expect(afterThree).toMatchObject({ round: 2, turnId: '1' });
    const again = move(afterThree, '1', roll);
    expect(() => move(again, '1', { action: 'score', category: 'sixes' })).toThrow(YachtRuleError);
  });

  it('can rescue a finished throw but cannot gain extra rolls through a takeover', () => {
    let game = start();
    for (let i = 0; i < 3; i++) game = move(game, '1', roll);
    const proxy = move(game, '2', takeover, game.lastActionAt + wait);
    expect(() => move(proxy, '2', roll)).toThrow(YachtRuleError);
    const scored = move(proxy, '2', { action: 'score', category: 'yacht' });
    expect(scored.seats.map(seat => seat.card)).toEqual([{ yacht: 50 }, {}, {}]);
    expect(scored).toMatchObject({ turnId: '0', controllerId: '0' });
  });

  it('finishes only after everyone fills all twelve categories, and shares tied places', () => {
    let game = start();
    for (const category of YACHT_CATEGORIES) {
      for (const actor of ['1', '0', '2']) {
        expect(game.status).toBe('playing');
        expect(game.turnId).toBe(actor);
        expect(yachtSummary(game, actor).points).toBe(0);
        game = moveYacht(game, actor, roll, game.lastActionAt + 1, () => actor === '2' ? 1 : 6);
        game = move(game, actor, { action: 'score', category });
      }
    }
    expect(game).toMatchObject({ status: 'ended', turnId: null, controllerId: null, round: 12 });
    expect(() => move(game, '1', roll)).toThrow(YachtRuleError);
    expect(yachtResults(game)).toEqual([
      { userId: '1', total: 170, rank: 1, points: 5, gold: 0 },
      { userId: '0', total: 170, rank: 1, points: 5, gold: 0 },
      { userId: '2', total: 70, rank: 3, points: 1, gold: 0 },
    ]);
    expect(yachtSummary(game, '2').points).toBe(1);
    expect(yachtSummary(game, 'visitor').points).toBe(0);
    game.seats[0]!.inactive = true;
    expect(yachtSummary(game, '1').points).toBe(0);
    expect(yachtSummary(game, '2').points).toBe(3);
  });
});
