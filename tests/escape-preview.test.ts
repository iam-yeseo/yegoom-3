import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import { advance, loadSaves } from '../scripts/escape-preview/saves';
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
  const saves = loadSaves();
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
