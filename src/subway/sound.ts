// ElevenLabs train sounds (docs/subway-sound.md). The course selects the
// recording before prefetch, so the other track doesn't use mobile data.
import { EB_NOTCH, SUBWAY_WORLD } from "../../shared/subway-engine";
import { createClips, type Clips, type ClipSet, type PlayOptions } from "../audio/clips";
import { createMusic } from "../audio/music";

const STORAGE_KEY = "yegoom3:subway:muted";
const MASTER_GAIN = .7;
const sfx = (name: string, gain: number) => ({ src: `/subway/sfx/${name}.mp3`, gain });
// All loops include 250 ms of wrapped audio at either end for MP3 decoders.
const loop = (name: string, gain: number, seconds: number) =>
  ({ ...sfx(name, gain), loop: { start: .25, end: .25 + seconds } });
export const SUBWAY_CLIPS: ClipSet = {
  depart: sfx("depart", .43), notch: sfx("notch", .76), emergency: sfx("emergency", .72),
  alarm: sfx("alarm", .26), arrive: sfx("arrive", .34), doors: sfx("doors", .64), hiss: sfx("hiss", .32),
  brake: loop("brake", .13, 4),
  music: { ...loop("music", .1, 19.219), music: true },
};
type MotionLoop = ReturnType<Clips["loop"]>;

export function createSubwaySound(underground = false) {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let filter: BiquadFilterNode | null = null;
  let rumble: MotionLoop = null, friction: MotionLoop = null;
  let updatedAt = -Infinity;
  let muted = false;
  let disposed = false;
  try { muted = localStorage.getItem(STORAGE_KEY) === "1"; } catch { /* Storage is optional. */ }
  const track = underground ? loop("tunnel", .48, 6) : loop("surface", .58, 6);
  const clips = createClips({ ...SUBWAY_CLIPS, rumble: track }, { eager: !muted });
  const music = createMusic(clips);

  function audio() {
    if (muted || disposed) return null;
    try {
      if (!ctx) {
        const Context = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Context) return null;
        ctx = new Context();
        master = ctx.createGain(); master.gain.value = MASTER_GAIN; master.connect(ctx.destination);
        filter = ctx.createBiquadFilter(); filter.type = "lowpass"; filter.connect(master);
        clips.load(ctx);
      }
      if (ctx.state === "suspended") void ctx.resume().catch(() => {});
      if (master) music.start(ctx, master);
      return ctx;
    } catch { return null; }
  }
  function play(name: string, options: PlayOptions = {}) {
    const ac = audio();
    if (ac && master) clips.play(ac, master, name, options);
  }
  function stopMotion() {
    for (const sound of [rumble, friction]) {
      if (!sound) continue;
      try { sound.source.stop(); } catch { /* Already stopped. */ }
      sound.amp.disconnect();
    }
    rumble = friction = null;
    updatedAt = -Infinity;
  }
  const vibrate = (pattern: VibratePattern) => { if (!muted && !disposed) try { navigator.vibrate?.(pattern); } catch { /* Unsupported. */ } };
  return {
    get muted() { return muted; },
    activate: audio,
    setMuted(value: boolean) {
      muted = value;
      // Also silence one-shots that were scheduled just before the tap.
      if (master && ctx) master.gain.setTargetAtTime(value ? 0 : MASTER_GAIN, ctx.currentTime, .01);
      if (value) { stopMotion(); music.stop(); } else audio();
      try { localStorage.setItem(STORAGE_KEY, value ? "1" : "0"); } catch { /* Storage is optional. */ }
    },
    start() { play("depart"); },
    /** The wheels follow speed (m/s). The pads follow actual brake force
     * (m/s²) so they build and release with the simulated cylinder. */
    run(speed: number, brake: number) {
      if (muted || disposed) return;
      const ac = ctx ?? audio();
      if (!ac || !master || !filter || ac.currentTime - updatedAt < .05) return;
      const now = updatedAt = ac.currentTime;
      const level = Math.min(1, speed / 22);
      const pressure = brake / SUBWAY_WORLD.decel[EB_NOTCH];
      // A late or missing track mustn't silence the other one.
      rumble ??= clips.loop(ac, filter, "rumble");
      if (rumble) {
        rumble.amp.gain.setTargetAtTime(rumble.gain * Math.sqrt(level), now, .08);
        rumble.source.playbackRate.setTargetAtTime(.52 + level * .58, now, .08);
        filter.frequency.setTargetAtTime(260 + level * 4200, now, .08);
      }
      if (pressure > 0) friction ??= clips.loop(ac, master, "brake");
      if (friction) {
        const moving = Math.min(1, speed / 1.5);
        friction.amp.gain.setTargetAtTime(friction.gain * pressure * moving, now, .06);
        friction.source.playbackRate.setTargetAtTime(.48 + level * .24, now, .08);
      }
    },
    quiet() {
      updatedAt = -Infinity;
      if (!ctx) return;
      rumble?.amp.gain.setTargetAtTime(0, ctx.currentTime, .12);
      friction?.amp.gain.setTargetAtTime(0, ctx.currentTime, .06);
    },
    /** One step of the brake handle; higher notches click lower. */
    notch(notch: number, emergency: boolean) {
      if (emergency) { play("emergency", { rate: .84 }); vibrate([20, 30, 20]); return; }
      play("notch", { rate: 1.1 - notch * .05 }); vibrate(8);
    },
    /** The forced emergency brake after the time limit. */
    alarm() { play("alarm", { rate: .62 }); vibrate([40, 40, 40]); },
    stopped(good: boolean) {
      play("hiss", { rate: .74 });
      play(good ? "arrive" : "doors", { at: .42 });
    },
    dispose() { music.dispose(); disposed = true; stopMotion(); clips.close(); if (ctx) void ctx.close().catch(() => {}); },
  };
}
export type SubwaySound = ReturnType<typeof createSubwaySound>;
