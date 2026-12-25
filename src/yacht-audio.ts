// Background music and sound effects for 야추다이스 (docs/sound-sources.md).
// Together and solo share the effects and the mute switches; each mode has
// its own track.
import { useCallback, useEffect, useRef, useState } from "react";
import { createClips } from "./audio/clips";
import { openAudio } from "./audio/context";
import { createMusic } from "./audio/music";

const gains = { roll: .7, hold: .45, score: .5, zero: .5, bonus: .5, yacht: .55, turn: .5, end: .55 };
export type YachtCue = keyof typeof gains;
type Channel = "music" | "effects";
const tracks = {
  together: { src: "/yacht/audio/music.mp3", gain: .15, music: true, loop: { start: .25, end: .25 + 33.102 } },
  single: { src: "/yacht/audio/single.mp3", gain: .13, music: true, loop: { start: .25, end: .25 + 31.313 } },
};
/** Fanfares dip the music so they read over it. */
const ducked: ReadonlySet<YachtCue> = new Set(["bonus", "yacht", "end"]);
const key = (channel: Channel) => "yegoom:yacht:mute:" + channel;
function enabled(channel: Channel) {
  try { return localStorage.getItem(key(channel)) !== "1"; } catch { return true; }
}

// Created as the yacht screen opens, unless both switches are off.
function createSound(single: boolean) {
  const audio = openAudio();
  if (!audio) return null;
  const { ctx, out } = audio;
  const bank = createClips({
    ...Object.fromEntries(Object.entries(gains).map(([name, gain]) => [name, { src: "/yacht/audio/" + name + ".mp3", gain }])),
    music: single ? tracks.single : tracks.together,
  }, { eager: false });
  const music = createMusic(bank);
  const backing = ctx.createGain();
  backing.connect(out);
  let audible = false, musicEnabled = false;
  let rollGeneration = 0;
  return {
    update(musicOn: boolean, effectsOn: boolean) {
      audible = effectsOn;
      if (effectsOn) bank.load(ctx, Object.keys(gains));
      else rollGeneration++;
      musicEnabled = musicOn;
      if (musicOn) music.start(ctx, backing); else music.stop();
    },
    play(name: YachtCue, delay = 0) {
      if (!audio.audible) return;
      if (musicEnabled) music.start(ctx, backing);
      if (!audible) return;
      if (name === "roll") rollGeneration++;
      const roll = rollGeneration;
      bank.load(ctx, [name]);
      const at = performance.now();
      void bank.ready(name).then(buffer => {
        // A sound that arrives late belongs to a moment that has passed.
        if (!buffer || !audible || document.hidden || performance.now() - at > 600) return;
        // The fanfare ends this roll. A retry that decodes afterwards can
        // warm the cache for the next throw, but must not follow the result.
        if ((name === "roll" || name === "yacht") && roll !== rollGeneration) return;
        if (name === "yacht") rollGeneration++;
        bank.play(ctx, out, name, { at: delay, vary: name === "hold" || name === "roll" });
        if (!ducked.has(name)) return;
        const now = ctx.currentTime + delay;
        backing.gain.cancelScheduledValues(ctx.currentTime);
        backing.gain.setTargetAtTime(.4, now, .04);
        backing.gain.setTargetAtTime(1, now + buffer.duration * .85, .2);
      }).catch(() => { /* Sound never changes a roll or a score. */ });
    },
    dispose() {
      music.dispose();
      bank.close();
      audio.close();
    },
  };
}

export function useYachtSound(single: boolean) {
  const [settings, setSettings] = useState(() => ({ music: enabled("music"), effects: enabled("effects") }));
  const graph = useRef<ReturnType<typeof createSound> | null>(null);
  function apply({ music, effects }: typeof settings) {
    if (music || effects) graph.current ??= createSound(single);
    graph.current?.update(music, effects);
  }
  useEffect(() => {
    apply(settings);
    return () => { graph.current?.dispose(); graph.current = null; };
  }, [single]);
  function toggle(channel: Channel) {
    const next = { ...settings, [channel]: !settings[channel] };
    setSettings(next);
    try { localStorage.setItem(key(channel), next[channel] ? "0" : "1"); } catch { /* Session only. */ }
    apply(next);
    if (channel === "effects" && next.effects) graph.current?.play("hold");
  }
  const play = useCallback((name: YachtCue, delay?: number) => graph.current?.play(name, delay), []);
  return { ...settings, play, toggle };
}
export type YachtPlay = ReturnType<typeof useYachtSound>["play"];
