import { afterEach, expect, it, vi } from 'vitest';
import { createClips } from '../src/audio/clips';

afterEach(() => { vi.unstubAllGlobals(); });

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
