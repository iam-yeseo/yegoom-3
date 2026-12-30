import { useEffect, useRef, useState } from "react";
import { arrivalScrollTop, freezeScrollTop } from "./scroll-memory";

// Motion tokens and helpers from the Claude Design motion spec
// (Yegoom Motion Spec, yegoom-motion.js). Everything animates transform
// (scale / translate / rotate) or opacity through the Web Animations API, so
// it composes with layout transforms. With reduced motion, movement is dropped
// and only fades of 200ms or less remain; particles and loops are skipped.
//
// The escape room set the manner for the whole app (docs/design.md, 모션): a
// page rises and its parts come up in turn (arrive), a neighbouring page comes
// in from its side (turn), a window pops where it stands (openSheet), and a
// game begins and ends with the lights (lights).

const reducedQuery =
  typeof window !== "undefined" ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
const hasLinear =
  typeof CSS !== "undefined" && CSS.supports?.("transition-timing-function", "linear(0, 1)");

export const dur = {
  press: 120,
  xs: 150,
  s: 200,
  m: 260,
  l: 300,
  spring: 420,
  reveal: 520,
  celebrate: 1200,
} as const;
export const ease = {
  out: "cubic-bezier(.22,1,.36,1)",
  inOut: "cubic-bezier(.65,0,.35,1)",
  spring: hasLinear
    ? "linear(0, 0.157 4.3%, 0.522 10.3%, 0.82 16.5%, 1.004 23%, 1.083 28.7%, 1.094 33%, 1.071 38.3%, 1.004 50.6%, 0.988 58.5%, 0.994 71.4%, 1)"
    : "cubic-bezier(.34,1.4,.64,1)",
  linear: "linear",
} as const;
export type Ease = keyof typeof ease;
const colors = ["#FF8E7A", "#FFD866", "#8FD9C0", "#B9A3F0", "#8CC8F2", "#FFB9A6"];

export const reduced = () => !!reducedQuery?.matches;

type Frame = Keyframe & { scale?: string; translate?: string; rotate?: string };
interface Opts {
  dur?: number;
  ease?: Ease | string;
  delay?: number;
  fill?: FillMode;
  iter?: number;
}
export function anim(el: Element | null | undefined, frames: Frame[], o: Opts = {}) {
  if (!el || !("animate" in el)) return null;
  const options: KeyframeAnimationOptions = {
    duration: o.dur ?? dur.m,
    easing: ease[o.ease as Ease] ?? o.ease ?? ease.out,
    delay: o.delay ?? 0,
    fill: o.fill ?? "both",
    iterations: o.iter ?? 1,
  };
  if (reduced()) {
    if (!frames.some((f) => "opacity" in f)) return null;
    return el.animate(
      frames.map((f) => ({ opacity: f.opacity ?? 1 })),
      { ...options, duration: Math.min(Number(options.duration), 200), easing: "linear" },
    );
  }
  return el.animate(frames, options);
}
export const pop = (el: Element | null | undefined, s = 1.16, o: Opts = {}) =>
  anim(el, [{ scale: "1" }, { scale: String(s), offset: 0.35 }, { scale: "1" }], {
    dur: dur.spring,
    ease: "out",
    ...o,
  });
export const popIn = (el: Element | null | undefined, o: Opts = {}) =>
  anim(el, [{ scale: ".4", opacity: 0 }, { scale: "1", opacity: 1 }], {
    dur: dur.spring,
    ease: "spring",
    ...o,
  });
export const flip = (el: Element | null | undefined, o: Opts = {}) =>
  anim(
    el,
    [
      { transform: "perspective(240px) rotateX(-90deg)", opacity: 0 },
      { transform: "perspective(240px) rotateX(0deg)", opacity: 1 },
    ],
    { dur: dur.l, ease: "spring", ...o },
  );
export const flipY = (el: Element | null | undefined, o: Opts = {}) =>
  anim(
    el,
    [
      { transform: "perspective(300px) rotateY(90deg)", opacity: 0 },
      { transform: "perspective(300px) rotateY(0deg)", opacity: 1 },
    ],
    { dur: dur.reveal, ease: "spring", ...o },
  );
