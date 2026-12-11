// Recorded machine sounds (Freesound, CC0; docs/sound-sources.md) and the
// background music (yegoom's original melody, arranged by
// scripts/render-claw-music.py), played through Web Audio with haptics. No audio context is created until the player interacts
// with the machine.
import { createClips, type ClipSet, type PlayOptions } from "../audio/clips";

const STORAGE_KEY = "yegoom3:claw:muted";
const sfx = (name: string, gain: number, ext = "mp3") => ({ src: `/claw/sfx/${name}.${ext}`, gain });
export const CLAW_CLIPS: ClipSet = {
  coin: sfx("coin", 1.4), tick: sfx("tick", .32), clack: sfx("clack", 1.4), slip: sfx("slip", .38),
  prize: sfx("prize", .45), sad: sfx("sad", .24), motor: sfx("motor", .22, "wav"),
  // 8 bars at 158 BPM, padded by 0.25 s of wrapped audio on each side.
  music: { ...sfx("music", .2), music: true, loop: { start: .25, end: .25 + 12.16 } },
};
/** Motor pitch for each direction of travel: lifting strains, lowering eases off. */
const MOTOR_RATE = { up: 1.12, down: .9, side: 1 } as const;

export function createSound() {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let motor: { source: AudioBufferSourceNode; amp: GainNode } | null = null;
  let music: { source: AudioBufferSourceNode; amp: GainNode } | null = null;
  /** Bumped whenever the music is stopped, so a start still waiting for its file is dropped. */
  let musicRequest = 0;
  let muted = false;
  let disposed = false;
  try { muted = localStorage.getItem(STORAGE_KEY) === "1"; } catch { /* Storage is optional. */ }
  const clips = createClips(CLAW_CLIPS, { eager: !muted });

  function audio() {
    if (muted || disposed) return null;
    try {
      if (!ctx) {
        const Context = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Context) return null;
        ctx = new Context();
        master = ctx.createGain(); master.gain.value = .7; master.connect(ctx.destination);
        clips.load(ctx);
      }
      if (ctx.state === "suspended") void ctx.resume().catch(() => {});
      return ctx;
    } catch { return null; }
  }
  function play(name: string, options: PlayOptions = {}) {
    const ac = audio();
    if (ac && master) clips.play(ac, master, name, options);
  }
  function stopMotor() {
    if (!motor || !ctx) return;
    try { motor.amp.gain.setTargetAtTime(.0001, ctx.currentTime, .04); motor.source.stop(ctx.currentTime + .2); } catch { /* Already stopped. */ }
    motor = null;
  }
  function stopMusic() {
    musicRequest++;
    if (!music || !ctx) { music = null; return; }
    try { music.amp.gain.setTargetAtTime(.0001, ctx.currentTime, .06); music.source.stop(ctx.currentTime + .35); } catch { /* Already stopped. */ }
    music = null;
  }
  return {
    get muted() { return muted; },
    activate: audio,
    setMuted(value: boolean) {
      muted = value;
      try { localStorage.setItem(STORAGE_KEY, value ? "1" : "0"); } catch { /* Storage is optional. */ }
      if (muted) { stopMotor(); stopMusic(); try { navigator.vibrate?.(0); } catch { /* Unsupported. */ } }
    },
    buzz(pattern: VibratePattern) { if (!muted && !disposed) buzz(pattern); },
    coin() { play("coin"); },
    /** The last seconds tick; the final three tick higher. */
    tick(urgent = false) { play("tick", { rate: urgent ? 1.35 : 1, gain: urgent ? 1.3 : 1 }); },
    clack() { play("clack", { vary: true }); },
    slip() { play("slip"); },
    prize() { play("prize"); },
    sad() { play("sad"); },
    /** The carriage motor hums while it moves; null stops it. */
    motor(kind: "up" | "down" | "side" | null) {
      stopMotor();
      const ac = kind && audio();
      if (!ac || !master) return;
      const hum = clips.loop(ac, master, "motor");
      if (!hum) return;
      hum.source.playbackRate.value = MOTOR_RATE[kind];
      hum.amp.gain.setValueAtTime(.0001, ac.currentTime); hum.amp.gain.setTargetAtTime(hum.gain, ac.currentTime, .05);
      motor = { source: hum.source, amp: hum.amp };
    },
    /** Background music while the player steers; it fades in, and out when stopped. */
    music(on: boolean) {
      stopMusic();
      const ac = on && audio();
      if (!ac || !master) return;
      const request = musicRequest;
      // On the first coin the file may still be decoding: start as soon as it is ready.
      void clips.ready("music").then(() => {
        if (request !== musicRequest || muted || disposed || !master) return;
        const loop = clips.loop(ac, master, "music");
        if (!loop) return;
        loop.amp.gain.setValueAtTime(.0001, ac.currentTime); loop.amp.gain.setTargetAtTime(loop.gain, ac.currentTime, .08);
        music = { source: loop.source, amp: loop.amp };
      });
    },
    stop() { stopMotor(); stopMusic(); },
    dispose() { stopMotor(); stopMusic(); disposed = true; clips.close(); if (ctx) void ctx.close().catch(() => {}); },
  };
}
export function buzz(pattern: VibratePattern) { try { navigator.vibrate?.(pattern); } catch { /* Unsupported devices stay silent. */ } }
