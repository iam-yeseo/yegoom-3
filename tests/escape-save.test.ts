import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { pack } from '../shared/case';
import type { EscapeAction, EscapeRequest, EscapeRun } from '../shared/escape';
import { useSave, type Save } from '../src/escape/save';
import { wiring } from '../worker/cases/101';
import { arcade } from './escape-player';

const game = arcade('101');
beforeAll(() => game.open());
afterAll(() => game.close());
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const finish: EscapeAction = { type: 'operate', station: 'N', moves: [] };
const initial: EscapeRun = { id: 'first', revision: 13, started: 1, finished: null, played: 96_000,
  name: '나', seed: 1, known: [...'AFCDEGHIJKLM'], hints: 0, tips: {} };

function gate() {
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  return { wait, release };
}

/** Use the real save hook, queue, clock and HTTP client. Control the visible seconds
 * independently of the Worker and of how long it takes to deliver each response. */
async function page(request: (action?: EscapeRequest) => Promise<Response>) {
  let now = 0, tick!: () => void, save!: Save;
  const doc = Object.assign(new EventTarget(), { hidden: false });
  const win = Object.assign(new EventTarget(), { setInterval: (fn: () => void) => { tick = fn; return 0; } });
  const data = new Map<string, string>();
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k), setItem: (k: string, v: string) => data.set(k, v), removeItem: (k: string) => data.delete(k) });
  vi.stubGlobal('fetch', (_url: string, init: RequestInit) => request(init.body ? JSON.parse(String(init.body)) : undefined));
  function Capture() {
    save = useSave(101, 'me', () => {});
    return null;
  }
  renderToStaticMarkup(createElement(Capture));
  await save.load();
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', doc);
  const stop = save.watch();
  return {
    save, stop, data,
    play(seconds: number) { for (let i = 0; i < seconds; i++) { now += 1_000; tick(); } },
    hide(hidden: boolean) {
      doc.hidden = hidden;
      doc.dispatchEvent(new Event('visibilitychange'));
      win.dispatchEvent(new Event(hidden ? 'pagehide' : 'pageshow'));
    },
  };
}

it.each([
  { device: 'another phone', first: 60, last: 25, advance: false },
  { device: 'a tab that advanced the story', first: 130, last: 40, advance: true },
])('credits the full D1 ranking time after returning from $device', async ({ first, last, advance }) => {
  const player = game.player('return-' + first);
  await player.send({ type: 'start' });
  await player.learn('AFCDEGHI');
  await player.show('si', 'boots');
  await player.send({ type: 'operate', station: 'K', moves: pack(wiring(player.run().seed)) });
  await player.send({ type: 'operate', station: 'L', moves: [6, 0] });
  await player.learn('M');
  const saved = gate(), reading = gate(), reply = gate();
  let reads = 0;
  const tab = await page(async action => {
    if (action) {
      const answer = await player.send(action);
      if (action.type === 'clock') saved.release();
      return Response.json(answer);
    }
    const answer = await player.read();
    if (++reads === 2) { reading.release(); await reply.wait; }
    return Response.json(answer);
  });
  tab.play(first); player.wait(first * 1_000);
  tab.hide(true);
  await saved.wait;
  expect(player.run().played).toBe(first * 1_000);

  // B takes over while A is hidden. Only the second scenario shares browser storage.
  player.wait(90_000);
  const played = (first + 90) * 1_000;
  if (advance) {
    await player.send({ type: 'operate', station: 'Q', moves: [], total: played - 80_000 });
    tab.data.set('escape.clock.me.101.' + player.run().id, JSON.stringify([player.run().revision, played]));
  }
  await player.send({ type: 'clock', total: played });
  tab.hide(false);
  await reading.wait;
  tab.play(last); player.wait(last * 1_000);
  const result = tab.save.wait(finish);
  tab.play(6); player.wait(6_000);
  reply.release();
  const answer = await result;
  tab.stop();
  expect(reads).toBe(2); // pageshow and visibilitychange describe a single return
  expect(answer?.best?.ms).toBe(played + last * 1_000);
  expect((await player.read()).best?.ms).toBe(played + last * 1_000);
});

it('timestamps the final answer before a six-second checkpoint delay and resumes after rejection', async () => {
  const sent = gate(), reply = gate(), requests: EscapeRequest[] = [];
  let run = initial;
  const tab = await page(async action => {
    if (action) {
      requests.push(action);
      if (action.type === 'clock') { sent.release(); await reply.wait; }
      else if (requests.length === 2) return Response.json({ error: { message: '다시 시도' } }, { status: 422 });
      run = { ...run, played: action.total, finished: action.type === 'clock' ? null : 200_000 };
    }
    return Response.json({ run });
  });
  tab.play(3); tab.hide(true);
  await sent.wait;
  tab.play(1); tab.hide(false); tab.play(2);
  const result = tab.save.wait(finish);
  tab.play(6); reply.release();
  expect(await result).toBeUndefined();
  tab.play(1);
  await tab.save.wait(finish);
  tab.stop();
  expect(requests.map(a => [a.type, a.total])).toEqual([['clock', 99_000], ['operate', 101_000], ['operate', 108_000]]);
});

it.each([null, { ...initial, id: 'restart' }, { ...initial, finished: 200_000 }])(
  'discards queued input if the original attempt is gone on return (%#)', async other => {
    let run: EscapeRun | null = initial;
    const posted: EscapeRequest[] = [];
    const tab = await page(async action => {
      if (action) posted.push(action);
      return Response.json({ run });
    });
    tab.hide(true); run = other; tab.hide(false);
    tab.play(2);
    expect(await tab.save.wait(finish)).toBeUndefined();
    tab.stop();
    expect(posted).toEqual([]);
    expect((await tab.save.load())?.run).toEqual(other);
  });

it('keeps the original return instant on retry and does not send an answer after a failed refresh', async () => {
  let reads = 0;
  const posted: EscapeRequest[] = [];
  const tab = await page(async action => {
    if (action) {
      posted.push(action);
      return Response.json({ run: { ...initial, played: action.total, finished: 200_000 } });
    }
    if (++reads === 2) throw new Error('offline');
    return Response.json({ run: { ...initial, played: reads === 1 ? 96_000 : 150_000 } });
  });
  tab.hide(true); tab.hide(false); tab.play(2);
  expect(await tab.save.wait(finish)).toBeUndefined();
  await tab.save.load();
  tab.play(3);
  await tab.save.wait(finish);
  tab.stop();
  expect(posted.map(a => a.total)).toEqual([155_000]);
});
