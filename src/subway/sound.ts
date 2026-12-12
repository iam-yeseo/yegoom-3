// Recorded effects from Freesound (CC0; docs/sound-sources.md), played through
// Web Audio. The audio context starts only after the player presses something.
import { createClips, type ClipSet, type PlayOptions } from "../audio/clips";
import { createMusic } from "../audio/music";

const STORAGE_KEY = "yegoom3:subway:muted";
const sfx = (name: string, gain: number, ext = "mp3") => ({ src: `/subway/sfx/${name}.${ext}`, gain });
export const SUBWAY_CLIPS: ClipSet = {
  depart: sfx("depart", .36), rumble: sfx("rumble", .55, "wav"), notch: sfx("notch", .39), emergency: sfx("emergency", 1.2),
  alarm: sfx("alarm", .72), arrive: sfx("arrive", .35), doors: sfx("doors", .39), hiss: sfx("hiss", 1.3),
  // ElevenLabs track, cut to a seamless loop padded by 0.25 s of wrapped audio on each side;
  // kept quiet so it stays under the effects (docs/sound-sources.md).
  // Lower than the other games so the train rumble stays clear.
  music: { ...sfx("music", .1), music: true, loop: { start: .25, end: .25 + 19.219 } },
};

export function createSubwaySound() {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  /** The rolling noise of the train: a recorded cab loop whose pitch, level and brightness follow the speed. */
  let rumble: { gain: GainNode; level: number; filter: BiquadFilterNode; source: AudioBufferSourceNode } | null = null;
  let rumbleUpdateAt = -Infinity;
  let muted = false;
  let disposed = false;
  try { muted = localStorage.getItem(STORAGE_KEY) === "1"; } catch { /* Storage is optional. */ }
  const clips = createClips(SUBWAY_CLIPS, { eager: !muted });
  const music = createMusic(clips);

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
      if (master) music.start(ctx, master);
      return ctx;
    } catch { return null; }
  }
  function play(name: string, options: PlayOptions = {}) {
    const ac = audio();
    if (ac && master) clips.play(ac, master, name, options);
  }
  function startRumble() {
    const ac = audio();
    if (!ac || !master || rumble) return;
    const filter = ac.createBiquadFilter(); filter.type = "lowpass"; filter.frequency.value = 300;
    filter.connect(master);
    // Nothing until the loop has been decoded; run() asks again on the next frame.
    const loop = clips.loop(ac, filter, "rumble");
    if (!loop) { filter.disconnect(); return; }
    rumble = { gain: loop.amp, level: loop.gain, filter, source: loop.source };
  }
  function stopRumble() {
    if (!rumble) return;
    try { rumble.source.stop(); } catch { /* Already stopped. */ }
    rumble.gain.disconnect(); rumble.filter.disconnect();
    rumble = null; rumbleUpdateAt = -Infinity;
  }
  const vibrate = (pattern: VibratePattern) => { if (!muted && !disposed) try { navigator.vibrate?.(pattern); } catch { /* Unsupported. */ } };
  return {
    get muted() { return muted; },
    activate: audio,
    setMuted(value: boolean) {
      muted = value;
      if (value) stopRumble();
      try { localStorage.setItem(STORAGE_KEY, value ? "1" : "0"); } catch { /* Storage is optional. */ }
      // Switching the sound on is a tap, so the music may start straight away.
      if (value) music.stop(); else audio();
    },
    /** Departure chime. */
    start() { play("depart"); },
    /** Rolling noise for the current speed (m/s) and brake force (m/s²); call every frame. */
    run(speed: number, brake: number) {
      if (muted || disposed) return;
      if (!rumble) startRumble();
      if (!rumble || !ctx) return;
      if (ctx.currentTime - rumbleUpdateAt < 0.05) return;
      rumbleUpdateAt = ctx.currentTime;
      const level = Math.min(1, speed / 22);
      rumble.gain.gain.setTargetAtTime(rumble.level * (.12 + level * .88 + Math.min(.3, brake * .25)), ctx.currentTime, .08);
      rumble.source.playbackRate.setTargetAtTime(.7 + level * .45, ctx.currentTime, .08);
      rumble.filter.frequency.setTargetAtTime(300 + level * 2700 + brake * 500, ctx.currentTime, .08);
    },
    quiet() { rumbleUpdateAt = -Infinity; if (rumble && ctx) rumble.gain.gain.setTargetAtTime(0, ctx.currentTime, .15); },
    /** One step of the brake handle; higher notches click lower. */
    notch(notch: number, emergency: boolean) {
      if (emergency) { play("notch", { rate: .7 }); play("emergency"); vibrate([20, 30, 20]); return; }
      play("notch", { rate: 1.1 - notch * .05 }); vibrate(8);
    },
    /** The forced emergency brake after the time limit. */
    alarm() { play("alarm"); vibrate([40, 40, 40]); },
    /** The train stands: the brakes let out air, then a station chime when it
     * stopped close or a plain door chime when it did not. */
    stopped(good: boolean) { play("hiss"); play(good ? "arrive" : "doors", { at: .35 }); },
    dispose() { music.dispose(); disposed = true; stopRumble(); clips.close(); if (ctx) void ctx.close().catch(() => {}); },
  };
}
export type SubwaySound = ReturnType<typeof createSubwaySound>;
