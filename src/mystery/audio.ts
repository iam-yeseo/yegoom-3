import type { MysteryAction, Outcome } from "../../shared/mystery/types";
import { createClips, EFFECTS_VOLUME, type SoundClip } from "../audio/clips";
import { createMusic } from "../audio/music";
import { LEVELS, type Beat, type ClipId } from "./listening";

const MUSIC: Record<string, SoundClip> = {
  s1: { src: "/mystery/audio/s1.mp3", gain: .17, music: true, loop: { start: .25, end: .25 + 35.985 } },
  s2: { src: "/mystery/audio/s2.mp3", gain: .14, music: true, loop: { start: .25, end: .25 + 44.006 } },
  s3: { src: "/mystery/audio/s3.mp3", gain: .2, music: true, loop: { start: .25, end: .25 + 41.984 } },
};
const effects = Object.fromEntries(Object.entries(LEVELS).map(([id, gain]) => [id, { src: "/mystery/audio/" + id + ".mp3", gain }]));
export type Channel = "music" | "effects";
const setting = (channel: Channel) => "yegoom:mystery:mute:" + channel;
function enabled(channel: Channel) {
  try { return localStorage.getItem(setting(channel)) !== "1"; } catch { return true; }
}

// One graph per active investigation, created inside a player gesture.
// Previews share the decoder but have exclusive use of the speakers.
function graph(season: string) {
  const ctx = new AudioContext();
  const clips = createClips({ ...effects, music: MUSIC[season] }, { eager: false });
  const music = createMusic(clips);
  const background = ctx.createGain(), ui = ctx.createGain();
  background.connect(ctx.destination);
  ui.connect(ctx.destination);
  let cancel: (() => void) | undefined;
  let live = true;
  function mix(listening: boolean) {
    for (const node of [background, ui]) {
      node.gain.cancelScheduledValues(ctx.currentTime);
      node.gain.setTargetAtTime(listening ? 0 : 1, ctx.currentTime, listening ? .018 : .13);
    }
  }
  function resume() {
    if (ctx.state !== "running" && !document.hidden) void ctx.resume().catch(() => {});
  }
  function hide() {
    cancel?.();
    void ctx.suspend().catch(() => {});
  }
  const visibility = () => document.hidden ? hide() : resume();
  document.addEventListener("visibilitychange", visibility);
  window.addEventListener("pagehide", hide);
  window.addEventListener("pageshow", visibility);
  return {
    update(musicOn: boolean, effectsOn: boolean) {
      resume();
      if (musicOn) {
        clips.load(ctx, ["music"]);
        music.start(ctx, background);
      } else music.stop();
      if (effectsOn) clips.load(ctx, ["click", "page", "solve", "unlock"]);
      else cancel?.();
      if (!cancel) ui.gain.setTargetAtTime(effectsOn ? 1 : 0, ctx.currentTime, .015);
    },
    effect(name: ClipId) {
      if (cancel || document.hidden) return;
      resume();
      clips.load(ctx, [name]);
      clips.play(ctx, ui, name, { vary: name === "click" });
    },
    listen(beats: readonly Beat[], ready: (duration: number) => void, done: (failed: boolean) => void) {
      cancel?.();
      const sources: AudioBufferSourceNode[] = [];
      const finish = (failed = false) => {
        if (cancel !== finish) return;
        cancel = undefined;
        for (const source of sources) { source.onended = null; source.stop(); }
        mix(false);
        done(failed);
      };
      cancel = finish;
      const names = [...new Set(beats.map(beat => beat.clip))];
      clips.load(ctx, names);
      // Wait for every part before scheduling against a single audio clock.
      // Otherwise a slow fetch could reorder sounds and change the evidence.
      void Promise.all([ctx.resume(), ...names.map(name => clips.ready(name))]).then(([, ...buffers]) => {
        if (!live || cancel !== finish) return;
        if (buffers.some(buffer => !buffer) || !beats.length) return finish(true);
        mix(true);
        const start = ctx.currentTime + .08;
        let left = beats.length, end = start;
        for (const { clip, at, seconds, rate = 1, pan, gain = 1 } of beats) {
          const source = ctx.createBufferSource(), volume = ctx.createGain();
          const buffer = buffers[names.indexOf(clip)]!;
          source.buffer = buffer;
          source.playbackRate.value = rate;
          const from = start + at;
          source.loop = clip === "rain" && !!seconds && seconds > buffer.duration;
          const to = from + (source.loop ? seconds! : Math.min(seconds ?? Infinity, buffer.duration / rate));
          end = Math.max(to, end);
          volume.gain.value = LEVELS[clip] * EFFECTS_VOLUME * gain;
          volume.gain.setValueAtTime(volume.gain.value, to - .035);
          volume.gain.linearRampToValueAtTime(0, to);
          source.connect(volume);
          if (pan && ctx.createStereoPanner) {
            const panner = ctx.createStereoPanner();
            panner.pan.value = pan;
            volume.connect(panner).connect(ctx.destination);
          } else volume.connect(ctx.destination);
          source.onended = () => { if (--left === 0) finish(); };
          source.start(from);
          source.stop(to);
          sources.push(source);
        }
        ready(end - start);
      }).catch(() => finish(true));
      return finish;
    },
    dispose() {
      live = false;
      cancel?.();
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", visibility);
      music.dispose();
      clips.close();
      void ctx.close().catch(() => {});
    },
  };
}

export function createInvestigationSound(season: string) {
  const on = { music: enabled("music"), effects: enabled("effects") };
  let audio: ReturnType<typeof graph> | undefined;
  let playing = false;
  function update() {
    if (!playing) return;
    try {
      if (on.music || on.effects) audio ??= graph(season);
      audio?.update(on.music, on.effects);
    } catch { /* Audio is optional on every path. */ }
  }
  function effect(name: ClipId) {
    try { if (on.effects) audio?.effect(name); } catch { /* A failed effect must never interrupt a save. */ }
  }
  return {
    on,
    start() { playing = true; update(); },
    stop() { playing = false; audio?.dispose(); audio = undefined; },
    toggle(channel: Channel) {
      on[channel] = !on[channel];
      try { localStorage.setItem(setting(channel), on[channel] ? "0" : "1"); } catch { /* Session only. */ }
      update();
      if (channel === "effects") effect("click");
    },
    effect,
    feedback(action: MysteryAction, outcome: Outcome) {
      if (!outcome.ok) return;
      if (outcome.solved.length) effect("solve");
      else if (outcome.gainedItems.length || action.type === "useItem") effect("unlock");
      else if (outcome.gainedEvidence.length || action.type === "readClue" || action.type === "readStatement") effect("page");
      else if (action.type === "inspect" || action.type === "requestHint") effect("click");
    },
    listen(beats: readonly Beat[], ready: (duration: number) => void, done: (failed: boolean) => void) {
      if (audio && on.effects) return audio.listen(beats, ready, done);
      done(true);
    },
  };
}
