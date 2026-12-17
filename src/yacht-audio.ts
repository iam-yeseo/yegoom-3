// Background music and sound effects for 야추다이스 (docs/sound-sources.md).
// Together and solo share the effects and the mute switches; each mode has
// its own track.
import { useCallback, useEffect, useRef, useState } from "react";
import { createClips } from "./audio/clips";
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

// Created on a gesture on the yacht screen. A poll that brings a new turn or
// a finished game never turns on the speakers by itself.
function createSound(single: boolean) {
  const ctx = new AudioContext();
  const bank = createClips({
    ...Object.fromEntries(Object.entries(gains).map(([name, gain]) => [name, { src: "/yacht/audio/" + name + ".mp3", gain }])),
    music: single ? tracks.single : tracks.together,
  }, { eager: false });
  const music = createMusic(bank);
  const backing = ctx.createGain();
  backing.connect(ctx.destination);
  let audible = false;
  function resume() {
    if (ctx.state !== "running" && !document.hidden) void ctx.resume().catch(() => {});
  }
  function hide() { void ctx.suspend().catch(() => {}); }
  const visibility = () => document.hidden ? hide() : resume();
  document.addEventListener("visibilitychange", visibility);
  window.addEventListener("pagehide", hide);
  window.addEventListener("pageshow", visibility);
  return {
    update(musicOn: boolean, effectsOn: boolean) {
      resume();
      audible = effectsOn;
      if (effectsOn) bank.load(ctx, Object.keys(gains));
      if (musicOn) {
        bank.load(ctx, ["music"]);
        music.start(ctx, backing);
      } else music.stop();
    },
    play(name: YachtCue, delay = 0) {
      if (!audible || document.hidden) return;
      const at = performance.now();
      void bank.ready(name).then(buffer => {
        // A sound that arrives late belongs to a moment that has passed.
        if (!buffer || !audible || document.hidden || performance.now() - at > 600) return;
        bank.play(ctx, ctx.destination, name, { at: delay, vary: name === "hold" || name === "roll" });
        if (!ducked.has(name)) return;
        const now = ctx.currentTime + delay;
        backing.gain.cancelScheduledValues(ctx.currentTime);
        backing.gain.setTargetAtTime(.4, now, .04);
        backing.gain.setTargetAtTime(1, now + buffer.duration * .85, .2);
      }).catch(() => { /* Sound never changes a roll or a score. */ });
    },
    dispose() {
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", visibility);
      music.dispose();
      bank.close();
      void ctx.close().catch(() => {});
    },
  };
}

export function useYachtSound(single: boolean) {
  const [settings, setSettings] = useState(() => ({ music: enabled("music"), effects: enabled("effects") }));
  const graph = useRef<ReturnType<typeof createSound> | null>(null);
  const current = useRef(settings);
  current.current = settings;
  useEffect(() => () => {
    graph.current?.dispose();
    graph.current = null;
  }, [single]);
  const activate = useCallback((next = current.current) => {
    try {
      if (next.music || next.effects) graph.current ??= createSound(single);
      graph.current?.update(next.music, next.effects);
    } catch { /* The game is still playable without Web Audio. */ }
  }, [single]);
  function toggle(channel: Channel) {
    const next = { ...settings, [channel]: !settings[channel] };
    setSettings(next);
    try { localStorage.setItem(key(channel), next[channel] ? "0" : "1"); } catch { /* Session only. */ }
    if (graph.current || next[channel]) activate(next);
    if (channel === "effects" && next.effects) graph.current?.play("hold");
  }
  const play = useCallback((name: YachtCue, delay?: number) => graph.current?.play(name, delay), []);
  return { ...settings, play, toggle, activate: useCallback(() => activate(), [activate]) };
}
export type YachtPlay = ReturnType<typeof useYachtSound>["play"];
