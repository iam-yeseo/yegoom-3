import { afterEach, describe, expect, it, vi } from 'vitest';
import { SANTA_RULES, santaPhase, santaSlot } from '../shared/balance';
import { idealRelease, santaCourse } from '../shared/santa-engine';
import { summarizeSanta } from '../shared/santa-recap';
import { santaTitle } from '../src/santa/Recap';
import { createSantaPreview } from '../src/santa/preview';

describe('Christmas recap', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('stops offering starts at the final daily cutoff, before the submission deadline', () => {
    expect(santaPhase(Date.parse('2026-12-25T23:49:59.999+09:00'))).toBe('play');
    expect(santaPhase(Date.parse('2026-12-25T23:50:00+09:00'))).toBe('settling');
    expect(santaPhase(Date.parse('2026-12-26T00:09:59.999+09:00'))).toBe('settling');
    expect(santaPhase(Date.parse('2026-12-26T00:10:00+09:00'))).toBe('recap');
    expect(santaPhase(Date.parse('2026-12-29T00:10:00+09:00'))).toBe('ended');
  });

  it('keeps the first best date when tied and picks a title using unrounded totals', () => {
    const drops = ['2026-12-23', '2026-12-24'].flatMap(date =>
      Array.from({ length: 10 }, (_, i) => ({
        date, slot: santaSlot(Date.parse(date)), hit: i < 8 ? 1 : 0, kind: i < 8 ? 'in' : 'rim-late',
      })));
    const report = summarizeSanta(drops, { points: 16, gold: 200, totalHits: 16 });
    expect(report.bestDay).toEqual({ date: '2026-12-23', hits: 8 });
    expect(santaTitle(report)).toBe('굴뚝과 밀당 중');
    expect(santaTitle({ ...report, hits: 17 })).toBe('굴뚝 저격수');
    expect(santaTitle({ ...report, hits: 19 })).toBe('굴뚝의 신');
  });

  it('also honors late submissions and expiry in the local preview', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-25T23:49:00+09:00'));
    const engine = createSantaPreview('santa');
    const run = (await engine.start({ requestId: 'last-run', expectedUserId: 'min', expectedSlot: engine.state().slot, expectedEngine: SANTA_RULES.engine })).current!;
    vi.setSystemTime(new Date('2026-12-26T00:09:00+09:00'));
    const result = await engine.finish({ runId: run.id, releases: santaCourse(run.slot).map(idealRelease) });
    expect(result.run).toMatchObject({ hits: 10, points: 0, gold: 100 });
    expect(result.recap).toBeUndefined();
    vi.setSystemTime(new Date('2026-12-26T00:10:00+09:00'));
    expect(engine.state().recap).toMatchObject({ visits: 10, hits: 10, points: 0, gold: 100, afternoon: { hits: 10 } });
    vi.setSystemTime(new Date('2026-12-29T00:10:00+09:00'));
    expect(engine.state().recap).toBeUndefined();
  });
});
