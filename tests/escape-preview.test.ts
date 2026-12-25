import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import { advance, createPreview, KEY, loadSaves, openPreview } from '../scripts/escape-preview/saves';
import { score, type EscapeRun } from '../shared/escape';
import { Clock } from '../src/escape/clock';
import { Timer } from '../src/escape/Timer';

const older = { id: 'run', revision: 1, started: 1_000, finished: null, name: '나', seed: 1, hints: 1, known: [], tips: {} };
afterEach(() => vi.unstubAllGlobals());

it('can display a legacy standalone save before any new action, keeping its hints and best time', () => {
  const best = { ms: 123_000, hints: 1 };
  vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'escape.preview.2' ? JSON.stringify({
    101: { run: older, best },
    102: { run: { ...older, finished: 94_000 }, best },
    103: { run: { ...older, played: 52_000 }, best: null },
  }) : null });
  const saves = loadSaves()!;
  expect(saves[101]).toEqual({ run: { ...older, played: 0 }, best });
  expect(score(saves[101]!.run!)).toBe(30_000);
  expect(score(saves[102]!.run!)).toBe(best.ms);
  expect(saves[103]!.run!.played).toBe(52_000);
});

it('does not count a standalone clock update twice on the next action', () => {
  const first = { ...older, played: 3_000 };
  const { run } = advance(101, first, { type: 'clock', total: 5_000, active: 2_000 }, 6_000);
  expect(run).toEqual({ ...first, played: 5_000 });
  expect(advance(101, run, { type: 'clock', total: 4_000 }, 7_000).run).toEqual(run);
  const action = { type: 'operate', station: 'A', moves: [], total: 6_000, active: 3_000 };
  expect(advance(101, run, action, 7_000).run).toMatchObject({ played: 6_000, revision: 2, known: ['A'] });
});

it('shows only the final record during the ending dialogue', () => {
  const clock = new Clock('timer');
  const delta = vi.spyOn(clock, 'time').mockReturnValue(5_000);
  const render = (run: EscapeRun) => renderToStaticMarkup(createElement(Timer, { run, clock }));
  const playing = { ...older, played: 92_100 };
  expect(render(playing)).toContain('02:07');
  delta.mockClear();
  expect(render({ ...playing, finished: 93_100 })).toContain('02:02');
  expect(delta).not.toHaveBeenCalled();
});

const start = { type: 'start', id: null, revision: 0, active: 0, total: 0 } as const;
const at = ({ id, revision }: EscapeRun, total: number) => ({ id, revision, active: 0, total });

function sharedStorage(initial: string | null = null) {
  const storage = {
    getItem: vi.fn((key: string) => key === KEY ? initial : null),
    setItem: vi.fn((key: string, value: string) => { if (key === KEY) initial = value; }),
  };
  vi.stubGlobal('localStorage', storage);
  return storage;
}

it('rejects a hidden tab’s clock, action and restart after a hint in another tab', () => {
  const storage = sharedStorage();
  const a = createPreview(), b = createPreview();
  const first = a(101, start).run!;
  const hinted = b(101, { type: 'advice', station: 'next', ...at(first, 1_000) }).run!;
  expect(hinted).toMatchObject({ hints: 1, revision: 2 });
  storage.setItem.mockClear();
  const stale = at(first, 9_000);
  expect(() => a(101, { type: 'clock', ...stale })).toThrow(expect.objectContaining({ code: 'STALE_RUN' }));
  expect(() => a(101, { type: 'operate', station: 'A', moves: [], ...stale })).toThrow();
  expect(() => a(101, { type: 'start', ...stale })).toThrow();
  expect(storage.setItem).not.toHaveBeenCalled();
  expect(a(101).run).toEqual(hinted);
});

it('rejects the old run id even when the restarted run has the same revision', () => {
  sharedStorage();
  const a = createPreview(), b = createPreview();
  const first = a(101, start).run!;
  expect(() => b(101, start)).toThrow();
  const restarted = b(101, { type: 'start', ...at(first, 0) }).run!;
  expect(restarted.id).not.toBe(first.id);
  expect(restarted.revision).toBe(first.revision);
  expect(() => a(101, { type: 'clock', ...at(first, 1_000) })).toThrow();
  expect(a(101).run).toEqual(restarted);
});

it('saves only a newer time, preserving the latest best and other episodes', () => {
  const storage = sharedStorage();
  const a = createPreview(), b = createPreview();
  const first = a(101, start).run!;
  const other = b(102, start).run!;
  const advanced = b(102, { type: 'operate', station: 'A', moves: [], ...at(other, 1_000) }).run!;
  const best = { ms: 123_000, hints: 1 };
  const saved = loadSaves()!;
  saved[101]!.best = best;
  storage.setItem(KEY, JSON.stringify(saved));
  a(101, { type: 'clock', ...at(first, 11_000) });
  b(101, { type: 'clock', ...at(first, 9_000) });
  expect(loadSaves()).toEqual({
    101: { run: { ...first, played: 11_000 }, best },
    102: { run: advanced, best: null },
  });
});

it('keeps the last good snapshot in memory after a read fails and never overwrites shared data', () => {
  const storage = sharedStorage();
  const a = createPreview(), b = createPreview();
  const first = a(101, start).run!;
  const hinted = b(101, { type: 'advice', station: 'next', ...at(first, 1_000) }).run!;
  storage.getItem.mockImplementationOnce(() => { throw new Error('blocked'); });
  a(101, { type: 'clock', ...at(first, 2_000) });
  expect(a(101).run?.played).toBe(2_000);
  a(102, start);
  expect(loadSaves()).toEqual({ 101: { run: hinted, best: null } });
});

it.each(['missing', 'unreadable', 'quota'])('allows this visit to continue with %s storage', reason => {
  const storage = sharedStorage('{bad json');
  if (reason === 'missing') vi.stubGlobal('localStorage', undefined);
  if (reason === 'quota') {
    storage.getItem.mockReturnValue(null);
    storage.setItem.mockImplementation(() => { throw new Error('quota'); });
  }
  const tab = createPreview();
  const first = tab(101, start).run!;
  tab(101, { type: 'operate', station: 'A', moves: [], ...at(first, 1_000) });
  expect(tab(101).run).toMatchObject({ known: ['A'], revision: 2, played: 1_000 });
  expect(storage.setItem).toHaveBeenCalledTimes(reason === 'quota' ? 1 : 0);
});

it('plays in memory when a sandbox blocks both IndexedDB and localStorage', async () => {
  vi.stubGlobal('window', { get indexedDB() { throw new DOMException('Denied', 'SecurityError'); } });
  vi.stubGlobal('localStorage', undefined);
  const tab = openPreview();
  const first = await tab(101, start);
  expect((await tab(101)).run).toEqual(first.run);
});
