// Background music for a game: one looping clip that fades in as the game's
// page opens, fades out when the sound is switched off or the page is left,
// and goes quiet while the page is hidden. The track itself lives in
// the game's ClipSet under `name` (docs/sound-sources.md).
import type { Clips } from "./clips";

export function createMusic(clips: Clips, name = "music") {
  let ctx: BaseAudioContext | null = null;
  let playing: { source: AudioBufferSourceNode; amp: GainNode; gain: number } | null = null;
  /** True between start() and stop(), also while the file is still decoding. */
  let wanted = false;
  /** Bumped by stop(), so a start still waiting for its file is dropped. */
  let request = 0;
  const hidden = () => typeof document !== "undefined" && document.hidden;
  function fade(to: number, seconds: number) {
    if (!playing || !ctx) return;
    playing.amp.gain.cancelScheduledValues(ctx.currentTime);
    playing.amp.gain.setTargetAtTime(Math.max(.0001, to), ctx.currentTime, seconds);
  }
  const onVisibility = () => fade(hidden() ? 0 : playing?.gain ?? 0, hidden() ? .05 : .3);
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVisibility);
  function stop() {
    wanted = false; request++;
    if (!playing || !ctx) { playing = null; return; }
    const { source } = playing;
    fade(0, .08);
    try { source.stop(ctx.currentTime + .4); } catch { /* Already stopped. */ }
    playing = null;
  }

  return {
    /** Starts the loop (once; later calls do nothing while it plays). */
    start(ac: BaseAudioContext, destination: AudioNode) {
      if (wanted || !clips.has(name)) return;
      wanted = true; ctx = ac;
      const id = ++request;
      clips.load(ac, [name]);
      // The page opens before the file is decoded: start once it is ready.
      void clips.ready(name).then(() => {
        if (id !== request || playing) return;
        const loop = clips.loop(ac, destination, name);
        if (!loop) { wanted = false; return; }
        playing = loop;
        loop.amp.gain.setValueAtTime(.0001, ac.currentTime);
        if (!hidden()) loop.amp.gain.setTargetAtTime(loop.gain, ac.currentTime, .4);
      });
    },
    stop,
    dispose() {
      stop();
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVisibility);
    },
  };
}
export type Music = ReturnType<typeof createMusic>;
