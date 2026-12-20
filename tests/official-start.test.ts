import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ARCADE_RULES, FREETHROW_RULES, SANTA_RULES } from '../shared/balance';
import type { OfficialStartInput } from '../shared/types';
import { ApiFailure } from '../src/api';
import { createOfficialStart } from '../src/official-start';
import { createArcadePreview } from '../src/arcade/preview';
import { createFreeThrowPreview } from '../src/freethrow/preview';
import { createSantaPreview } from '../src/santa/preview';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-01T09:30:00+09:00'));
  const items = new Map<string, string>();
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => items.set(key, value),
    removeItem: (key: string) => items.delete(key),
  });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const lost = () => new ApiFailure(0, 'response lost');
const curling = () => createOfficialStart('curling', 'min', ARCADE_RULES.curling.engine, false);

describe('official start receipts', () => {
  it.each(['curling', 'penalty', 'freethrow', 'santa'] as const)('recovers one lost %s response and never reopens a quit game', async game => {
    const source = game === 'freethrow' ? createFreeThrowPreview('min')
      : game === 'santa' ? createSantaPreview('min') : createArcadePreview(game, 'min');
    const engine = game === 'freethrow' ? FREETHROW_RULES.engine : game === 'santa' ? SANTA_RULES.engine : ARCADE_RULES[game].engine;
    const before = source.state();
    const attempts: OfficialStartInput[] = [];
    const result = await createOfficialStart(game, 'min', engine, false).confirm(before, async input => {
      attempts.push(input);
      const state = await source.start(input);
      if (attempts.length === 1) throw lost();
      return state;
    });
    expect(attempts).toEqual([attempts[0], attempts[0]]);
    expect(attempts[0]).toMatchObject({ expectedUserId: 'min', expectedSlot: before.slot, expectedEngine: engine });
    expect(result?.current).toMatchObject({ requestId: attempts[0]!.requestId, slot: before.slot, engine });
    const afterQuit = createOfficialStart(game, 'min', engine, false);
    expect(afterQuit.canRetry(source.state())).toBe(false);
    expect(await afterQuit.confirm(source.state(), source.start)).toBeNull();
  });

  it('keeps a start after two lost replies and retries only for the same owner, game, engine and slot', async () => {
    const source = createArcadePreview('curling', 'min');
    await expect(curling().confirm(source.state(), async input => { await source.start(input); throw lost(); })).rejects.toThrow('response lost');
    const saved = source.state();
    expect(saved.available).toBe(false);
    expect(curling().canRetry(saved)).toBe(true);
    expect(createOfficialStart('curling', 'another', ARCADE_RULES.curling.engine, false).canRetry(saved)).toBe(false);
    expect(createOfficialStart('penalty', 'min', ARCADE_RULES.penalty.engine, false).canRetry(saved)).toBe(false);
    expect(createOfficialStart('curling', 'min', 99, false).canRetry(saved)).toBe(false);
    expect(curling().canRetry({ ...saved, slot: saved.slot + 1, available: true })).toBe(false);
    const result = await curling().confirm(saved, source.start);
    expect(result?.current.id).toBe(saved.current!.id);
    expect(curling().canRetry(saved)).toBe(false);
  });

  it('recovers an earlier tab’s unacknowledged start in grace without spending the new slot', async () => {
    const source = createArcadePreview('curling', 'min');
    const before = source.state();
    const legacy = { requestId: crypto.randomUUID(), expectedUserId: 'min', expectedSlot: before.slot };
    sessionStorage.setItem('yegoom3:start:player:curling:min', JSON.stringify(legacy));
    const saved = await source.start({ ...legacy, expectedEngine: ARCADE_RULES.curling.engine });
    vi.setSystemTime(before.nextSlotAt + 1);
    const grace = source.state();
    expect(grace.available).toBe(true);
    expect(curling().canRetry(grace)).toBe(true);
    expect(curling().canRetry({ ...grace, serverNow: saved.current!.deadline })).toBe(false);
    expect((await curling().confirm(grace, source.start))?.current.id).toBe(saved.current!.id);
    expect(source.state().available).toBe(true);
    expect(curling().canRetry(grace)).toBe(false);
  });

  it('keeps the original id when the game is paused before a lost start can be checked', async () => {
    const source = createArcadePreview('curling', 'min');
    let calls = 0;
    await expect(curling().confirm(source.state(), async input => {
      if (++calls === 1) { await source.start(input); throw lost(); }
      throw new ApiFailure(409, 'paused', 'GAME_PAUSED');
    })).rejects.toMatchObject({ code: 'GAME_PAUSED' });
    const saved = source.state();
    expect(curling().canRetry(saved)).toBe(true);
    expect((await curling().confirm(saved, source.start))?.current.id).toBe(saved.current!.id);
  });

  it('keeps an unconfirmed receipt when the user navigates away or the account changes', async () => {
    const source = createArcadePreview('curling', 'min');
    const request = curling();
    const response = request.confirm(source.state(), source.start);
    request.cancel();
    expect(await response).toBeNull();
    const after = source.state();
    expect(curling().canRetry(after)).toBe(true);
    await expect(curling().confirm(after, async () => { throw new ApiFailure(409, 'changed', 'ACCOUNT_CHANGED'); })).rejects.toThrow('changed');
    expect(curling().canRetry(after)).toBe(true);
    await expect(curling().confirm(after, async () => { throw new ApiFailure(409, 'closed', 'SLOT_CHANGED'); })).rejects.toThrow('closed');
    expect(curling().canRetry(after)).toBe(false);
  });

  it.each([
    { requestId: 'a-different-request' }, { id: '' }, { engine: 0 }, { slot: 0 }, { completed: true }, { finished: true },
    { tries: [{ index: 0, made: false, kind: 'short' }] },
  ])('rejects an incompatible receipt %o', async override => {
    const source = createArcadePreview('curling', 'min');
    await expect(curling().confirm(source.state(), async input => {
      const state = await source.start(input);
      return { ...state, current: { ...state.current!, ...override } };
    })).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  });
});
