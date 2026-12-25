// The app's one audio context. Browsers keep a new context silent until it is
// started inside a touch, and iPhones ask that of every context separately, so
// a game that made its own could only play after a touch inside the game. This
// one is started by the app's first tap, sleeps while no game needs it, and is
// awake again as a game's page opens. A page opened straight from a link has
// had no tap yet: its music begins with the first one, anywhere on the page.

let ctx: AudioContext | null = null;
/** How many parts of the page (music, effects) have the context open. */
let users = 0;
let touched = false;
let started = false;
let listening = false;

function context() {
  if (!ctx || ctx.state === "closed") {
    const Context = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    ctx = Context ? new Context() : null;
    started = false;
  }
  return ctx;
}
/** Anything but "running" may need this: iOS reports "interrupted" after a call or Siri. */
function wake() {
  if (users && ctx && ctx.state !== "running" && !document.hidden) void ctx.resume().catch(() => {});
}
function rest() {
  if (ctx && (!users || document.hidden)) void ctx.suspend().catch(() => {});
}
function onTouch() {
  touched = true;
  if (started && !users) return;
  try {
    const ac = context();
    if (!ac || (started && ac.state === "running")) return;
    // Asked for within the touch, which is what counts, even if nothing plays yet.
    void ac.resume().then(() => { started = true; rest(); }).catch(() => {});
  } catch { /* Every game is playable without sound. */ }
}

/** Waits for the app's first tap. Called as the app starts, and by openAudio for pages of their own. */
export function listenForTouch() {
  if (listening || typeof document === "undefined") return;
  listening = true;
  for (const type of ["pointerup", "touchend", "click", "keydown"]) window.addEventListener(type, onTouch, { capture: true, passive: true });
  document.addEventListener("visibilitychange", () => document.hidden ? rest() : wake());
  window.addEventListener("pagehide", () => { if (ctx) void ctx.suspend().catch(() => {}); });
  window.addEventListener("pageshow", wake);
}

/** Opens the context for one game's music or effects; close() gives it back. Null without Web Audio. */
export function openAudio(volume = 1) {
  try {
    listenForTouch();
    const ac = context();
    if (!ac) return null;
    const out = ac.createGain();
    out.gain.value = volume;
    out.connect(ac.destination);
    users++;
    wake();
    let open = true;
    return {
      ctx: ac,
      /** Play into this instead of the context's own destination. */
      out,
      /** False until something can be heard: a cue asked for before then must not wait for the first tap. */
      get audible() { return !document.hidden && (touched || ac.state === "running"); },
      /** Fades what is left within a moment, then lets the context sleep. */
      close() {
        if (!open) return;
        open = false; users--;
        out.gain.setTargetAtTime(0, ac.currentTime, .05);
        setTimeout(() => { out.disconnect(); rest(); }, 400);
      },
    };
  } catch { return null; }
}
export type OpenAudio = NonNullable<ReturnType<typeof openAudio>>;
