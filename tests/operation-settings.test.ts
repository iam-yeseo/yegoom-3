import { describe, expect, it } from 'vitest';
import { createAdminPreview, savePreviewOperation } from '../src/admin-preview';
import { defaultOperation, FREE_MAX, KUJI_MAX, OPERATION_TARGETS, validateOperation } from '../shared/operation-settings';
import { soloClockLabel, soloHourList, soloRefreshDelay } from '../shared/solo-hours';

describe('운영 설정', () => {
  it('canonicalizes all defaults for comparison with an unchanged database', () => {
    for (const target of OPERATION_TARGETS) {
      const original = defaultOperation(target);
      const result = validateOperation(target, { ...original, ignored: true });
      expect(JSON.stringify(result)).toBe(JSON.stringify({ settings: original }));
      expect(validateOperation(target, null)).toHaveProperty('error');
    }
  });

  it('stops at the last KST opening for all allowed daily schedules', () => {
    for (let first = 0; first < 24; first++) for (let every = 1; every <= 24; every++) {
      const hours = { startHour: first, intervalHours: every };
      expect(validateOperation('freethrow', hours)).toEqual({ settings: hours });
      const list = soloHourList(hours);
      expect(list[0]).toBe(first);
      expect(list.at(-1)).toBeLessThan(24);
      expect(list.at(-1)! + every).toBeGreaterThanOrEqual(24);
    }
    expect(soloHourList({ startHour: 9, intervalHours: 5 })).toEqual([9, 14, 19]);
    for (const intervalHours of [0, 25, null, false, '3', 2.5, NaN]) {
      expect(validateOperation('freethrow', { startHour: 0, intervalHours })).toHaveProperty('error');
    }
    const serverNow = Date.parse('2026-12-15T23:59:59+09:00');
    const nextSlotAt = Date.parse('2026-12-16T09:00:00+09:00');
    expect(soloClockLabel(nextSlotAt, serverNow)).toBe('내일 09시');
    expect(soloRefreshDelay({ serverNow, nextSlotAt })).toBe(1000);
  });

  it('accepts a single fixed vault and rejects overlaps and late closings', () => {
    const fixed = { firstHour: 23, lastHour: 23, rounds: 1, gapHours: 1, durationMinutes: 50 };
    expect(validateOperation('vault', fixed)).toEqual({ settings: fixed });
    const allDay = { ...fixed, firstHour: 0, rounds: 24 };
    expect(validateOperation('vault', allDay)).toEqual({ settings: allDay });
    for (const patch of [{ durationMinutes: 60 }, { durationMinutes: 49 }, { firstHour: 1 },
      { gapHours: 2 }, { lastHour: 21, rounds: 2, durationMinutes: 70 }]) {
      expect(validateOperation('vault', { ...allDay, ...patch })).toHaveProperty('error');
    }
  });

  it('requires all eight kuji grades exactly once and preserves zero rewards', () => {
    const rewards = defaultOperation('kuji');
    const { grades } = rewards;
    expect(validateOperation('kuji', { ...rewards, grades: [...grades].reverse() })).toEqual({ settings: rewards });
    expect(validateOperation('kuji', { ...rewards, grades: [grades[1], ...grades.slice(1)] })).toHaveProperty('error');
    expect(validateOperation('kuji', { ...rewards, lastOneGold: KUJI_MAX.gold + 1 })).toHaveProperty('error');
    grades[0]!.gold = 0;
    rewards.lastOneGold = 0;
    expect(validateOperation('kuji', rewards)).toEqual({ settings: rewards });
    expect(defaultOperation('kuji').grades[0]!.gold).toBeGreaterThan(0);
    grades[0]!.score = -1;
    expect(validateOperation('kuji', rewards)).toHaveProperty('error');
  });

  it('keeps today intact when previewing, editing and cancelling a free allowance', () => {
    const original = createAdminPreview();
    const initial = original.operations.dailyFree.current;
    const update = { target: 'dailyFree' as const, settings: FREE_MAX, previous: initial, today: original.today };
    const saved = savePreviewOperation(original, update);
    expect(original.operations.dailyFree.scheduled).toBeNull();
    expect(saved.operations.dailyFree).toEqual({ current: initial, scheduled: FREE_MAX });
    expect(saved.changes[0]?.effectiveFrom).toBe(original.tomorrow);
    expect(savePreviewOperation(saved, update)).toBe(saved);
    const cancelled = savePreviewOperation(saved, { ...update, previous: FREE_MAX, settings: initial });
    expect(cancelled.operations).toEqual(original.operations);
    expect(cancelled.changes).toHaveLength(2);
    expect(() => savePreviewOperation(original, { ...update, settings: { ...FREE_MAX, tag: 6 } })).toThrow();
  });
});