export const shake = (el: Element | null | undefined) =>
  anim(
    el,
    [
      { translate: "0 0" },
      { translate: "-9px 0" },
      { translate: "8px 0" },
      { translate: "-5px 0" },
      { translate: "3px 0" },
      { translate: "0 0" },
    ],
    { dur: dur.l, ease: "out", fill: "none" },
  );
export const rise = (el: Element | null | undefined, o: Opts = {}) =>
  anim(el, [{ translate: "0 20px", opacity: 0 }, { translate: "0 0", opacity: 1 }], {
    dur: 380,
    ease: "out",
    ...o,
  });
/** A page's parts come up one after another while its picture settles into the frame. */
export const arrive = (parts: Iterable<Element>, picture?: Element | null, from = 0) => [
  anim(picture, [{ scale: "1.16" }, { scale: "1" }], { dur: 900, delay: from, fill: "backwards" }),
  ...[...parts].map((part, i) => rise(part, { delay: from + 60 + i * 45, fill: "backwards" })),
];
/** Another page of the same place: it comes in from the side it lies on (1 right, -1 left). */
export const turn = (parts: Iterable<Element>, side = 1) => [...parts].map((part) =>
  anim(part, [{ translate: `${side * 14}px 0`, opacity: 0 }, { translate: "0 0", opacity: 1 }], { dur: dur.l, fill: "none" }));
/** The lights come up on a game that has just opened, or on the app it leaves. */
export function lights() {
  document.querySelector(".fx-lights")?.remove();
  const veil = document.createElement("div");
  veil.className = "fx-lights";
  document.body.appendChild(veil);
  const end = () => veil.remove();
  const fade = anim(veil, [{ opacity: 1 }, { opacity: 0 }], { dur: 400, ease: "inOut" });
  if (fade) fade.finished.then(end, end); else end();
}
export const fadeIn = (el: Element | null | undefined, o: Opts = {}) =>
  anim(el, [{ opacity: 0 }, { opacity: 1 }], { dur: dur.s, ...o });

const openSheets = new Map<HTMLDialogElement, () => void>();
/** Sheets that are fading out in place: how to call the fade off, and where
 * focus was before the sheet opened. */
const sheetExits = new Map<HTMLDialogElement, { cancel: () => void; focus: Element | null }>();
/** Dimmers still fading behind sheets that have closed. */
const fadingDimmers = new Set<Animation>();
let unlockPageScroll: (() => void) | null = null;
let scrollHolds = 0;

/** Freezes the page behind an overlay until the returned function is called.
 * Holds are counted: sheets and full-screen play views can open and close in
 * any order (a result dialog over a game closes together with it), and the
 * page scrolls again only when the last one lets go. */
export function holdPageScroll(): () => void {
  if (scrollHolds++ === 0) unlockPageScroll = lockPageScroll();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--scrollHolds === 0) { unlockPageScroll?.(); unlockPageScroll = null; }
  };
}

/** A full-screen game covers the app: until this is released the app behind is not
 * drawn (see data-play-open in styles.css) and its periodic refresh rests. */
export function coverApp(): () => void {
  const { dataset } = document.documentElement;
  dataset.playOpen = String(Number(dataset.playOpen ?? 0) + 1);
  return () => {
    const left = Number(dataset.playOpen ?? 1) - 1;
    if (left > 0) dataset.playOpen = String(left); else delete dataset.playOpen;
  };
}

function lockPageScroll() {
  const root = document.documentElement;
  const body = document.body;
  const scrollX = window.scrollX, scrollY = window.scrollY;
  const pageUrl = window.location.href;
  const overflowY = root.style.overflowY;
  const previous = {
    position: body.style.position, top: body.style.top, left: body.style.left,
    width: body.style.width, overflow: body.style.overflow,
  };
  // A stable gutter preserves layout, but hiding a classic root scrollbar still
  // changes clientWidth. Keep that scrollbar and freeze the body in its place.
  root.style.overflowY = root.clientWidth < window.innerWidth ? "scroll" : "hidden";
  Object.assign(body.style, {
    position: "fixed", top: `${-scrollY}px`, left: `${-scrollX}px`, width: "100%", overflow: "hidden",
  });
  freezeScrollTop(scrollY);
  return () => {
    freezeScrollTop(null);
    Object.assign(body.style, previous);
    root.style.overflowY = overflowY;
    // Route navigation gives the new screen its own position, which could not be
    // applied while the page was held. A sheet unmounting during that transition
    // must not restore the previous screen's.
    const samePage = window.location.href === pageUrl;
    window.scrollTo({ left: samePage ? scrollX : 0, top: samePage ? scrollY : arrivalScrollTop(), behavior: "instant" });
  };
}

