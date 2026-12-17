import { useCallback, useEffect, useRef, useState } from "react";
import { createClips } from "../audio/clips";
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

// Created on a gesture inside the vault. A clock tick, a fetched report or
// a notification alone should never turn on the speakers.
function createSound() {
  const ctx = new AudioContext();
  const bank = createClips(clips, { eager: false });
  const music = createMusic(bank);
  const backing = ctx.createGain();
  backing.connect(ctx.destination);
  let current: { source: AudioBufferSourceNode; volume: GainNode } | null = null;
  let request = 0;
  let audible = false;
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
  function resume() {
    if (ctx.state !== "running" && !document.hidden) void ctx.resume().catch(() => {});
  }
  function hide() {
    silence();
    void ctx.suspend().catch(() => {});
  }
  const visibility = () => document.hidden ? hide() : resume();
  document.addEventListener("visibilitychange", visibility);
  window.addEventListener("pagehide", hide);
  window.addEventListener("pageshow", visibility);
  return {
    update(musicOn: boolean, effectsOn: boolean) {
      resume();
      audible = effectsOn;
      if (effectsOn) bank.load(ctx, Object.keys(gains));
      else silence();
      if (musicOn) {
        bank.load(ctx, ["music"]);
        music.start(ctx, backing);
      } else music.stop();
    },
    silence,
    play(name: Cue, rate = 1) {
      if (!audible || document.hidden) return;
      // A late decode must never replay an earlier reveal over the verdict.
      const id = ++request, at = performance.now();
      void bank.ready(name).then(buffer => {
        if (!buffer || request !== id || document.hidden || performance.now() - at > 600) return;
        release();
        const volume = ctx.createGain();
        volume.connect(ctx.destination);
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
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", visibility);
      silence();
      music.dispose();
      bank.close();
      void ctx.close().catch(() => {});
    },
  };
}

export function useVaultSound() {
  const [settings, setSettings] = useState(() => ({ music: enabled("music"), effects: enabled("effects") }));
  const graph = useRef<ReturnType<typeof createSound> | null>(null);
  useEffect(() => () => {
    graph.current?.dispose();
    graph.current = null;
  }, []);
  function activate({ music, effects } = settings) {
    try {
      if (music || effects) graph.current ??= createSound();
      graph.current?.update(music, effects);
    } catch { /* The game is still playable without Web Audio. */ }
  }
  function toggle(channel: Channel) {
    const next = { ...settings, [channel]: !settings[channel] };
    setSettings(next);
    try { localStorage.setItem(key(channel), next[channel] ? "0" : "1"); } catch { /* Session only. */ }
    if (graph.current || next[channel]) activate(next);
    if (channel === "effects" && next.effects) graph.current?.play("tick");
  }
  const play = useCallback((name: Cue, rate?: number) => graph.current?.play(name, rate), []);
  const silence = useCallback(() => graph.current?.silence(), []);
  return { ...settings, play, silence, toggle, activate: () => activate() };
}
export type VaultPlay = ReturnType<typeof useVaultSound>["play"];
