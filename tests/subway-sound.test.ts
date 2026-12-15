import { existsSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSubwaySound } from '../src/subway/sound';

afterEach(() => vi.unstubAllGlobals());

describe('subway audio', () => {
  it.each([false, true])('prefetches just the current track (underground=%s)', underground => {
    const requests: string[] = [];
    vi.stubGlobal('fetch', async (src: string) => {
      requests.push(src);
      return new Response();
    });
    const sound = createSubwaySound(underground);
    sound.dispose();
    expect(requests).toContain('/subway/sfx/brake.mp3');
    expect(requests).toContain('/subway/sfx/music.mp3');
    expect(requests).toContain(underground ? '/subway/sfx/tunnel.mp3' : '/subway/sfx/surface.mp3');
    expect(requests).not.toContain(underground ? '/subway/sfx/surface.mp3' : '/subway/sfx/tunnel.mp3');
    for (const path of requests) expect(existsSync('public' + path), path).toBe(true);
  });

  it('respects the existing mute setting even at departure and during braking', () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'yegoom3:subway:muted' ? '1' : null });
    const sound = createSubwaySound(true);
    expect(sound.muted).toBe(true);
    sound.start();
    sound.run(18, 1);
    sound.notch(5, false);
    sound.dispose();
    expect(fetch).not.toHaveBeenCalled();
  });
});