/** Where a window starts from. */
const popped: Frame = { opacity: 0, translate: "0 5px", scale: ".94" };
/** Native dialog lifecycle shared by sheets and modals. Animate the dialog,
 * not its scrolling children, so entrance motion cannot create a scrollbar. */
export function openSheet(dialog: HTMLDialogElement): () => void {
  const existing = openSheets.get(dialog);
  if (existing) return existing;
  // Reopened while it was still fading out: drop the fade and its pending close.
  // While it fades it still holds the focus, so the place to return to is the
  // one remembered when it first opened.
  const leaving = sheetExits.get(dialog);
  leaving?.cancel();
  for (const dimmer of [...fadingDimmers]) dimmer.cancel();
  const previousFocus = leaving ? leaving.focus : document.activeElement;
  const releaseScroll = holdPageScroll();
  try {
    dialog.showModal();
  } catch (error) {
    releaseScroll();
    throw error;
  }
  // It pops where it stands, like the windows of the escape room (eg-pop).
  const entrance = anim(dialog, [popped, { opacity: 1, translate: "0 0", scale: "1" }], {
    dur: 220, ease: "ease-out", fill: "none",
  });
  // On phones the software keyboard shrinks the visual viewport but not the
  // layout viewport a window is centred in. The window reads this inset
  // (see .password-dialog) to stay above the keyboard, and a focused field is
  // brought into view once the keyboard has finished opening.
  const viewport = window.visualViewport;
  const updateInset = () => {
    if (!viewport) return;
    const inset = Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop));
    dialog.style.setProperty("--keyboard-inset", `${inset}px`);
  };
  let reveal = 0;
  const onFocus = (event: FocusEvent) => {
    const target = event.target;
    if (!(target instanceof HTMLElement) || !target.matches("input, textarea, select")) return;
    clearTimeout(reveal);
    reveal = window.setTimeout(() => { updateInset(); target.scrollIntoView({ block: "nearest" }); }, 320);
  };
  viewport?.addEventListener("resize", updateInset);
  viewport?.addEventListener("scroll", updateInset);
  dialog.addEventListener("focusin", onFocus);
  updateInset();
  // What the fade-out needs but cannot read once the sheet has left the page:
  // the dimmer's colour and how far each scrolling part had been scrolled.
  let backdrop = "";
  try {
    backdrop = getComputedStyle(dialog, "::backdrop").backgroundColor;
    if (backdrop === getComputedStyle(dialog).backgroundColor) backdrop = "";
  } catch { /* No dimmer to fade in a browser that cannot report it. */ }
  const scrolled = new Map<Element, number>();
  const onScroll = (event: Event) => {
    if (event.target instanceof Element) scrolled.set(event.target, event.target.scrollTop);
  };
  dialog.addEventListener("scroll", onScroll, { capture: true, passive: true });
  // React removes a closing sheet from the page before its effect cleanup can
  // run, sometimes a frame earlier. Watching for the removal lets the fade-out
  // start in that same frame, so the sheet never blinks away and back.
  const removal = typeof MutationObserver === "undefined" ? null : new MutationObserver(() => {
    if (!dialog.isConnected) close();
  });
  removal?.observe(document.documentElement, { childList: true, subtree: true });
  let closed = false;
  // A close event is queued: React StrictMode can already have reopened this
  // element by the time an earlier close is dispatched.
  const onClose = () => { if (!dialog.open) close(); };
  const close = () => {
    if (closed) return;
    closed = true;
    removal?.disconnect();
    dialog.removeEventListener("close", onClose);
    dialog.removeEventListener("focusin", onFocus);
    dialog.removeEventListener("scroll", onScroll, { capture: true });
    viewport?.removeEventListener("resize", updateInset);
    viewport?.removeEventListener("scroll", updateInset);
    clearTimeout(reveal);
    // Closed while still popping up: leave from where it had got to.
    const shown = entrance?.playState === "running" ? entrance.effect?.getComputedTiming().progress ?? 1 : 1;
    entrance?.cancel();
    openSheets.delete(dialog);
    leaveSheet(dialog, { shown, backdrop, scrolled, focus: previousFocus });
    releaseScroll();
    const topDialog = Array.from(openSheets.keys()).at(-1);
    if (previousFocus instanceof HTMLElement && previousFocus.isConnected && (!topDialog || topDialog.contains(previousFocus))) {
      previousFocus.focus({ preventScroll: true });
    }
  };
  openSheets.set(dialog, close);
  dialog.addEventListener("close", onClose);
  return close;
}

