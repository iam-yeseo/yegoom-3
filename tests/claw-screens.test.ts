import { describe, expect, it, vi } from 'vitest';
import { DOLL_GRADES } from '../shared/balance';
import { DOLLS } from '../shared/dolls';
import type { Doll } from '../shared/claw-physics';
import type { ClawResult } from '../shared/types';
import { withResult } from '../src/claw-state';
import { wonKinds } from '../src/claw/ResultDialog';
import { chanceOf, gradeOdds, percent, perMachine } from '../src/claw/odds';
import { subject } from '../src/myroom/words';

// The machine as it will be once its dolls have names and grades: these are the ones of the proposal.
vi.mock('../shared/doll-list.json', async () => ({ default: (await import('./fixtures/doll-list.proposed.json')).default }));

const doll = (type: number): Doll => ({ id: `1-${type}`, type, x: 0, y: 0, radius: 32, angle: 0 });
const result = (types: number[], before?: Record<number, number>) => ({ prizes: types.map(doll), before }) as ClawResult;

describe('what the machine says about its odds', () => {
  it('adds up to the shares the machine is filled with', () => {
    expect(gradeOdds().map(({ share, kinds, each }) => [percent(share), kinds, percent(each)])).toEqual([['75%', 8, '9.375%'], ['20%', 4, '5%'], ['4.5%', 2, '2.25%'], ['0.5%', 1, '0.5%']]);
    expect(DOLLS.reduce((all, each) => all + chanceOf(each), 0)).toBeCloseTo(10_000, 9);
    expect(perMachine(4)).toBe(14);
  });
  it('shares a grade among the dolls that are in the machine now', () => {
    const [first, ...others] = DOLLS, without = [{ ...first!, active: false }, ...others];
    expect(chanceOf(without[0]!, without)).toBe(0);
    expect(chanceOf(others[0]!, without)).toBeCloseTo(DOLL_GRADES[1].share / 7, 9);
    // A seventh has no end: three digits after the point are enough.
    expect(percent(chanceOf(others[0]!, without))).toBe('10.714%');
    expect(gradeOdds(without)[0]).toMatchObject({ kinds: 7 });
  });
});

describe('what came out', () => {
  it('names every kind once, the rarest first, and is new only for one that was never there', () => {
    expect(wonKinds(result([1, 15, 1, 8], { 1: 0, 8: 3, 15: 0 }))).toEqual([
      { id: 15, grade: 4, count: 1, total: 1, isNew: true }, { id: 8, grade: 2, count: 1, total: 4, isNew: false }, { id: 1, grade: 1, count: 2, total: 2, isNew: true },
    ]);
  });
  it('claims nothing about a receipt that does not say what was there before', () => {
    expect(wonKinds(result([12]))).toEqual([{ id: 12, grade: 3, count: 1, total: null, isNew: false }]);
    expect(wonKinds(result([]))).toEqual([]);
  });
  it('is counted once in the collection, however often its answer comes', () => {
    const had = { counts: { 1: 2 }, first: { 1: '2026-12-01T00:00:00.000Z' } }, won = result([1, 15], { 1: 2, 15: 0 });
    const once = withResult(had, won, '2026-12-29T03:00:00.000Z');
    expect(once).toEqual({ counts: { 1: 3, 15: 1 }, first: { 1: '2026-12-01T00:00:00.000Z', 15: '2026-12-29T03:00:00.000Z' } });
    expect(withResult(once, won, '2026-12-30T03:00:00.000Z')).toEqual(once);
    // A list that was read later already knows more than this answer.
    expect(withResult({ counts: { 1: 7, 15: 2 }, first: once.first }, won, '2026-12-30T03:00:00.000Z').counts).toEqual({ 1: 7, 15: 2 });
    // An operator's test and a receipt of before the collection change nothing.
    expect(withResult(had, result([1]), '2026-12-29T03:00:00.000Z')).toBe(had);
    expect(withResult(had, undefined, '2026-12-29T03:00:00.000Z')).toBe(had);
  });
  it('leaves what is on show as it was', () => {
    const had = { counts: { 1: 3 }, first: { 1: '2026-12-01T00:00:00.000Z' }, shown: { 1: 1 } };
    expect(withResult(had, result([15], { 15: 0 }), '2026-12-29T03:00:00.000Z')).toMatchObject({ counts: { 1: 3, 15: 1 }, shown: { 1: 1 } });
  });
  it('is spoken of in Korean', () => {
    expect(['해달 의사', '분홍하트 곰', '15번 인형'].map(subject)).toEqual(['해달 의사가', '분홍하트 곰이', '15번 인형이']);
  });
});
