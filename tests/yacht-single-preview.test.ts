import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CatchmindPlayer } from '../shared/types';
import { YACHT_CATEGORIES, yachtTotals, type YachtInput } from '../shared/yacht';
import { previewYacht } from '../src/yacht-preview';
import { previewSingleYacht } from '../src/yacht-single-preview';

const player = (id: string): CatchmindPlayer => ({ id, username: id, displayName: id, character: 'bunny', photoVersion: null });
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe('야추다이스 싱글 미리보기', () => {
  it('pays once on the first valid roll of each KST day, even when resuming a game', async () => {
    vi.useFakeTimers().setSystemTime(new Date('2026-12-17T14:59:59Z'));
    const viewer = player('midnight');
    const table = previewSingleYacht(viewer, false);
    expect(table.read().yacht.single).toMatchObject({ best: null, rewardDate: null });
    await expect(table.mutate({ action: 'roll', version: 0 })).rejects.toMatchObject({ status: 409 });
    expect(table.ledger).toHaveLength(0);
    const start: YachtInput = { action: 'start', version: 0 };
    const first = table.mutate(start);
    await expect(table.mutate(start)).rejects.toMatchObject({ code: 'CHANGED' });
    const { yacht } = await first;
    expect(yacht.game).toMatchObject({ seats: [{ player: viewer }], rolls: 1, controllerId: viewer.id });
    expect(yacht.game!.dice).toHaveLength(5);
    expect(yacht.single?.rewardDate).toBe('2026-12-17');
    expect(table.ledger).toMatchObject([{ currency: 'gold', amount: 100, reason: '야추다이스 싱글 첫 플레이' }]);
    await expect(table.mutate({ ...start, version: 1 })).rejects.toMatchObject({ code: 'GAME_ACTIVE' });
    await expect(table.mutate({ action: 'takeover', version: 1 })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await table.mutate({ action: 'roll', version: 1 });

    vi.advanceTimersByTime(1000);
    const resumed = previewSingleYacht(viewer, false);
    expect(resumed.read(2).yacht.game).toMatchObject({ id: yacht.game!.id, rolls: 2 });
    await resumed.mutate({ action: 'hold', index: 0, version: 2 });
    await resumed.mutate({ action: 'score', category: 'choice', version: 3 });
    await expect(resumed.mutate({ action: 'roll', version: 3 })).rejects.toMatchObject({ code: 'CHANGED' });
    expect(resumed.ledger).toHaveLength(1);
    const rolled = await resumed.mutate({ action: 'roll', version: 4 });
    expect(rolled.yacht.single?.rewardDate).toBe('2026-12-18');
    await resumed.mutate({ action: 'roll', version: 5 });
    expect(resumed.ledger.map(row => row.amount)).toEqual([100, 100]);
    expect(resumed.ledger[0].id).not.toBe(resumed.ledger[1].id);
  });

  it('starts an unfinished card over without touching the best, and only in solo play', async () => {
    vi.useFakeTimers().setSystemTime(new Date('2026-12-18T03:00:00Z'));
    const viewer = player('restart');
    const table = previewSingleYacht(viewer, false);
    await expect(table.mutate({ action: 'restart', version: 0 })).rejects.toMatchObject({ code: 'CHANGED' });
    const { yacht: first } = await table.mutate({ action: 'start', version: 0 });
    const { yacht: scored } = await table.mutate({ action: 'score', category: 'choice', version: first.version });
    const { yacht: fresh } = await table.mutate({ action: 'restart', version: scored.version });
    expect(fresh.game!.id).not.toBe(first.game!.id);
    expect(fresh.game).toMatchObject({ status: 'playing', round: 1, rolls: 1 });
    expect(fresh.game!.seats[0]!.card).toEqual({});
    expect(fresh.single?.best).toBeNull();
    expect(table.ledger).toHaveLength(1);
    const together = previewYacht(player('restart-together'), false);
    await expect(together.mutate({ action: 'restart', version: 0 })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('updates a personal best on completed cards only and allows unlimited replays without rank points', async () => {
    vi.useFakeTimers();
    const viewer = { ...player('best'), username: 'yeseo' };
    const table = previewSingleYacht(viewer, false);
    const leaders = () => table.read().yacht.single!.leaders!;
    const mine = () => leaders().filter(row => row.player.id === viewer.id);
    expect(leaders().map(row => row.player.username)).toEqual(['siwon', 'min']);
    const random = vi.spyOn(Math, 'random');
    async function finish(die: number) {
      random.mockReturnValue((die - 1) / 6);
      const previous = table.read().yacht;
      let { yacht } = await table.mutate({ action: 'start', version: previous.version });
      for (const category of YACHT_CATEGORIES) {
        if (!yacht.game!.rolls) ({ yacht } = await table.mutate({ action: 'roll', version: yacht.version }));
        expect(yacht.single?.best).toBe(previous.single?.best);
        expect(yacht.single?.leaders).toEqual(previous.single?.leaders);
        ({ yacht } = await table.mutate({ action: 'score', category, version: yacht.version }));
      }
      expect(yacht.game!.status).toBe('ended');
      return yachtTotals(yacht.game!.seats[0].card).total;
    }
    const first = await finish(1);
    expect(table.read().yacht.single?.best).toBe(first);
    expect(mine()).toEqual([{ player: viewer, best: first, rank: 3 }]);
    const high = await finish(6);
    expect(high).toBeGreaterThan(first);
    expect(table.read().yacht.single?.best).toBe(high);
    expect(mine()).toEqual([{ player: viewer, best: high, rank: 2 }]);
    await finish(1);
    expect(table.read().yacht.single?.best).toBe(high);
    expect(mine()).toEqual([{ player: viewer, best: high, rank: 2 }]);
    const admin = previewSingleYacht(viewer, true);
    expect(admin.read().yacht.single?.leaders?.map(row => row.player.id)).toEqual(['siwon', 'min']);
    expect(table.score).toBe(0);
    expect(table.ledger).toMatchObject([{ currency: 'gold', amount: 100 }]);
  });

  it('excludes matching friend ids and usernames from simulated records', () => {
    const viewer = { ...player('min'), username: 'siwon' };
    const leaders = previewSingleYacht(viewer, false).read().yacht.single!.leaders!;
    expect(leaders).toHaveLength(2);
    expect(leaders.some(row => row.player.id === viewer.id || row.player.username === viewer.username)).toBe(false);
  });

  it('isolates players, multiplayer and read-only admins, and leaves invalid moves uncommitted', async () => {
    const viewer = player('solo');
    const table = previewSingleYacht(viewer, false);
    const { yacht } = await table.mutate({ action: 'start', version: 0 });
    await expect(table.mutate({ action: 'hold', index: 5, version: 1 })).rejects.toMatchObject({ code: 'INVALID_MOVE' });
    const admin = previewSingleYacht(viewer, true, false);
    expect(admin.read().yacht).toMatchObject({ enabled: false, players: [], game: null, single: { best: null, rewardDate: null } });
    await expect(admin.mutate({ action: 'start', version: 0 })).rejects.toMatchObject({ status: 403 });
    expect(admin.ledger).toHaveLength(0);
    expect(previewSingleYacht(player('other'), false).read().yacht).toMatchObject({ game: null, single: { rewardDate: null } });
    expect(previewYacht(viewer, false).read()).toMatchObject({ yacht: { game: null, version: 0 } });
    expect(previewSingleYacht(viewer, false).read().yacht).toEqual(yacht);
  });
});