/** Closes a sheet with a short fade, softer than the way it came in. A sheet
 * that has already been removed from the page is shown once more, on top of
 * the page and out of reach of touch, focus and screen readers, only to fade. */
function leaveSheet(dialog: HTMLDialogElement, o: { shown: number; backdrop: string; scrolled: Map<Element, number>; focus: Element | null }) {
  const finish = () => {
    dialog.style.removeProperty("--keyboard-inset");
    if (dialog.open) dialog.close();
  };
  // Closed by the browser itself (Esc, the back gesture): it is already hidden.
  if (reduced() || !("animate" in dialog) || !dialog.open) return finish();
  const frames: Frame[] = [
    { opacity: o.shown, scale: String(0.94 + 0.06 * o.shown) },
    { opacity: 0, scale: ".96" },
  ];
  const timing = { duration: dur.xs, easing: ease.out, fill: "forwards" as const };

  if (dialog.isConnected) {
    // Still on the page (its owner only closed it): fade where it stands.
    dialog.style.pointerEvents = "none";
    const exit = dialog.animate(frames, timing);
    const cancel = () => {
      sheetExits.delete(dialog);
      dialog.style.removeProperty("pointer-events");
      exit.cancel();
    };
    const entry = { cancel, focus: o.focus };
    sheetExits.set(dialog, entry);
    exit.finished.then(() => {
      if (sheetExits.get(dialog) !== entry) return;
      finish();
      cancel();
    }, () => {});
    return;
  }

  // Close it now, as a sheet without a fade would: closing is what hands the
  // focus back, and done later it would pull the focus away from wherever the
  // player has gone since. What fades is the closed sheet, shown as a picture
  // (.sheet-exit displays it); left open it would also take the next Esc.
  finish();
  dialog.inert = true;
  const layer = document.createElement("div");
  layer.className = "sheet-exit";
  layer.setAttribute("aria-hidden", "true");
  layer.appendChild(dialog);
  document.body.appendChild(layer);
  for (const [element, top] of o.scrolled) if (dialog.contains(element)) element.scrollTop = top;
  const remove = () => layer.remove();
  const exit = dialog.animate(frames, timing);
  exit.finished.then(remove, remove);
  // The dimmer fades out with the sheet, unless another sheet is open or opens
  // meanwhile: that one brings its own dimmer, and two would darken the page.
  if (o.backdrop && openSheets.size === 0) {
    const dimmer = layer.animate([{ backgroundColor: o.backdrop }, { backgroundColor: "transparent" }], timing);
    fadingDimmers.add(dimmer);
    const forget = () => { fadingDimmers.delete(dimmer); };
    dimmer.finished.then(forget, forget);
  }
}

