import { describe, expect, it } from 'vitest';
import { MALATANG_RULES } from '../shared/balance';
import {
  MALATANG_INGREDIENTS, bowlTotal, cleanBowl, compareMalatangResults, dumplingCount, dumplingEffectBp, errorBp, guessPoints, layersOf, malatangDay, malatangPhase,
  rollUnits, settleMalatang, udonHidden, visibleLayers,
} from '../shared/malatang';

describe('마라탕 rules', () => {
  it('makes the same day on every device, with Friday as the target challenge', () => {
    expect(malatangDay('2026-12-07')).toEqual(malatangDay('2026-12-07'));
    const friday = malatangDay('2026-12-04');
    expect(friday).toMatchObject({ mode: 'target', event: 'none' });
    expect(MALATANG_RULES.targetGrams).toContain(friday.target);
    expect(friday.fillEndsAt).toBe(friday.revealAt);
    const monday = malatangDay('2026-12-07');
    expect(monday).toMatchObject({ mode: 'guess', target: null });
    expect(monday.soldOut).toHaveLength(monday.event === 'soldout' ? MALATANG_RULES.soldOutBusy : MALATANG_RULES.soldOut);
    expect(new Set(monday.soldOut).size).toBe(monday.soldOut.length);
    expect(malatangPhase(monday, Date.parse('2026-12-07T03:59:59Z'))).toBe('fill');
    expect(malatangPhase(monday, Date.parse('2026-12-07T04:00:00Z'))).toBe('guess');
    expect(malatangPhase(monday, Date.parse('2026-12-07T09:00:00Z'))).toBe('weighed');
  });

  it('has every ingredient from the sheet with a sensible weight range', () => {
    expect(MALATANG_INGREDIENTS).toHaveLength(53);
    expect(new Set(MALATANG_INGREDIENTS.map(item => item.id)).size).toBe(53);
    for (const item of MALATANG_INGREDIENTS) expect(item.min).toBeLessThanOrEqual(item.max);
  });

  it('merges taps into layers and checks a bowl', () => {
    expect(layersOf(['udon', 'sukju', 'sukju', 'udon'])).toEqual([{ id: 'udon', count: 1 }, { id: 'sukju', count: 2 }, { id: 'udon', count: 1 }]);
    const day = { ...malatangDay('2026-12-07'), soldOut: ['spam'] };
    expect(cleanBowl([{ id: 'udon', count: 1 }, { id: 'udon', count: 2 }], day)).toEqual([{ id: 'udon', count: 3 }]);
    expect(cleanBowl([], day)).toBeTypeOf('string');
    expect(cleanBowl([{ id: 'spam', count: 1 }], day)).toMatch(/품절/);
    expect(cleanBowl([{ id: 'nope', count: 1 }], day)).toBeTypeOf('string');
    expect(cleanBowl([{ id: 'udon', count: MALATANG_RULES.maxTaps + 1 }], day)).toMatch(/최대/);
  });

  it('rolls weights in range and applies the wet day to vegetables only', () => {
    const layers = [{ id: 'napa', count: 2 }, { id: 'udon', count: 1 }];
    const low = rollUnits(layers, () => 0), high = rollUnits(layers, () => 0.9999);
    expect(low.map(unit => unit.grams)).toEqual([30, 30, 190]);
    expect(high.map(unit => unit.grams)).toEqual([50, 50, 210]);
    expect(bowlTotal(low, 0, { event: 'none' })).toBe(250);
    expect(bowlTotal(low, 0, { event: 'wet' })).toBe(Math.round(30 * 1.15) * 2 + 190);
    expect(bowlTotal(low, 312, { event: 'tare' })).toBe(562);
  });

  it('shows only the top layers and spots buried udon', () => {
    const layers = layersOf(['udon', 'sukju', 'enoki', 'yubu', 'cilantro']);
    expect(visibleLayers(layers)).toEqual({ shown: layers.slice(1), buried: 1 });
    expect(udonHidden(layers)).toBe(true);
    expect(udonHidden(layers.slice(0, 4))).toBe(false);
  });

  it('scores guesses by their error, hints and bluff', () => {
    expect(errorBp(505, 500)).toBe(100);
    expect(guessPoints(100, 0)).toBe(10);
    expect(guessPoints(100, 1)).toBe(7);
    expect(guessPoints(100, 2)).toBe(4);
    expect(guessPoints(2001, 0)).toBe(0);
    const bowls = [{ owner: 'a', total: 500, layers: [] }, { owner: 'b', total: 400, layers: [] }, { owner: 'c', total: 1000, layers: [] }];
    const guesses = [
      { guesser: 'a', owner: 'b', grams: 400, hints: 0 }, { guesser: 'a', owner: 'c', grams: 990, hints: 1 },
      { guesser: 'b', owner: 'a', grams: 300, hints: 0 }, { guesser: 'b', owner: 'c', grams: 500, hints: 0 },
      { guesser: 'c', owner: 'a', grams: 560, hints: 0 },
    ];
    const settled = settleMalatang({ mode: 'guess', target: null }, bowls, guesses);
    const of = (id: string) => settled.results.find(entry => entry.userId === id)!;
    expect(of('a')).toMatchObject({ sight: 10 + 7, bluff: 4 + 2, guessedBy: 2, fooled: 1, bestBp: 0 });
    expect(of('b')).toMatchObject({ sight: 0, bluff: 0, guessedBy: 1 });
    expect(of('c')).toMatchObject({ sight: 1, bluff: 4, guessedBy: 2, fooled: 1 });
    // c guessed only one of two bowls, so the bet is between a and b.
    expect(settled.bet).toEqual({ payer: 'b', winner: 'a', amount: Math.round(1900 * MALATANG_RULES.bet.pricePer100g / 100) });
  });

  it('is void with fewer than two bowls on a guessing day, and scores the target on Friday', () => {
    expect(settleMalatang({ mode: 'guess', target: null }, [{ owner: 'a', total: 500, layers: [] }], []).status).toBe('void');
    const friday = settleMalatang({ mode: 'target', target: 500 }, [{ owner: 'a', total: 503, layers: [] }, { owner: 'b', total: 700, layers: [] }], []);
    expect(friday.results.find(entry => entry.userId === 'a')).toMatchObject({ sight: 20, bestBp: 60 });
    expect(friday.results.find(entry => entry.userId === 'b')).toMatchObject({ sight: 0, bestBp: 4000 });
    expect(friday.bet).toMatchObject({ payer: 'b', winner: 'a' });
  });

  it('moves 민두래곤 with the dumplings', () => {
    expect(dumplingCount([{ layers: [{ id: 'dumpling', count: 2 }, { id: 'udon', count: 1 }, { id: 'dumpling', count: 1 }] }])).toBe(3);
    expect(dumplingEffectBp(0)).toBeLessThan(0);
    expect(dumplingEffectBp(6)).toBe(MALATANG_RULES.stock.many);
  });
});

describe('compareMalatangResults', () => {
  it('ranks by points, then by the closer best error, with no error last', () => {
    const rows = [
      { id: 'far', points: 0, bestBp: 2110 },
      { id: 'none', points: 0, bestBp: null },
      { id: 'near', points: 0, bestBp: 2070 },
      { id: 'top', points: 30, bestBp: 5000 },
    ];
    expect([...rows].sort(compareMalatangResults).map(row => row.id)).toEqual(['top', 'near', 'far', 'none']);
  });
});
