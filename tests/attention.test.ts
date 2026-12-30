import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const MINUTE = 60_000;
let win: EventTarget, doc: EventTarget & { hidden: boolean };
beforeEach(() => {
  vi.useFakeTimers();
  vi.resetModules();
  win = new EventTarget();
  doc = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', doc);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('polls at full pace while someone is here, slower after five minutes, slowest after thirty', async () => {
  const { pollEvery } = await import('../src/attention');
  const every = () => pollEvery(30_000, 2 * MINUTE, 5 * MINUTE);
  expect(every()).toBe(30_000);
  vi.advanceTimersByTime(5 * MINUTE - 1);
  expect(every()).toBe(30_000);
  vi.advanceTimersByTime(1);
  expect(every()).toBe(2 * MINUTE);
  vi.advanceTimersByTime(25 * MINUTE);
  expect(every()).toBe(5 * MINUTE);
  // A pace that is already slower than the idle one is never made faster.
  expect(pollEvery(10 * MINUTE, 2 * MINUTE, 5 * MINUTE)).toBe(10 * MINUTE);
  win.dispatchEvent(new Event('pointermove'));
  expect(every()).toBe(30_000);
});

it('tells the screen when the player is back, once, and not for a touch in the middle of playing', async () => {
  const { onReturn, pollEvery } = await import('../src/attention');
  const back = vi.fn(), stop = onReturn(back);
  win.dispatchEvent(new Event('keydown'));
  vi.advanceTimersByTime(4 * MINUTE);
  win.dispatchEvent(new Event('pointerdown'));
  expect(back).not.toHaveBeenCalled();
  vi.advanceTimersByTime(6 * MINUTE);
  win.dispatchEvent(new Event('touchstart'));
  win.dispatchEvent(new Event('touchstart'));
  expect(back).toHaveBeenCalledTimes(1);
  // Coming back to the tab counts; leaving it does not.
  vi.advanceTimersByTime(40 * MINUTE);
  doc.hidden = true; doc.dispatchEvent(new Event('visibilitychange'));
  expect(back).toHaveBeenCalledTimes(1);
  expect(pollEvery(3_000, 30_000, MINUTE)).toBe(MINUTE);
  doc.hidden = false; doc.dispatchEvent(new Event('visibilitychange'));
  expect(back).toHaveBeenCalledTimes(2);
  stop();
  vi.advanceTimersByTime(10 * MINUTE);
  win.dispatchEvent(new Event('wheel'));
  expect(back).toHaveBeenCalledTimes(2);
});
