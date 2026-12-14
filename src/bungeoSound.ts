import { createClips } from './audio/clips';

// ElevenLabs Sound Effects v2. See docs/bungeo-audio.md for loop and mix details.
const gains = { open: .24, pour: .46, flip: .64, ready: .34, bag: .58, sell: .37, burn: .44, end: .55 };
type Cue = keyof typeof gains;
const clip = (name: string, gain: number) => ({ src: `/audio/bungeo/${name}.mp3`, gain });
const clips = {
  ...Object.fromEntries(Object.entries(gains).map(([name, gain]) => [name, clip(name, gain)])),
  sizzle: { ...clip('sizzle', .33), loop: { start: .25, end: 5.05 } },
};

function createSound() {
  const ctx = new AudioContext();
  const bank = createClips(clips, { eager: false });
  const master = ctx.createGain();
  master.connect(ctx.destination);
  bank.load(ctx);
  const last: Partial<Record<Cue, number>> = {};
  let grill: ReturnType<typeof bank.loop> = null;
  let frying = false;
  function updateGrill() {
    if (frying && !grill) {
      grill = bank.loop(ctx, master, 'sizzle');
      grill?.amp.gain.setTargetAtTime(grill.gain, ctx.currentTime, .06);
    } else if (!frying && grill) {
      grill.amp.gain.setTargetAtTime(0, ctx.currentTime, .025);
      grill.source.stop(ctx.currentTime + .15);
      grill = null;
    }
  }
  void bank.ready('sizzle').then(updateGrill);
  function visibility() {
    if (document.hidden) {
      master.gain.value = 0;
      void ctx.suspend().catch(() => {});
    } else {
      master.gain.value = 1;
      void ctx.resume().catch(() => {});
    }
  }
  document.addEventListener('visibilitychange', visibility);
  return {
    resume() {
      if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
    },
    play(name: Cue) {
      // Several molds can hit the same threshold in one frame.
      const now = performance.now();
      if (now - (last[name] ?? -Infinity) < (name === 'ready' || name === 'burn' ? 250 : 70)) return;
      last[name] = now;
      bank.play(ctx, master, name, { vary: name !== 'open' && name !== 'end', rate: name === 'open' ? .88 : 1 });
    },
    sizzle(on: boolean) {
      if (frying === on) return;
      frying = on;
      updateGrill();
    },
    dispose() {
      document.removeEventListener('visibilitychange', visibility);
      frying = false;
      grill?.source.stop();
      grill = null;
      master.disconnect();
      bank.close();
      void ctx.close().catch(() => {});
    },
  };
}

let sound: ReturnType<typeof createSound> | undefined;
let muted = false;
let cooking = false;

function activate() {
  if (muted || typeof document === 'undefined' || document.hidden) return;
  try {
    sound ??= createSound();
    sound.resume();
    sound.sizzle(cooking);
    return sound;
  } catch { /* Play remains available without Web Audio. */ }
}

export function playBungeoSound(name: Cue) {
  activate()?.play(name);
}

export function sizzleBungeo(on: boolean) {
  cooking = on;
  if (on) activate();
  else sound?.sizzle(false);
}

export function setBungeoMuted(value: boolean) {
  muted = value;
  if (muted) {
    sound?.dispose();
    sound = undefined;
  } else if (cooking) activate();
}

export function disposeBungeoSound() {
  cooking = false;
  sound?.dispose();
  sound = undefined;
}
