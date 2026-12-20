import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { pendingStart } from '../src/arcade/pending-start';

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key),
  });
});
afterEach(() => vi.unstubAllGlobals());

it.each(['freethrow', 'santa', 'subway', 'curling', 'penalty'])('%s recovers only its unacknowledged start after a reload', game => {
  const state = { slot: 123, current: null };
  const { attempt: first, retrying } = pendingStart(game, 'playerA', false).begin(state);
  expect(retrying).toBe(false);
  const open = { ...state, current: { requestId: first.requestId, slot: state.slot, completed: false, finished: false } };
  const recovered = pendingStart(game, 'playerA', false);
  expect(recovered.recoverable(open)).toBe(true);
  expect(recovered.begin(state)).toEqual({ attempt: first, retrying: true }); // same slot, still no server receipt
  expect(recovered.begin(open)).toEqual({ attempt: first, retrying: true });
  expect(pendingStart(game, 'playerB', false).recoverable(open)).toBe(false);
  expect(pendingStart(game, 'playerA', true).recoverable(open)).toBe(false);
  expect(recovered.recoverable({ ...open, current: { ...open.current, requestId: 'another-device' } })).toBe(false);
  expect(recovered.recoverable({ ...open, current: { ...open.current, finished: true } })).toBe(false);
  expect(recovered.begin({ ...open, slot: 124 })).toEqual({ attempt: first, retrying: true }); // the previous slot's grace
  recovered.clear(first.requestId);
  expect(pendingStart(game, 'playerA', false).recoverable(open)).toBe(false);
  expect(recovered.begin({ slot: 124, current: null })).toMatchObject({ attempt: { expectedSlot: 124, expectedUserId: 'playerA' }, retrying: false });
});
