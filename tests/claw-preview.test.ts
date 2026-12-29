import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CLAW_RULES } from '../shared/balance';
import type { AdminClawConfig } from '../shared/admin';
import * as boards from '../shared/claw-board';
import * as physics from '../shared/claw-physics';
import { createClawPreview, previewClawSummary } from '../src/claw-preview';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-11-02T08:59:59+09:00'));
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('offline admin claw preview', () => {
  it('clears and regenerates without rewards or coins while preserving cooldown and receipt identity', () => {
    vi.spyOn(boards, 'newBoard').mockReturnValueOnce([{ id: '1-1', type: 1, x: .5, y: .8, radius: 32, angle: 0 }]);
    const preview = createClawPreview({ admin: true });
    const state = preview.read();
    expect(state).toMatchObject({ isAdmin: true, coins: 0 });
    const input = { requestId: 'admin-preview-clear-play', version: state.version, x: .5, forceStrong: true };
    const played = preview.play(input);
    expect(played.result).toMatchObject({ caught: true, cleared: true, points: 0, gold: 0, clearBonus: 0, clearGold: 0 });
    expect(preview.collection).toEqual({ counts: {}, first: {} });
    expect(played.result).not.toHaveProperty('before');
    expect(played.generation).toBe(2); expect(played.board).toHaveLength(30);
    expect(preview.play(input)).toMatchObject({ replayed: true, result: played.result });
    expect(() => preview.play({ ...input, forceStrong: false })).toThrow('다른 플레이');
    expect(() => preview.play({ requestId: 'admin-preview-too-soon', version: played.version, x: .05 })).toThrow('아직 움직이고');
    expect(() => preview.buy({ requestId: 'admin-preview-no-purchase', quantity: 3 }, 1000)).toThrow('운영자');
    let version = played.version;
    for (let index = 0; index < 7; index++) {
      vi.advanceTimersByTime(CLAW_RULES.playDurationMs);
      version = preview.play({ requestId: `admin-preview-free-${index}`, version, x: .05 }).version;
    }
    expect(preview.read().coins).toBe(0);
    expect(preview.gold).toBe(0); expect(preview.score).toBe(0); expect(preview.ledger).toEqual([]);
  });

  it('uses the current local config for the next play while retaining already computed results', () => {
    let config: AdminClawConfig = { payoutEvery: 50, weakPickup: .05, weakCarry: .05 };
    const preview = createClawPreview({ admin: true, getConfig: () => config });
    const input = { requestId: 'admin-preview-config-first', version: preview.read().version, x: .05 };
    const first = preview.play(input);
    expect(first.result!.grip.strong).toBe(false);
    config = { payoutEvery: 1, weakPickup: 1, weakCarry: 1 };
    expect(preview.play(input).result).toEqual(first.result);
    vi.advanceTimersByTime(CLAW_RULES.playDurationMs);
    const next = preview.play({ ...input, requestId: 'admin-preview-config-next', version: first.version });
    expect(next.result!.grip).toEqual({ strong: true, pickup: 1, carry: 1 });
    expect(preview.ledger).toEqual([]);
    const player = createClawPreview();
    expect(() => player.play({ requestId: 'player-preview-forged-force', version: 0, x: .05, forceStrong: true })).toThrow('운영자');
  });
});

