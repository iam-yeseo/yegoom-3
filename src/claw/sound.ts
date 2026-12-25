// Recorded machine sounds (Freesound, CC0; docs/sound-sources.md) played through
// Web Audio with haptics, and the page's background music (yegoom's original
// melody, arranged by scripts/render-claw-music.py).
import { createClips, type ClipSet, type PlayOptions, type SoundClip } from "../audio/clips";
import { openAudio, type OpenAudio } from "../audio/context";
import { soundOff } from "../audio/game-music";

export const CLAW_SOUND = "yegoom3:claw:muted";
const sfx = (name: string, gain: number, ext = "mp3") => ({ src: `/claw/sfx/${name}.${ext}`, gain });
export const CLAW_CLIPS: ClipSet = {
  coin: sfx("coin", 1.4), tick: sfx("tick", .32), clack: sfx("clack", 1.4), slip: sfx("slip", .38),
  prize: sfx("prize", .45), sad: sfx("sad", .24), motor: sfx("motor", .22, "wav"),
};
// 8 bars at 158 BPM, padded by 0.25 s of wrapped audio on each side.
export const CLAW_MUSIC: SoundClip = { ...sfx("music", .2), music: true, loop: { start: .25, end: .25 + 12.16 } };
/** Motor pitch for each direction of travel: lifting strains, lowering eases off. */
const MOTOR_RATE = { up: 1.12, down: .9, side: 1 } as const;

export function createSound() {
  let audio: OpenAudio | null = null;
  let motor: { source: AudioBufferSourceNode; amp: GainNode } | null = null;
  let muted = soundOff(CLAW_SOUND);
  let disposed = false;
  const clips = createClips(CLAW_CLIPS, { eager: !muted });

  function activate() {
    if (muted || disposed) return null;
    if (!audio) {
      audio = openAudio(.7);
      if (audio) clips.load(audio.ctx);
    }
    return audio;
  }
  function play(name: string, options: PlayOptions = {}) {
    const open = activate();
    if (open?.audible) clips.play(open.ctx, open.out, name, options);
  }
  function stopMotor() {
    if (!motor || !audio) return;
    try { motor.amp.gain.setTargetAtTime(.0001, audio.ctx.currentTime, .04); motor.source.stop(audio.ctx.currentTime + .2); } catch { /* Already stopped. */ }
    motor = null;
  }
  return {
    activate,
    setMuted(value: boolean) {
      muted = value;
      if (muted) { stopMotor(); try { navigator.vibrate?.(0); } catch { /* Unsupported. */ } } else activate();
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
      const open = kind && activate();
      if (!open) return;
      const ac = open.ctx, hum = clips.loop(ac, open.out, "motor");
      if (!hum) return;
      hum.source.playbackRate.value = MOTOR_RATE[kind];
      hum.amp.gain.setValueAtTime(.0001, ac.currentTime); hum.amp.gain.setTargetAtTime(hum.gain, ac.currentTime, .05);
      motor = { source: hum.source, amp: hum.amp };
    },
    stop: stopMotor,
    dispose() { stopMotor(); disposed = true; clips.close(); audio?.close(); },
  };
}
export function buzz(pattern: VibratePattern) { try { navigator.vibrate?.(pattern); } catch { /* Unsupported devices stay silent. */ } }
