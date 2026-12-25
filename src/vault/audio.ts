import { useCallback, useEffect, useRef, useState } from "react";
import { createClips } from "../audio/clips";
import { openAudio } from "../audio/context";
import { createMusic } from "../audio/music";

const gains = { coin: .28, tick: .54, seal: .68, sniff: .48, win: .53, fail: .58, busted: .25 };
type Cue = keyof typeof gains;
type Channel = "music" | "effects";
const clips = {
  ...Object.fromEntries(Object.entries(gains).map(([name, gain]) => [name, { src: "/vault/audio/" + name + ".mp3", gain }])),
  music: { src: "/vault/audio/music.mp3", gain: .18, music: true, loop: { start: .25, end: .25 + 38.401 } },
};
const key = (channel: Channel) => "yegoom:vault:mute:" + channel;
function enabled(channel: Channel) {
  try { return localStorage.getItem(key(channel)) !== "1"; } catch { return true; }
}

// Created as the vault opens, unless both switches are off.
function createSound() {
  const audio = openAudio();
  if (!audio) return null;
  const { ctx, out } = audio;
  const bank = createClips(clips, { eager: false });
  const music = createMusic(bank);
  const backing = ctx.createGain();
  backing.connect(out);
  let current: { source: AudioBufferSourceNode; volume: GainNode } | null = null;
  let request = 0;
  let audible = false, musicEnabled = false;
  function release() {
    if (!current) return;
    // A quick second tap can cut through the previous coin's ringing tail.
    // Give it a few milliseconds to decay so the cut doesn't click.
    const now = ctx.currentTime;
    current.volume.gain.setTargetAtTime(0, now, .003);
    current.source.stop(now + .015);
    current = null;
  }
  function silence() {
    request++;
    release();
  }
  // Coming back must not finish a sound from before leaving.
  const hide = () => { if (document.hidden) silence(); };
  document.addEventListener("visibilitychange", hide);
  return {
    update(musicOn: boolean, effectsOn: boolean) {
      audible = effectsOn;
      if (effectsOn) bank.load(ctx, Object.keys(gains));
      else silence();
      musicEnabled = musicOn;
      if (musicOn) music.start(ctx, backing); else music.stop();
    },
    silence,
    play(name: Cue, rate = 1) {
      if (!audio.audible) return;
      if (musicEnabled) music.start(ctx, backing);
      if (!audible) return;
      bank.load(ctx, [name]);
      // A late decode must never replay an earlier reveal over the verdict.
      const id = ++request, at = performance.now();
      void bank.ready(name).then(buffer => {
        if (!buffer || request !== id || document.hidden || performance.now() - at > 600) return;
        release();
        const volume = ctx.createGain();
        volume.connect(out);
        const source = bank.play(ctx, volume, name, { rate });
        if (!source) return;
        current = { source, volume };
        source.onended = () => {
          volume.disconnect();
          if (current?.source === source) current = null;
        };
        if (name === "tick" || name === "coin") return;
        const now = ctx.currentTime;
        backing.gain.cancelScheduledValues(now);
        backing.gain.setTargetAtTime(.42, now, .035);
        backing.gain.setTargetAtTime(1, now + buffer.duration * .8, .18);
      }).catch(() => { /* Audio never changes a choice or a payout. */ });
    },
    dispose() {
      document.removeEventListener("visibilitychange", hide);
      silence();
      music.dispose();
      bank.close();
      audio.close();
    },
  };
}

export function useVaultSound() {
  const [settings, setSettings] = useState(() => ({ music: enabled("music"), effects: enabled("effects") }));
  const graph = useRef<ReturnType<typeof createSound> | null>(null);
  function apply({ music, effects }: typeof settings) {
    if (music || effects) graph.current ??= createSound();
    graph.current?.update(music, effects);
  }
  useEffect(() => {
    apply(settings);
    return () => { graph.current?.dispose(); graph.current = null; };
  }, []);
  function toggle(channel: Channel) {
    const next = { ...settings, [channel]: !settings[channel] };
    setSettings(next);
    try { localStorage.setItem(key(channel), next[channel] ? "0" : "1"); } catch { /* Session only. */ }
    apply(next);
    if (channel === "effects" && next.effects) graph.current?.play("tick");
  }
  const play = useCallback((name: Cue, rate?: number) => graph.current?.play(name, rate), []);
  const silence = useCallback(() => graph.current?.silence(), []);
  return { ...settings, play, silence, toggle };
}
export type VaultPlay = ReturnType<typeof useVaultSound>["play"];
