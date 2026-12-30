// Game sound clips (docs/sound-sources.md) for the games'
// Web Audio graphs. The games share one audio context (context.ts) and keep
// their own mute switch; this only fetches, decodes and plays the files.

/** A recorded clip: where it is served and how loud it plays (the files are
 * peak-normalised, not loudness-matched). `loop` marks the seamless section of
 * a looping clip in seconds, when the file pads it with wrapped audio.
 * `music` keeps background music out of EFFECTS_VOLUME. */
export interface SoundClip { src: string; gain: number; loop?: { start: number; end: number }; music?: boolean }
export type ClipSet = Readonly<Record<string, SoundClip>>;
export interface PlayOptions {
  /** Multiplies the clip's own gain. */
  gain?: number;
  /** Playback speed; also shifts the pitch. */
  rate?: number;
  /** Nudges the pitch at random so repeats do not sound identical. */
  vary?: boolean;
  /** Seconds from now. */
  at?: number;
}
/** A sound asked for while its file is still loading (the first sounds of a
 * game, played as it opens) plays late, up to this long, rather than not at all. */
const LATE_MS = 1000;
/** Retry a failed preload on the next cue. Repeated taps during an outage
 * should then cost at most one request per clip every two seconds. */
const RETRY_MS = 2000;
/** Every game's sound effects, music excepted, play at this share of their gain. */
export const EFFECTS_VOLUME = .7;
const level = (clip: SoundClip) => clip.gain * (clip.music ? 1 : EFFECTS_VOLUME);

export function createClips(clips: ClipSet, { eager = true } = {}) {
  const files = new Map<string, Promise<ArrayBuffer>>();
  const decoding = new Map<string, Promise<AudioBuffer | null>>();
  const buffers = new Map<string, AudioBuffer>();
  const retryAt = new Map<string, number>();
  let closed = false;

  function fetchFile(name: string) {
    let file = files.get(name);
    if (!file) {
      file = fetch(clips[name]!.src).then(response => response.ok ? response.arrayBuffer() : Promise.reject(new Error(String(response.status))));
      file.catch(() => { /* Sound is optional. */ });
      files.set(name, file);
    }
    return file;
  }
  // The files are small; fetching them as the game opens lets the first sound play on time.
  if (eager) for (const name of Object.keys(clips)) fetchFile(name);

  return {
    /** Decodes the requested clips for this context (once). Defaults to the whole set. */
    load(ac: BaseAudioContext, names: readonly string[] = Object.keys(clips)) {
      if (closed) return;
      for (const name of names) {
        if (decoding.has(name)) continue;
        const retry = retryAt.get(name);
        if (retry !== undefined && performance.now() < retry) continue;
        decoding.set(name, fetchFile(name)
          // decodeAudioData detaches its input, so each context decodes a copy.
          // The callback form also works in older Safari, whose decodeAudioData returns nothing.
          // Elsewhere it returns a promise as well, and a file that is broken fails there too.
          .then(data => new Promise<AudioBuffer>((resolve, reject) => { ac.decodeAudioData(data.slice(0), resolve, reject)?.catch(reject); }))
          .then(buffer => { if (!closed) buffers.set(name, buffer); return buffer; })
          .catch(() => {
            // A later load, e.g. replaying a clue after reconnecting, can retry.
            files.delete(name);
            decoding.delete(name);
            retryAt.set(name, retry === undefined ? 0 : performance.now() + RETRY_MS);
            return null;
          }));
      }
    },
    /** Plays a clip into `destination`; returns its source node, or null when it cannot play yet. */
    play(ac: BaseAudioContext, destination: AudioNode, name: string, options: PlayOptions = {}): AudioBufferSourceNode | null {
      const clip = clips[name];
      if (!clip || closed) return null;
      const buffer = buffers.get(name);
      if (!buffer) {
        const pending = decoding.get(name), asked = performance.now();
        void pending?.then(ready => { if (ready && performance.now() - asked < LATE_MS) start(ready); });
        return null;
      }
      return start(buffer);
      function start(ready: AudioBuffer) {
        if (closed) return null;
        const source = ac.createBufferSource(), amp = ac.createGain();
        source.buffer = ready;
        source.playbackRate.value = (options.rate ?? 1) * (options.vary ? .94 + Math.random() * .12 : 1);
        amp.gain.value = level(clip!) * (options.gain ?? 1);
        source.connect(amp).connect(destination);
        source.start(ac.currentTime + (options.at ?? 0));
        return source;
      }
    },
    /** A clip that loops until stopped, with its own gain (for engine noise). */
    loop(ac: BaseAudioContext, destination: AudioNode, name: string) {
      const clip = clips[name], buffer = buffers.get(name);
      if (!clip || !buffer || closed) return null;
      const source = ac.createBufferSource(), amp = ac.createGain();
      source.buffer = buffer; source.loop = true;
      if (clip.loop) { source.loopStart = clip.loop.start; source.loopEnd = clip.loop.end; }
      amp.gain.value = 0;
      source.connect(amp).connect(destination);
      source.start(ac.currentTime, clip.loop?.start ?? 0);
      return { source, amp, gain: level(clip) };
    },
    /** Resolves once the clip is decoded for the context passed to load() (null if it failed). */
    ready(name: string): Promise<AudioBuffer | null> { return decoding.get(name) ?? Promise.resolve(null); },
    has(name: string) { return name in clips; },
    close() { closed = true; buffers.clear(); },
  };
}
export type Clips = ReturnType<typeof createClips>;
