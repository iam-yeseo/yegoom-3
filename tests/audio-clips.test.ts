import { afterEach, expect, it, vi } from 'vitest';
import { createClips } from '../src/audio/clips';
import * as context from '../src/audio/context';
import { createSantaSound } from '../src/santa/sound';

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('muting Santa cancels pending decodes and silences the scheduled laugh even after unmuting', async () => {
  vi.stubGlobal('fetch', async () => new Response());
  vi.stubGlobal('performance', { now: () => 0 });
  const start = vi.fn();
  const ctx = {
    currentTime: 0,
    decodeAudioData: (_bytes: ArrayBuffer, done: (value: object) => void) => done({}),
    createGain: () => ({ gain: {}, connect: vi.fn() }),
    createBufferSource: () => ({ playbackRate: {}, connect: (node: unknown) => node, start }),
  } as unknown as AudioContext;
  vi.spyOn(context, 'openAudio').mockImplementation(volume => ({
    ctx, audible: true, out: { gain: { value: volume } } as GainNode, close: vi.fn(),
  }));
  const sound = createSantaSound(false);
  const first = sound.activate()!;
  sound.start();
  sound.setMuted(true);
  sound.setMuted(false);
  await Promise.all([first.clips.ready('bells'), first.clips.ready('hohoho')]);
  expect(start).not.toHaveBeenCalled();

  const next = sound.activate()!;
  await Promise.all([next.clips.ready('bells'), next.clips.ready('hohoho')]);
  sound.start();
  expect(start.mock.calls).toEqual([[0], [.35]]);
  sound.setMuted(true);
  sound.setMuted(false);
  expect(next.audio.out.gain.value).toBe(0);
  expect(sound.activate()!.audio.out.gain.value).toBeGreaterThan(0);
  sound.dispose();
});

it('retries a failed preload once on demand, then limits retries per clip until it recovers', async () => {
  let now = 0;
  vi.stubGlobal('performance', { now: () => now });
  const fetch = vi.fn(async () => new Response()).mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline'));
  vi.stubGlobal('fetch', fetch);
  const decoded = {};
  const ctx = { decodeAudioData: (_bytes: ArrayBuffer, done: (value: object) => void) => done(decoded) } as unknown as BaseAudioContext;
  const bank = createClips({ roll: { src: 'roll.mp3', gain: 1 }, hold: { src: 'hold.mp3', gain: 1 } }, { eager: false });
  const load = (name = 'roll') => { bank.load(ctx, [name]); return bank.ready(name); };

  expect(await load()).toBeNull();
  expect(await load()).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(2);
  now = 1000;
  expect(await load()).toBeNull();
  expect(await load('hold')).toBe(decoded);
  expect(fetch).toHaveBeenCalledTimes(3);
  now = 2000;
  const pending = load();
  expect(load()).toBe(pending);
  expect(await pending).toBe(decoded);
  expect(await load()).toBe(decoded);
  expect(fetch).toHaveBeenCalledTimes(4);
});