// Characters: static images, transform only, pivoting at the feet.
function feet(el: Element | null | undefined) {
  if (el instanceof HTMLElement || el instanceof SVGElement) el.style.transformOrigin = "50% 100%";
}
export function greet(el: Element | null | undefined, o: Opts = {}) {
  feet(el);
  return anim(
    el,
    [
      { rotate: "0deg", translate: "0 0", scale: "1 1" },
      { rotate: "0deg", translate: "0 0", scale: "1.06 .94", offset: 0.14 },
      { rotate: "-7deg", translate: "0 -18px", scale: ".97 1.04", offset: 0.38 },
      { rotate: "6deg", translate: "0 -8px", scale: "1 1", offset: 0.6 },
      { rotate: "-3deg", translate: "0 0", scale: "1.04 .96", offset: 0.8 },
      { rotate: "0deg", translate: "0 0", scale: "1 1" },
    ],
    { dur: 900, ease: "inOut", fill: "none", ...o },
  );
}
export function squishJump(el: Element | null | undefined) {
  feet(el);
  return anim(
    el,
    [
      { scale: "1 1", translate: "0 0" },
      { scale: "1.18 .8", translate: "0 0", offset: 0.18 },
      { scale: ".9 1.12", translate: "0 -38px", offset: 0.45 },
      { scale: "1 1", translate: "0 -42px", offset: 0.55 },
      { scale: "1.14 .86", translate: "0 0", offset: 0.78 },
      { scale: "1 1", translate: "0 0" },
    ],
    { dur: 680, ease: "inOut", fill: "none" },
  );
}
export function hop(el: Element | null | undefined, o: Opts = {}) {
  feet(el);
  return anim(
    el,
    [
      { scale: "1 1", translate: "0 0" },
      { scale: "1.08 .9", translate: "0 0", offset: 0.12 },
      { scale: ".95 1.07", translate: "0 -30px", offset: 0.3 },
      { scale: "1.06 .94", translate: "0 0", offset: 0.48 },
      { scale: ".96 1.05", translate: "0 -20px", offset: 0.66 },
      { scale: "1.05 .95", translate: "0 0", offset: 0.84 },
      { scale: "1 1", translate: "0 0" },
    ],
    { dur: 1000, ease: "inOut", fill: "none", ...o },
  );
}
/** Drops a character in from above and lands it with a squash. */
export function dropIn(el: Element | null | undefined, o: Opts = {}) {
  feet(el);
  return anim(
    el,
    [
      { translate: "0 -160px", scale: ".9 1.1", opacity: 0 },
      { translate: "0 0", scale: "1.16 .84", opacity: 1, offset: 0.55 },
      { translate: "0 -10px", scale: ".96 1.05", offset: 0.75 },
      { translate: "0 0", scale: "1 1", opacity: 1 },
    ],
    { dur: 900, ease: "inOut", ...o },
  );
}

/** Tweens a number with ease-out cubic; returns a cancel function. */
export function tween(from: number, to: number, ms: number, step: (v: number) => void, done?: () => void) {
  const d = reduced() ? 0 : ms;
  if (!d || from === to) {
    step(to);
    done?.();
    return () => {};
  }
  const start = performance.now();
  let id = 0;
  const tick = () => {
    const t = Math.min(1, (performance.now() - start) / d);
    step(from + (to - from) * (1 - Math.pow(1 - t, 3)));
    if (t < 1) id = requestAnimationFrame(tick);
    else done?.();
  };
  id = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(id);
}
/** The displayed value of `value`, counting from the previous value when it changes. */
/** A counting number on its way to `target`: whole steps, or tenths when the
 * target has a fraction (free-throw goals are worth half a point). */
export const countStep = (value: number, target: number) => (Number.isInteger(target) ? Math.round(value) : Math.round(value * 10) / 10);
export function useCountUp(value: number, ms = 700) {
  const [shown, setShown] = useState(value);
  const last = useRef(value);
  useEffect(() => {
    const from = last.current;
    last.current = value;
    return tween(from, value, ms, (v) => setShown(countStep(v, value)));
  }, [value, ms]);
  return shown;
}