describe('offline claw preview', () => {
  it('counts every prize once across multi-catches, retries and visits to the display', () => {
    const preview = createClawPreview();
    const board = preview.read().board;
    const prizes = [3, 9, 3].map((type, i) => ({ ...board[i], type }));
    vi.spyOn(physics, 'simulateAttempt').mockReturnValueOnce({
      prizes, target: prizes[0], bottom: 320, quality: 1, released: null, reason: 'caught',
      board: board.slice(3), frames: null,
    });
    const input = { requestId: 'preview-display-multi-win', x: .5, version: 0 };
    expect(preview.collection.counts).toEqual({});
    expect(preview.play(input).result!.before).toEqual({ 3: 0, 9: 0 });
    vi.advanceTimersByTime(CLAW_RULES.playDurationMs);
    preview.play(input);
    // When they were first caught, and not when the receipt was read again.
    const at = '2026-11-01T23:59:59.000Z';
    expect(preview.collection).toEqual({ counts: { 3: 2, 9: 1 }, first: { 3: at, 9: at } });
    preview.collection.counts[3] = 15;
    expect(preview.collection.counts[3]).toBe(2);
    expect(createClawPreview().collection.counts).toEqual({});
  });

  it('reads the home wallet without creating a physical board', () => {
    const create = vi.spyOn(boards, 'newBoard');
    const preview = createClawPreview();
    expect(previewClawSummary()).toMatchObject({ coins: 3 });
    expect(preview.summary()).toEqual(previewClawSummary());
    expect(create).not.toHaveBeenCalled();
    expect(preview.read().board).toHaveLength(30);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('adds each pack at its price, takes one play a time and gives nothing for waiting', () => {
    const preview = createClawPreview();
    let state = preview.read(); let coins = state.coins;
    for (const { plays, gold } of CLAW_RULES.packs) {
      state = preview.buy({ requestId: `preview-buy-a-pack-of-${plays}`, quantity: plays }, gold);
      expect(state).toMatchObject({ coins: coins += plays, purchase: { quantity: plays, cost: gold } });
    }
    expect(preview.gold).toBe(-6000);
    vi.setSystemTime(new Date('2026-11-03T09:00:00+09:00'));
    expect(preview.read().coins).toBe(coins);
    while (coins) {
      state = preview.play({ requestId: `preview-consume-coin-${coins}`, version: state.version, x: .05 });
      expect(state.coins).toBe(--coins);
      vi.advanceTimersByTime(CLAW_RULES.playDurationMs);
    }
    expect(() => preview.play({ requestId: 'preview-without-a-coin', version: state.version, x: .05 })).toThrow('남은 횟수가 없어요');
    expect(preview.score).toBe(0);
  });

  it('replays purchases without charging twice and refuses what is not a pack', () => {
    const preview = createClawPreview();
    const input = { requestId: 'preview-coins-purchase', quantity: 3 };
    expect(() => preview.buy(input, 999)).toThrow('골드가 부족');
    expect(() => preview.buy({ ...input, quantity: 1 }, 9999)).toThrow('횟수를 확인');
    expect(preview.gold).toBe(0);
    expect(preview.buy(input, 1000)).toMatchObject({ coins: 6, replayed: false });
    expect(preview.buy(input, 0)).toMatchObject({ coins: 6, replayed: true });
    expect(() => preview.buy({ ...input, quantity: 6 }, 2000)).toThrow('다른 구매');
    expect(preview.gold).toBe(-1000);
    expect(preview.ledger).toHaveLength(1);
  });

  it('replays the same physical result and reward once while enforcing version and cooldown', () => {
    let draw = 0;
    vi.spyOn(globalThis.crypto, 'getRandomValues').mockImplementation(((array: Uint32Array) => {
      array[0] = draw++ === 0 ? 1792405195 : 0;
      return array;
    }) as typeof crypto.getRandomValues);
    const simulate = vi.spyOn(physics, 'simulateAttempt');
    const preview = createClawPreview();
    const before = preview.read();
    const input = { requestId: 'preview-idempotent-play', version: before.version, x: .5 };
    const response = preview.play(input);
    expect(response.result).toMatchObject({ caught: true, points: 1, gold: 10, clearBonus: 0, clearGold: 0 });
    const result = response.result!;
    const replay = physics.simulateAttempt(before.board, { x: result.x, stop: result.stop, ...result.grip });
    expect(replay.board).toEqual(response.board);
    expect(replay.prizes).toEqual(result.prizes);
    const calls = simulate.mock.calls.length;
    expect(preview.play({ ...input, stop: null })).toMatchObject({ replayed: true, result });
    expect(simulate).toHaveBeenCalledTimes(calls);
    expect(() => preview.play({ ...input, x: .6 })).toThrow('다른 플레이');
    expect(() => preview.play({ ...input, requestId: 'preview-stale-version' })).toThrow('기계 상태가 바뀌');
    expect(() => preview.play({ ...input, requestId: 'preview-too-soon-play', version: response.version })).toThrow('아직 움직이고');
    expect(preview.gold).toBe(10);
    expect(preview.score).toBe(1);
    expect(preview.ledger).toHaveLength(2);
    result.prizes[0].type = 999;
    response.board.length = 0;
    expect(preview.play(input).result!.prizes[0].type).not.toBe(999);
    expect(preview.read().board).toHaveLength(29);
    expect(createClawPreview().summary()).toMatchObject({ coins: 3 });
  });
});
