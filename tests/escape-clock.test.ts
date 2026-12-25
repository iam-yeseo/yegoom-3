import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { EscapeRun } from '../shared/escape';
import { Clock } from '../src/escape/clock';

const run: EscapeRun = { id: 'first', revision: 1, started: 100_000, finished: null, played: 0, hints: 0, seed: 1, name: 'guest', known: [], tips: {} };
const data = new Map<string, string>();
beforeEach(() => {
  data.clear();
  vi.useFakeTimers();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => data.delete(key),
  });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

/** A separate document per tab, sharing only local storage and the passage of time. */
function tab(initial = run) {
  const doc = Object.assign(new EventTarget(), { hidden: false });
  const win = Object.assign(new EventTarget(), { setInterval });
  const clock = new Clock('game'), flush = vi.fn();
  const open = () => { vi.stubGlobal('document', doc); vi.stubGlobal('window', win); };
  open();
  clock.saved(initial);
  const stop = clock.watch(flush);
  const hide = (hidden: boolean) => {
    open();
    doc.hidden = hidden;
    doc.dispatchEvent(new Event('visibilitychange'));
  };
  return { clock, flush, hide, win, stop: () => { open(); stop(); } };
}

it('retains uncredited time through fast replies and a reload, and isolates a restart', () => {
  const { clock, stop } = tab();
  vi.advanceTimersByTime(4_800);
  clock.saved({ ...run, revision: 2, played: 3_000 });
  expect(clock.time()).toBe(1_800);
  vi.advanceTimersByTime(300);
  const partial = { ...run, revision: 3, played: 3_300 };
  clock.saved(partial);
  expect(clock.time()).toBe(1_800);
  stop();
  const next = tab(partial);
  expect(next.clock.time()).toBe(1_800);
  next.clock.saved({ ...partial, played: 5_100 });
  expect(next.clock.time()).toBe(0);
  vi.advanceTimersByTime(700);
  next.clock.saved({ ...run, id: 'new' });
  expect(next.clock.time()).toBe(0);
  next.stop();
});

it('a hidden tab cannot replace a later total or revision, and picks up the total on resume', () => {
  const a = tab();
  vi.advanceTimersByTime(1_754);
  a.hide(true);
  expect(a.flush).toHaveBeenCalledOnce();
  const b = tab();
  vi.advanceTimersByTime(7_446);
  b.stop();
  vi.advanceTimersByTime(2_000);
  expect(a.clock.time()).toBe(1_754);
  a.hide(false);
  expect(a.clock.time()).toBe(9_200);
  const advanced = { ...run, revision: 2, played: 9_200 };
  const c = tab(advanced);
  vi.advanceTimersByTime(1_000);
  c.stop();
  vi.advanceTimersByTime(5_000);
  a.stop();
  const reload = tab(advanced);
  expect(reload.clock.time()).toBe(1_000);
  reload.stop();
});

it('flushes on page hide and exit, never for time away or after the finish', () => {
  const a = tab();
  vi.advanceTimersByTime(13_000);
  a.clock.saved({ ...run, revision: 2, played: 13_000 });
  vi.advanceTimersByTime(90_000);
  a.win.dispatchEvent(new Event('pagehide'));
  a.hide(true);
  vi.advanceTimersByTime(60_000);
  expect(a.flush).toHaveBeenCalledOnce();
  expect(a.clock.time()).toBe(90_000);
  a.hide(false);
  vi.advanceTimersByTime(500);
  a.stop();
  expect(a.flush).toHaveBeenCalledTimes(2);
  expect(a.clock.time()).toBe(90_500);
  const b = tab({ ...run, revision: 2, played: 103_500 });
  expect(b.clock.time()).toBe(0);
  vi.advanceTimersByTime(1_500);
  b.clock.saved({ ...run, revision: 3, played: 105_000, finished: 265_000 });
  b.stop();
  expect(b.flush).not.toHaveBeenCalled();
});

it('converts an older local delta once, even after a clock-only save at the same revision', () => {
  data.set('game', JSON.stringify(['first.1', 650]));
  const a = tab({ ...run, played: 500 });
  expect(a.clock.time()).toBe(650);
  a.stop();
  const b = tab({ ...run, played: 1_150 });
  expect(b.clock.time()).toBe(0);
  b.stop();
});

it('keeps play after sending an action if the page closes before the reply arrives', () => {
  const first = tab();
  vi.advanceTimersByTime(3_000);
  const sent = first.clock.time();
  vi.advanceTimersByTime(5_000);
  first.stop();
  // The save succeeded, but the in-flight response and queued checkpoint never reached this tab.
  const reopened = tab({ ...run, revision: 2, played: sent });
  expect(reopened.clock.time()).toBe(5_000);
  reopened.stop();
  const fresh = tab({ ...run, id: 'another' });
  expect(fresh.clock.time()).toBe(0);
  fresh.stop();
});