// Effects layer: a fixed overlay over the app column for particles and toasts.
let layerEl: HTMLDivElement | null = null;
export function fxLayer() {
  if (layerEl?.isConnected) return layerEl;
  layerEl = document.createElement("div");
  layerEl.className = "fx-layer";
  layerEl.setAttribute("aria-hidden", "true");
  document.body.appendChild(layerEl);
  return layerEl;
}
function rel(el: Element) {
  const layer = fxLayer().getBoundingClientRect();
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2 - layer.left, y: r.top + r.height / 2 - layer.top };
}
function dot(x: number, y: number, size: number, color: string, round = true) {
  const d = document.createElement("div");
  d.style.cssText = `position:absolute;left:${x - size / 2}px;top:${y - size / 2}px;width:${size}px;height:${round ? size : size * 0.55}px;border-radius:${round ? "50%" : "3px"};background:${color};pointer-events:none`;
  fxLayer().appendChild(d);
  return d;
}
const at = (el: Element | null | undefined) => (el ? rel(el) : null);
export function confetti(from: Element | null | undefined, o: { n?: number; spread?: number } = {}) {
  const p = at(from);
  if (!p || reduced()) return;
  const n = o.n ?? 26;
  const spread = o.spread ?? 150;
  for (let i = 0; i < n; i++) {
    const a = (Math.PI * 2 * i) / n + Math.random() * 0.4;
    const r = spread * (0.5 + Math.random() * 0.6);
    const dx = Math.cos(a) * r;
    const dy = Math.sin(a) * r * 0.7 - 40;
    const d = dot(p.x, p.y, 7 + Math.random() * 5, colors[i % 6], i % 3 === 0);
    d.animate(
      [
        { translate: "0 0", rotate: "0deg", opacity: 1, scale: ".4" },
        { translate: `${dx}px ${dy}px`, rotate: `${Math.random() * 300}deg`, opacity: 1, scale: "1", offset: 0.45 },
        { translate: `${dx * 1.15}px ${dy + 110}px`, rotate: `${Math.random() * 500}deg`, opacity: 0, scale: ".9" },
      ],
      { duration: 1100 + Math.random() * 200, easing: "cubic-bezier(.2,.7,.4,1)", fill: "both" },
    );
    setTimeout(() => d.remove(), 1600);
  }
}
export function sparkle(from: Element | null | undefined, o: { n?: number; r?: number; color?: string; delay?: number } = {}) {
  const p = at(from);
  if (!p || reduced()) return;
  const n = o.n ?? 6;
  for (let i = 0; i < n; i++) {
    const a = (Math.PI * 2 * i) / n;
    const r = o.r ?? 34;
    const d = dot(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, 6, o.color ?? "#FFD866");
    d.animate(
      [
        { scale: "0", opacity: 0 },
        { scale: "1.3", opacity: 1, offset: 0.4 },
        { scale: "0", opacity: 0 },
      ],
      { duration: 700, delay: i * 60 + (o.delay ?? 0), easing: ease.out, fill: "both" },
    );
    setTimeout(() => d.remove(), 1600);
  }
}
/** Lilac scratch dust at a client point. */
export function crumbs(clientX: number, clientY: number) {
  if (reduced()) return;
  // The layer is fixed at the viewport's corner: client coordinates are its own,
  // and measuring it after every appended crumb forced a layout per pointer move.
  const x = clientX;
  const y = clientY;
  for (let i = 0; i < 2; i++) {
    const d = dot(x + (Math.random() - 0.5) * 20, y + (Math.random() - 0.5) * 20, 4 + Math.random() * 4, ["#D8CCF7", "#C4DFF5", "#E9E2FB"][i % 3]);
    d.animate(
      [
        { translate: "0 0", opacity: 0.9 },
        { translate: `${(Math.random() - 0.5) * 30}px ${30 + Math.random() * 30}px`, opacity: 0 },
      ],
      { duration: 600, easing: "cubic-bezier(.3,.6,.5,1)", fill: "both" },
    ).onfinish = () => d.remove();
    setTimeout(() => d.remove(), 1600);
  }
}
/** Flies gold coins from one element to another, then pops the target. */
export function coinFly(from: Element | null | undefined, to: Element | null | undefined, onArrive?: () => void, n = 6) {
  const a = at(from);
  const b = at(to);
  if (!a || !b || reduced()) {
    onArrive?.();
    return;
  }
  let first = true;
  for (let i = 0; i < n; i++) {
    const c = document.createElement("div");
    c.className = "fx-coin";
    c.textContent = "G";
    c.style.left = `${a.x - 12}px`;
    c.style.top = `${a.y - 12}px`;
    fxLayer().appendChild(c);
    const jx = (Math.random() - 0.5) * 60;
    c.animate(
      [
        { translate: "0 0", scale: ".6", opacity: 0 },
        { translate: `${jx}px ${-40 - Math.random() * 30}px`, scale: "1.1", opacity: 1, offset: 0.3 },
        { translate: `${b.x - a.x}px ${b.y - a.y}px`, scale: ".7", opacity: 1 },
      ],
      { duration: 700, delay: i * 70, easing: ease.inOut, fill: "both" },
    );
    setTimeout(() => {
      c.remove();
      pop(to, 1.12);
      if (first) {
        first = false;
        onArrive?.();
      }
    }, 700 + i * 70);
  }
}
/** A short confirmation pill near the bottom of the app column. */
export function toast(text: string, o: { hold?: number; wrap?: boolean } = {}) {
  const t = document.createElement("div");
  t.className = "fx-toast";
  if (o.wrap) t.classList.add("fx-toast-wrap");
  t.setAttribute("role", "status");
  t.innerHTML = `<span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" pathLength="1" stroke-dasharray="1" stroke-dashoffset="${reduced() ? 0 : 1}"></path></svg></span>`;
  t.appendChild(document.createTextNode(text));
  // Toasts are announced, so they live outside the aria-hidden layer.
  document.body.appendChild(t);
  // A modal dialog sits in the top layer, above any z-index: a toast raised
  // while one is open joins that layer, or it would be hidden behind it.
  if ("showPopover" in t && document.querySelector("dialog:modal")) {
    t.setAttribute("popover", "manual");
    try { t.showPopover(); } catch { t.removeAttribute("popover"); }
  }
  anim(t, [{ translate: "-50% 24px", opacity: 0, scale: ".9" }, { translate: "-50% 0", opacity: 1, scale: "1" }], {
    dur: dur.spring,
    ease: "spring",
  });
  if (!reduced())
    t.querySelector("path")?.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], {
      duration: 320,
      delay: 180,
      easing: ease.out,
      fill: "both",
    });
  setTimeout(() => {
    anim(t, [{ opacity: 1, translate: "-50% 0" }, { opacity: 0, translate: "-50% 12px" }], { dur: dur.s });
    setTimeout(() => t.remove(), 240);
  }, o.hold ?? 1700);
}

