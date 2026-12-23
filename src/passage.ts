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

let latest: ViewTransition | null = null;
/** Draws the next screen. `change` has been called by the time of the next frame. */
export function passTo({ how }: Passage, change: () => void) {
  if (!covering() || document.visibilityState !== "visible" || (how !== "rise" && how !== "drop")) { change(); return; }
  const root = document.documentElement;
  const passage = document.startViewTransition(() => flushSync(change));
  latest = passage;
  root.dataset.passage = how;
  // Interrupted by the next change, or not possible after all: the screen is there either way.
  passage.ready.catch(() => {});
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
