import { flushSync } from "react-dom";
import { anim, arrive, reduced, turn } from "./motion";

/** How one screen takes another's place, in the manner of the escape room:
 * `rise`   a deeper screen comes up over the one it was opened from,
 * `drop`   and goes back down, uncovering it;
 * `turn`   a neighbour (the next tab) comes in from its side;
 * `appear` anything else: only its parts come up. */
export interface Passage { how: "rise" | "drop" | "turn" | "appear"; side?: 1 | -1 }

/** Both screens are only on show together while the browser holds a picture of
 * the old one (Safari 18, Chrome 111). A picture also leaves the page itself
 * alone: nothing is transformed, so fixed bars stay attached to the viewport. */
const pictures = typeof document !== "undefined" && "startViewTransition" in document;
/** The screen being changed to slides by itself, over or under the other. */
export const covering = () => pictures && !reduced();
export const passing = () => document.documentElement.dataset.passage;

const CONTROLS = "button, a, input, textarea, select, label, summary, [role=button]";
/** While the pictures move, the browser gives every press to the page's root
 * instead of the control on show under the finger. Such a press ends the
 * passage and reaches that control: what is seen is what is pressed. */
function pressThrough(passage: ViewTransition, how: "rise" | "drop") {
  const root = document.documentElement;
  const moved = (picture: "old" | "new") => new DOMMatrix(getComputedStyle(root, `::view-transition-${picture}(root)`).transform).f;
  const press = (down: PointerEvent) => {
    if (down.target !== root || !down.isPrimary || down.button) return;
    // On the old screen: that one is on its way out.
    const y = how === "rise" ? down.clientY - moved("new") : down.clientY < moved("old") ? down.clientY : -1;
    if (y < 0) return;
    passage.skipTransition();
    const control = document.elementFromPoint(down.clientX, y)?.closest<HTMLElement>(CONTROLS);
    if (!control) return;
    const over = new AbortController(), { signal } = over;
    const mine = (event: PointerEvent) => event.pointerId === down.pointerId;
    window.addEventListener("pointercancel", event => { if (mine(event)) over.abort(); }, { signal });
    window.addEventListener("pointerup", event => {
      if (!mine(event)) return;
      over.abort();
      if (Math.hypot(event.clientX - down.clientX, event.clientY - down.clientY) > 10) return;
      // The browser may still send a click of its own for this press: one is enough.
      const next = new AbortController();
      const stop = () => next.abort();
      window.addEventListener("click", own => { if (own.isTrusted) { own.stopPropagation(); own.preventDefault(); stop(); } }, { capture: true, signal: next.signal });
      window.addEventListener("pointerdown", stop, { capture: true, signal: next.signal });
      setTimeout(stop, 400);
      if (control.matches("input, textarea, select")) control.focus();
      control.click();
    }, { capture: true, signal });
  };
  passage.ready.then(() => window.addEventListener("pointerdown", press, true), () => {});
  const done = () => window.removeEventListener("pointerdown", press, true);
  passage.finished.then(done, done);
}

let latest: ViewTransition | null = null;
/** Draws the next screen. `change` has been called by the time of the next frame. */
export function passTo({ how }: Passage, change: () => void) {
  if (!covering() || document.visibilityState !== "visible" || (how !== "rise" && how !== "drop")) { change(); return; }
  const root = document.documentElement;
  const passage = document.startViewTransition(() => flushSync(change));
  latest = passage;
  root.dataset.passage = how;
  // Also takes an interruption by the next change, or a passage that is not possible after all: the screen is there either way.
  pressThrough(passage, how);
  const over = () => { if (latest === passage) { latest = null; delete root.dataset.passage; } };
  passage.finished.then(over, over);
}

const PARTS = [".page-body", ".tab-body", ".home-body"].map(body => `${body} > *`).join();
/** What a neighbour does not bring along: the control that leads to it. */
const KEPT = ".segmented";
/** The new screen has just been drawn: its own part of the passage. */
export function settleIn(screen: Element, { how, side }: Passage) {
  if (reduced()) return [anim(screen, [{ opacity: 0 }, { opacity: 1 }], { dur: 200, fill: "none" })];
  const covered = !!passing();
  if (how === "drop") return covered ? [] : [anim(screen, [{ opacity: 0 }, { opacity: 1 }], { dur: 240, ease: "inOut", fill: "none" })];
  // Only what is on show: a long page would start hundreds of animations.
  const parts = [...screen.querySelectorAll(PARTS)].filter(part => part.getBoundingClientRect().top < innerHeight);
  if (how === "turn") return turn(parts.filter(part => !part.matches(KEPT)), side);
  return arrive(parts, screen.querySelector(".cover-picture > :is(img, svg)"), covered ? 170 : 0);
}