/** Global press feedback for buttons and [data-press] elements. */
export function installPressFeedback() {
  // This runs in the arcade and standalone escape room, including their dialogs.
  // A field the player types in keeps the browser's own menu: paste, spelling, the keyboard's suggestions (docs/design.md).
  document.addEventListener("contextmenu", event => {
    const field = (event.target as Element | null)?.closest?.<HTMLElement>("input, textarea, [contenteditable]:not([contenteditable=\"false\"])");
    const typed = field instanceof HTMLInputElement ? !["button", "checkbox", "color", "file", "image", "radio", "range", "reset", "submit"].includes(field.type) : !!field;
    if (!typed) event.preventDefault();
  }, true);
  const selector = "button,[data-press]";
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button !== 0) return;
      const el = (e.target as Element | null)?.closest<HTMLElement>(selector);
      if (!el || (el as HTMLButtonElement).disabled || el.closest("[data-nopress]")) return;
      const scale = el.offsetWidth > 220 ? 0.975 : 0.96;
      const shadow = getComputedStyle(el).boxShadow;
      const pressed: Keyframe = { scale: String(scale) };
      if (shadow && shadow !== "none") pressed.boxShadow = "0 2px 8px rgba(120,90,60,.10)";
      const down = reduced()
        ? el.animate([{ opacity: 1 }, { opacity: 0.82 }], { duration: 80, fill: "forwards" })
        : el.animate([{ scale: "1" }, pressed], { duration: dur.press, easing: ease.out, fill: "forwards" });
      const up = () => {
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", up);
        if (reduced()) el.animate([{ opacity: 0.82 }, { opacity: 1 }], { duration: 120 });
        else el.animate([pressed, { scale: "1" }], { duration: dur.spring, easing: ease.spring });
        down.cancel();
      };
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", up);
    },
    true,
  );
}

