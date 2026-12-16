// Live VVVF drive and train clips (docs/subway-sound.md). The course selects the
// recording before prefetch, so the other track doesn't use mobile data.
import { EB_NOTCH, SUBWAY_WORLD } from "../../shared/subway-engine";
import { createClips, EFFECTS_VOLUME, type Clips, type ClipSet, type PlayOptions } from "../audio/clips";
import { createMusic } from "../audio/music";
import { IgbtDrive, type DriveTarget } from "./igbt";
import workletUrl from "./igbt-worklet.ts?worker&url";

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

/** Keep the last handle position while the local worklet loads. A pause,
 * mute or stop during loading must also reach the eventual renderer. */
function createDrive(ctx: AudioContext, master: GainNode) {
  const output = ctx.createGain();
  output.gain.value = 2 * EFFECTS_VOLUME;
  output.connect(master);
  let target: DriveTarget = { speed: 0, notch: 0 };
  let node: AudioWorkletNode | null = null;
  let fallback: ScriptProcessorNode | null = null;
  let closed = false;

  function disconnect() {
    if (!node) return;
    node.onprocessorerror = null;
    node.port.close();
    node.disconnect();
    node = null;
  }
  // Older WebKit and HTTP previews without worklets use the same stereo DSP.
  function useFallback() {
    disconnect();
    if (closed || fallback || !ctx.createScriptProcessor) return;
    try {
      const drive = new IgbtDrive(ctx.sampleRate);
      fallback = ctx.createScriptProcessor(1024, 0, 2);
      fallback.onaudioprocess = ({ outputBuffer }) => {
        drive.target = target;
        drive.render(outputBuffer.getChannelData(0), outputBuffer.getChannelData(1));
      };
      fallback.connect(output);
    } catch { /* The game's other sounds still work. */ }
  }
  async function connect() {
    if (!ctx.audioWorklet || typeof AudioWorkletNode === "undefined") return useFallback();
    // Vite emits a same-origin script, compatible with the app's script-src.
    await ctx.audioWorklet.addModule(workletUrl);
    if (closed) return;
    node = new AudioWorkletNode(ctx, "subway-igbt", { numberOfInputs: 0, outputChannelCount: [2] });
    node.onprocessorerror = useFallback;
    node.port.postMessage(target);
    node.connect(output);
  }
  void connect().catch(useFallback);
  return {
    run(speed: number, notch: number) {
      if (closed || (notch === target.notch && (!notch || speed === target.speed))) return;
      target = { speed, notch };
      node?.port.postMessage(target);
    },
    dispose() {
      closed = true;
      disconnect();
      if (fallback) { fallback.onaudioprocess = null; fallback.disconnect(); }
      output.disconnect();
    },
  };
}

export function createSubwaySound(underground = false) {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let filter: BiquadFilterNode | null = null;
  let drive: ReturnType<typeof createDrive> | null = null;
  let rumble: MotionLoop = null, friction: MotionLoop = null;
  let updatedAt = -Infinity;
  let muted = false;
  let disposed = false;
  try { muted = localStorage.getItem(STORAGE_KEY) === "1"; } catch { /* Storage is optional. */ }
  const track = underground ? loop("tunnel", .48, 6) : loop("surface", .58, 6);
  const clips = createClips({ ...SUBWAY_CLIPS, rumble: track }, { eager: !muted });
  const music = createMusic(clips);

  // Only called from the start or unmute gesture, including on iOS.
  function activate() {
    if (muted || disposed) return null;
    try {
      if (!ctx) {
        const Context = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Context) return null;
        ctx = new Context();
        master = ctx.createGain(); master.gain.value = MASTER_GAIN; master.connect(ctx.destination);
        filter = ctx.createBiquadFilter(); filter.type = "lowpass"; filter.connect(master);
        clips.load(ctx);
        drive = createDrive(ctx, master);
      }
      if (ctx.state === "suspended") void ctx.resume().catch(() => {});
      if (master) music.start(ctx, master);
      return ctx;
    } catch { return null; }
  }
  function play(name: string, options: PlayOptions = {}) {
    if (!muted && !disposed && ctx && master) clips.play(ctx, master, name, options);
  }
  function stopMotion() {
    drive?.run(0, 0);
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
    activate,
    setMuted(value: boolean) {
      muted = value;
      // Also silence one-shots that were scheduled just before the tap.
      if (master && ctx) master.gain.setTargetAtTime(value ? 0 : MASTER_GAIN, ctx.currentTime, .01);
      if (value) { stopMotion(); music.stop(); } else activate();
      try { localStorage.setItem(STORAGE_KEY, value ? "1" : "0"); } catch { /* Storage is optional. */ }
    },
    start() { play("depart"); },
    /** The inverter follows the handle and wheel speed every frame. The
     * pads build and release more slowly with actual cylinder force (m/s²). */
    run(speed: number, brake: number, notch: number) {
      if (muted || disposed || !ctx || !master || !filter) return;
      drive?.run(speed * 3.6, notch);
      const ac = ctx;
      if (ac.currentTime - updatedAt < .05) return;
      const now = updatedAt = ac.currentTime;
      const level = Math.min(1, speed / 22);
      const pressure = brake / SUBWAY_WORLD.decel[EB_NOTCH];
      // A late or missing track mustn't silence the other one.
      rumble ??= clips.loop(ac, filter, "rumble");
      if (rumble) {
        // Leave room for the motor, especially at the lighter notches.
        rumble.amp.gain.setTargetAtTime(rumble.gain * Math.sqrt(level) * (notch ? .55 : 1), now, .08);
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
      drive?.run(0, 0);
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
    dispose() {
      music.dispose(); disposed = true;
      stopMotion(); drive?.dispose(); clips.close();
      if (ctx) void ctx.close().catch(() => {});
    },
  };
}
export type SubwaySound = ReturnType<typeof createSubwaySound>;
