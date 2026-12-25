// Live VVVF drive and train clips (docs/subway-sound.md). The course selects the
// recording before prefetch, so the other track doesn't use mobile data.
import { EB_NOTCH, SUBWAY_WORLD } from "../../shared/subway-engine";
import { createClips, EFFECTS_VOLUME, type Clips, type ClipSet, type PlayOptions, type SoundClip } from "../audio/clips";
import { openAudio, type OpenAudio } from "../audio/context";
import { soundOff } from "../audio/game-music";
import { IgbtDrive, type DriveTarget } from "./igbt";
import workletUrl from "./igbt-worklet.ts?worker&url";

export const SUBWAY_SOUND = "yegoom3:subway:muted";
const MASTER_GAIN = .7;
const sfx = (name: string, gain: number) => ({ src: `/subway/sfx/${name}.mp3`, gain });
// All loops include 250 ms of wrapped audio at either end for MP3 decoders.
const loop = (name: string, gain: number, seconds: number) =>
  ({ ...sfx(name, gain), loop: { start: .25, end: .25 + seconds } });
export const SUBWAY_CLIPS: ClipSet = {
  depart: sfx("depart", .43), notch: sfx("notch", .76), emergency: sfx("emergency", .72),
  alarm: sfx("alarm", .26), arrive: sfx("arrive", .34), doors: sfx("doors", .64), hiss: sfx("hiss", .32),
  brake: loop("brake", .13, 4),
};
/** The page's own track; a run's effects play over it. */
export const SUBWAY_MUSIC: SoundClip = { ...loop("music", .1, 19.219), music: true };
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
    // The app's audio context outlives the run: without this the processor would never end.
    node.port.postMessage(null);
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
  let audio: OpenAudio | null = null;
  let filter: BiquadFilterNode | null = null;
  let drive: ReturnType<typeof createDrive> | null = null;
  let rumble: MotionLoop = null, friction: MotionLoop = null;
  let updatedAt = -Infinity;
  let muted = soundOff(SUBWAY_SOUND);
  let disposed = false;
  const track = underground ? loop("tunnel", .48, 6) : loop("surface", .58, 6);
  const clips = createClips({ ...SUBWAY_CLIPS, rumble: track }, { eager: !muted });

  function activate() {
    if (muted || disposed || audio) return;
    audio = openAudio(MASTER_GAIN);
    if (!audio) return;
    const { ctx, out } = audio;
    filter = ctx.createBiquadFilter(); filter.type = "lowpass"; filter.connect(out);
    clips.load(ctx);
    drive = createDrive(ctx, out);
  }
  function play(name: string, options: PlayOptions = {}) {
    if (!muted && !disposed && audio) clips.play(audio.ctx, audio.out, name, options);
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
    activate,
    setMuted(value: boolean) {
      muted = value;
      // Also silence one-shots that were scheduled just before the tap.
      audio?.out.gain.setTargetAtTime(value ? 0 : MASTER_GAIN, audio.ctx.currentTime, .01);
      if (value) stopMotion(); else activate();
    },
    start() { play("depart"); },
    /** The inverter follows the handle and wheel speed every frame. The
     * pads build and release more slowly with actual cylinder force (m/s²). */
    run(speed: number, brake: number, notch: number) {
      if (muted || disposed || !audio || !filter) return;
      drive?.run(speed * 3.6, notch);
      const ac = audio.ctx;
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
      if (pressure > 0) friction ??= clips.loop(ac, audio.out, "brake");
      if (friction) {
        const moving = Math.min(1, speed / 1.5);
        friction.amp.gain.setTargetAtTime(friction.gain * pressure * moving, now, .06);
        friction.source.playbackRate.setTargetAtTime(.48 + level * .24, now, .08);
      }
    },
    quiet() {
      updatedAt = -Infinity;
      drive?.run(0, 0);
      if (!audio) return;
      rumble?.amp.gain.setTargetAtTime(0, audio.ctx.currentTime, .12);
      friction?.amp.gain.setTargetAtTime(0, audio.ctx.currentTime, .06);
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
      disposed = true;
      stopMotion(); drive?.dispose(); clips.close();
      audio?.close();
    },
  };
}
export type SubwaySound = ReturnType<typeof createSubwaySound>;