let touchEffectInstalled = false;
/** Small pointer feedback that leaves input, drawing, and scrolling untouched. */
export function installTouchEffect() {
  if (touchEffectInstalled) return;
  touchEffectInstalled = true;
  const excluded = "input,textarea,select,canvas,[contenteditable],[data-notouchfx]";
  const active = new Map<HTMLDivElement, { pointerId: number; remove: () => void }>();
  let lastAt = -Infinity;

  document.addEventListener("pointerdown", event => {
    if (reduced() || !event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;
    const path = event.composedPath();
    if (path.some(node => node instanceof Element && node.closest(excluded))) return;
    const now = performance.now();
    if (now - lastAt < 60) return;
    lastAt = now;
    if (active.size >= 8) active.values().next().value?.remove();

    const layer = fxLayer();
    const bounds = layer.getBoundingClientRect();
    const group = document.createElement("div");
    group.className = "fx-touch-effect";
    group.style.left = `${event.clientX - bounds.left - 22}px`;
    group.style.top = `${event.clientY - bounds.top - 22}px`;
    const ring = document.createElement("span");
    ring.className = "fx-touch-ring";
    group.appendChild(ring);
    layer.appendChild(group);
    // A body overlay paints below native dialogs. Promote only this decorative
    // group, without moving the shared FX layer or changing dialog focus.
    if ("showPopover" in group && path.some(node => node instanceof HTMLDialogElement && node.matches(":modal"))) {
      group.setAttribute("popover", "manual");
      try {
        group.showPopover();
        group.style.left = `${event.clientX - 22}px`;
        group.style.top = `${event.clientY - 22}px`;
      } catch {
        group.removeAttribute("popover");
      }
    }

    const animations: Animation[] = [];
    let removed = false;
    const remove = () => {
      if (removed) return;
      removed = true;
      window.clearTimeout(expiry);
      active.delete(group);
      group.remove();
      animations.forEach(animation => animation.cancel());
    };
    // The deadline also removes paused animations if their finish event never fires.
    const expiry = window.setTimeout(remove, 400);
    active.set(group, { pointerId: event.pointerId, remove });
    try {
      const options: KeyframeAnimationOptions = { duration: 360, easing: ease.out, fill: "both" };
      const play = (element: Element, frames: Keyframe[]) => {
        const animation = element.animate(frames, options);
        animations.push(animation);
        void animation.finished.then(remove, remove);
      };
      play(ring, [
        { transform: "scale(.2)", opacity: .7 },
        { transform: "scale(.7)", opacity: .45, offset: .5 },
        { transform: "scale(1)", opacity: 0 },
      ]);
      for (let i = 0; i < 4; i++) {
        const particle = document.createElement("span");
        particle.className = "fx-touch-dot";
        particle.style.background = colors[i];
        group.appendChild(particle);
        const angle = i * Math.PI / 2 - Math.PI / 4;
        // 18px travel + the 3px dot radius stays inside the 44px group.
        const x = Math.cos(angle) * 18;
        const y = Math.sin(angle) * 18;
        play(particle, [
          { transform: "translate(0, 0) scale(.5)", opacity: .8 },
          { transform: `translate(${x * .7}px, ${y * .7}px) scale(1)`, opacity: .8, offset: .5 },
          { transform: `translate(${x}px, ${y}px) scale(.6)`, opacity: 0 },
        ]);
      }
    } catch {
      remove();
    }
  }, { capture: true, passive: true });
  document.addEventListener("pointercancel", event => {
    for (const effect of active.values()) if (effect.pointerId === event.pointerId) effect.remove();
  }, { capture: true, passive: true });
  reducedQuery?.addEventListener("change", () => {
    if (reduced()) for (const effect of active.values()) effect.remove();
  });
}

/** Runs `fn` with the element after mount (skips when the element is missing). */
export function useMountMotion<T extends Element>(fn: (el: T) => void, deps: unknown[] = []) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (ref.current) fn(ref.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return ref;
}
/** Calls `fn` when `value` changes after the first render. */
export function useOnChange<V>(value: V, fn: (prev: V) => void) {
  const prev = useRef(value);
  useEffect(() => {
    if (Object.is(prev.current, value)) return;
    const old = prev.current;
    prev.current = value;
    fn(old);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
}
