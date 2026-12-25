import { existsSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SUBWAY_MUSIC, type createSubwaySound as Create } from '../src/subway/sound';

// The audio context lasts as long as the page: each test opens a page of its own.
let createSubwaySound: typeof Create;
beforeEach(async () => { vi.resetModules(); ({ createSubwaySound } = await import('../src/subway/sound')); });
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
    expect(requests).not.toContain(SUBWAY_MUSIC.src);
    expect(existsSync('public' + SUBWAY_MUSIC.src)).toBe(true);
    expect(requests).toContain(underground ? '/subway/sfx/tunnel.mp3' : '/subway/sfx/surface.mp3');
    expect(requests).not.toContain(underground ? '/subway/sfx/surface.mp3' : '/subway/sfx/tunnel.mp3');
    for (const path of requests) expect(existsSync('public' + path), path).toBe(true);
  });

  it('respects the existing mute setting even at departure and during braking', () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'yegoom3:subway:muted' ? '1' : null });
    const sound = createSubwaySound(true);
    sound.activate();
    sound.start();
    sound.run(18, 1, 5);
    sound.notch(5, false);
    sound.dispose();
    expect(fetch).not.toHaveBeenCalled();
  });
});

// No decoded clips. The live drive must run independently of the MP3 files.
function stubAudio() {
  const node = { connect: vi.fn(), disconnect: vi.fn(), gain: { setTargetAtTime: vi.fn() } };
  const port = { postMessage: vi.fn(), close: vi.fn() };
  const opened = vi.fn(), suspend = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('document', { hidden: false, addEventListener: vi.fn() });
  const addModule = vi.fn().mockResolvedValue(undefined);
  const fallback = { connect: vi.fn(), disconnect: vi.fn(), onaudioprocess: null as ((e: AudioProcessingEvent) => void) | null };
  vi.stubGlobal('fetch', async () => new Response(null, { status: 404 }));
  vi.stubGlobal('window', { addEventListener: vi.fn(), AudioContext: class {
    constructor() { opened(); }
    audioWorklet = { addModule };
    sampleRate = 48000;
    currentTime = 0;
    createGain = () => node;
    createBiquadFilter = () => node;
    createScriptProcessor = () => fallback;
    resume = vi.fn().mockResolvedValue(undefined);
    suspend = suspend;
  } });
  vi.stubGlobal('AudioWorkletNode', class {
    port = port;
    connect = node.connect;
    disconnect = node.disconnect;
  });
  return { opened, addModule, port, node, suspend, fallback };
}

describe('subway drive in the game audio graph', () => {
  it('opens only on activation, forwards speed and fast handle changes, silences on pause, mute and dispose', async () => {
    vi.useFakeTimers();
    const { opened, addModule, port, node, suspend } = stubAudio();
    const sound = createSubwaySound();
    sound.run(18, 0, 2);
    expect(opened).not.toHaveBeenCalled();
    sound.activate();
    sound.run(18, 0, 2);
    await Promise.resolve();
    expect(addModule).toHaveBeenCalledWith(expect.stringContaining('igbt-worklet'));
    expect(port.postMessage).toHaveBeenLastCalledWith({ speed: 64.8, notch: 2 });
    // Same audio clock instant, still before the mechanical pressure rises.
    sound.run(18, 0, 7);
    expect(port.postMessage).toHaveBeenLastCalledWith({ speed: 64.8, notch: 7 });
    sound.quiet();
    expect(port.postMessage).toHaveBeenLastCalledWith({ speed: 0, notch: 0 });
    sound.run(16, 1, 8);
    sound.setMuted(true);
    sound.run(15, 1, 4);
    expect(port.postMessage).toHaveBeenLastCalledWith({ speed: 0, notch: 0 });
    sound.setMuted(false);
    sound.run(15, 1, 4);
    expect(port.postMessage).toHaveBeenLastCalledWith({ speed: 54, notch: 4 });
    expect(opened).toHaveBeenCalledOnce();
    sound.dispose();
    // The processor is told to end, and the shared context sleeps once the last sound has faded.
    expect(port.postMessage).toHaveBeenLastCalledWith(null);
    expect(port.close).toHaveBeenCalledOnce();
    expect(suspend).not.toHaveBeenCalled();
    vi.advanceTimersByTime(500);
    expect(node.disconnect).toHaveBeenCalled();
    expect(suspend).toHaveBeenCalledOnce();
    vi.useRealTimers();
  });

  it('discards a worklet that finished loading after the run was closed', async () => {
    const { port, fallback } = stubAudio();
    const sound = createSubwaySound();
    sound.activate();
    sound.run(16, 1, 5);
    sound.dispose();
    await Promise.resolve();
    expect(port.postMessage).not.toHaveBeenCalled();
    expect(fallback.connect).not.toHaveBeenCalled();
  });

  it('renders stereo samples locally even if the worklet cannot load', async () => {
    const { addModule, fallback } = stubAudio();
    addModule.mockRejectedValueOnce(new Error('unavailable'));
    const sound = createSubwaySound();
    sound.activate();
    sound.run(12, .5, 6);
    await Promise.resolve();
    await Promise.resolve();
    const channels = [new Float32Array(1024), new Float32Array(1024)];
    fallback.onaudioprocess!({ outputBuffer: { getChannelData: (i: number) => channels[i] } } as AudioProcessingEvent);
    for (const channel of channels) expect(channel.some(x => x !== 0)).toBe(true);
    sound.dispose();
    expect(fallback.onaudioprocess).toBeNull();
  });
});
