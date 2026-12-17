import { afterEach, describe, expect, it, vi } from 'vitest';
import { YACHT_RULES } from '../shared/balance';
import type { CatchmindPlayer } from '../shared/types';
import { YACHT_CATEGORIES, yachtResults, type YachtMove } from '../shared/yacht';
import { previewYacht } from '../src/yacht-preview';

const viewer: CatchmindPlayer = { id: 'preview', username: 'yeseo', displayName: '예서', character: 'bunny', photoVersion: null };
afterEach(() => { vi.useRealTimers(); });

describe('야추다이스 미리보기', () => {
  it('shows an idle friend once, then plays both friends through the last round and pays once', async () => {
    vi.useFakeTimers();
    const table = previewYacht(viewer, false);
    function read() {
      const result = table.read();
      if ('unchanged' in result) throw new Error('A full read should always return the board');
      return result.yacht;
    }
    const act = async (move: YachtMove | { action: 'start' }) => (await table.mutate({ ...move, version: read().version })).yacht;
    expect(read().game).toBeNull();
    const start = await act({ action: 'start' });
    expect(start.game?.seats).toHaveLength(3);
    await act({ action: 'roll' });
    await expect(table.mutate({ action: 'roll', version: start.version })).rejects.toMatchObject({ status: 409 });
    const waiting = await act({ action: 'score', category: 'choice' });
    const friend = waiting.game!.turnId!;
    expect(waiting.game!.lastActionAt).toBe(Date.now() - YACHT_RULES.skipAfterMs);
    vi.advanceTimersByTime(5000);
    expect(table.read(waiting.version)).toMatchObject({ unchanged: true });
    expect(previewYacht(viewer, false)).toBe(table);
    expect((await act({ action: 'takeover' })).game).toMatchObject({ turnId: friend, controllerId: viewer.id, rolls: 0 });
    await act({ action: 'roll' });
    await act({ action: 'hold', index: 0 });
    vi.advanceTimersByTime(5000);
    const scored = (await act({ action: 'score', category: 'choice' })).game!;
    expect(scored.lastScore).toMatchObject({ by: viewer.id, for: friend });
    expect(scored.seats[1]!.card.choice).toBe(scored.lastScore!.score);
    await expect(act({ action: 'takeover' })).rejects.toThrow('10분');
    for (const category of YACHT_CATEGORIES.filter(key => key !== 'choice')) {
      vi.advanceTimersByTime(5000);
      expect(read().game!.turnId).toBe(viewer.id);
      await act({ action: 'roll' });
      await act({ action: 'score', category });
    }
    vi.advanceTimersByTime(5000);
    const ended = read().game!;
    expect(ended.status).toBe('ended');
    expect(ended.seats.every(seat => Object.keys(seat.card).length === 12)).toBe(true);
    expect(table.score).toBe(yachtResults(ended).find(row => row.userId === viewer.id)!.points);
    await act({ action: 'start' });
    await act({ action: 'roll' });
    await act({ action: 'score', category: 'ones' });
    vi.advanceTimersByTime(5000);
    expect(read().game).toMatchObject({ round: 2, turnId: viewer.id });
    expect(table.ledger).toHaveLength(1);
  });

  it('keeps the admin preview separate and read-only', async () => {
    const table = previewYacht(viewer, true);
    await expect(table.mutate({ action: 'start', version: 0 })).rejects.toMatchObject({ status: 403 });
    expect(table.read()).toMatchObject({ yacht: { game: null } });
  });
});
