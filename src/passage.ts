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

/** A game being played and an episode of the escape room take the whole window. */
const WHOLE = ".play-shell, .eg";
interface Column { top: number; right: number; bottom: number; left: number; round: number; shadow: { color: string; x: number; y: number; blur: number } | null }
/** Both the compact column's margins and the wide layout's header stay still.
 * A full-screen game can supply its own column (the escape room's front page). */
function columnOnShow() {
  const shell = (document.querySelector(WHOLE) ?? document).querySelector(".app-shell");
  return shell && (shell.matches(".pc-shell") || shell.getBoundingClientRect().left > 0) ? shell : null;
}
const headerBottom = (shell: Element | null) => shell?.querySelector(".pc-header")?.getBoundingClientRect().bottom ?? 0;
function measure(shell: Element | null): Column | null {
  if (!shell) return null;
  const { right, bottom, left, top: shellTop } = shell.getBoundingClientRect(), style = getComputedStyle(shell);
  // Exclude even the content scrolled underneath the sticky header from the moving picture.
  const top = headerBottom(shell) || shellTop;
  const [, color, x, y, blur] = style.boxShadow.match(/^(rgba?\(.+?\)) (-?[\d.]+)px (-?[\d.]+)px ([\d.]+)px/) ?? [];
  return { top, right, bottom, left, round: parseFloat(style.borderTopLeftRadius) || 0, shadow: color ? { color, x: +x, y: +y, blur: +blur } : null };
}
const FRAME = ["--passage-card", "--passage-away", "--passage-travel", "--passage-rest", "--passage-ground"];
const framing = typeof CSS !== "undefined" && CSS.supports("clip-path", "rect(0px 0px 0px 0px)");
const corner = (r: number, x: number, y: number) => `a${r} ${r} 0 0 1 ${x * r} ${y * r}`;
const outline = ({ top, right, bottom, left, round }: Column) => {
  const r = Math.max(0, Math.min(round, (bottom - top) / 2));
  return `M${left + r} ${top}H${right - r}${corner(r, 1, 1)}V${bottom - r}${corner(r, -1, 1)}H${left + r}${corner(r, -1, -1)}V${top + r}${corner(r, 1, -1)}z`;
};
const shadowReach = (shadow: Column["shadow"]) => 3 * (shadow?.blur ?? 0);
/** The frame's colour with the column's shadow on it, as the page draws it. */
function ground({ top, right, bottom, left, round, shadow }: Column) {
  if (!shadow) return "none";
  // A long page's column ends far below the window: only what can be seen is drawn.
  const reach = shadowReach(shadow), from = Math.max(top, -reach), to = Math.min(bottom, innerHeight + reach);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${innerWidth}" height="${innerHeight}">`
    + `<filter id="s" filterUnits="userSpaceOnUse" x="${left - reach}" y="${from - reach}" width="${right - left + 2 * reach}" height="${to - from + 2 * reach}"><feGaussianBlur stdDeviation="${shadow.blur / 2}"/></filter>`
    + `<rect x="${left + shadow.x}" y="${from + shadow.y}" width="${right - left}" height="${to - from}" rx="${round}" fill="${shadow.color}" filter="url(#s)"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}
function unframe(root: HTMLElement) {
  delete root.dataset.passageColumn;
  for (const name of FRAME) root.style.removeProperty(name);
}
/** Of the picture that moves only the column is shown: it comes up from the
 * column's lower edge, or goes down behind it, as a whole screen does at a
 * phone's. Where the old column reached further than the new one (a scrolled
 * page meets the window's top), the frame takes the new column's shape at once:
 * the old picture keeps what is inside it and the window away from it. */
function frame(how: "rise" | "drop", old: Column | null) {
  const root = document.documentElement;
  let edge = 0;
  return {
    /** Where the moving column begins in its own picture. */
    edge: () => edge,
    /** `next` is the new column as it stands in its picture. Called again each time it grows under way:
     * a page lays out the room for its bottom bar a frame or two after it is drawn. */
    set(next: Column | null) {
      const card = how === "rise" ? next : old;
      unframe(root);
      if (!card || !framing) return;
      edge = Math.max(card.top, 0);
      const travel = Math.min(card.bottom, innerHeight) - edge;
      const shape = (bottom: number) => `rect(${card.top}px ${card.right}px ${bottom}px ${card.left}px round ${card.round}px)`;
      root.style.setProperty("--passage-card", shape(card.bottom));
      root.style.setProperty("--passage-away", shape(card.bottom - travel));
      root.style.setProperty("--passage-travel", `${travel}px`);
      // Different page lengths need no new frame if the shorter column's
      // bottom corners and shadow are both below the visible window.
      const bottomInView = card.bottom - card.round - shadowReach(card.shadow) < innerHeight;
      if (how === "rise" && old && (old.top < card.top - .5 ||
          (bottomInView && old.bottom > card.bottom + .5) || Math.abs(old.left - card.left) > .5)) {
        // The old column's shadow goes with it: as far as it reaches beside the column, the frame is drawn anew.
        const far = 1e5, beside = card.shadow?.blur ?? 0;
        root.style.setProperty("--passage-rest", `path(evenodd, "M${-far} ${-far}H${far}V${far}H${-far}zM${card.left - beside} ${-far}H${card.right + beside}V${far}H${card.left - beside}z${outline(card)}")`);
        root.style.setProperty("--passage-ground", ground(card));
      }
      root.dataset.passageColumn = "";
    },
  };
}

const CONTROLS = "button, a, input, textarea, select, label, summary, [role=button]";
/** While the pictures move, the browser gives every press to the page's root
 * instead of the control on show under the finger. Such a press ends the
 * passage and reaches that control: what is seen is what is pressed.
 * `edge` answers where the moving screen begins in its own picture. */
function pressThrough(passage: ViewTransition, how: "rise" | "drop", edge: () => number) {
  const root = document.documentElement;
  const moved = (picture: "old" | "new") => new DOMMatrix(getComputedStyle(root, `::view-transition-${picture}(root)`).transform).f;
  const press = (down: PointerEvent) => {
    if (down.target !== root || !down.isPrimary || down.button) return;
    // The header is already at its destination. Only correct the moving body,
    // ignoring presses on the outgoing picture.
    let y = down.clientY;
    if (y >= headerBottom(columnOnShow())) {
      if (how === "rise") {
        y -= moved("new");
        if (y < edge()) return;
      } else if (y >= moved("old") + edge()) return;
    }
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
  const root = document.documentElement, column = frame(how, measure(columnOnShow()));
  const passage = document.startViewTransition(() => flushSync(change));
  latest = passage;
  root.dataset.passage = how;
  // Also takes an interruption by the next change, or a passage that is not possible after all: the screen is there either way.
  pressThrough(passage, how, column.edge);
  // The new column is measured once its picture is taken, and again whenever it grows under way.
  const grown = new ResizeObserver(([{ target }]) => { if (latest === passage) column.set(measure(target)); });
  passage.ready.then(() => {
    if (latest !== passage) return;
    const next = columnOnShow();
    column.set(measure(next));
    if (next && how === "rise") grown.observe(next);
  }, () => {});
  const over = () => {
    grown.disconnect();
    if (latest !== passage) return;
    latest = null;
    delete root.dataset.passage;
    unframe(root);
  };
  passage.finished.then(over, over);
}

// The desktop columns also wrap mobile cards. Stagger the cards in DOM order,
// leaving their layout containers still so a card never moves twice.
const GROUPS = ".game-panel, .quiz-open";
const PARTS = `:is(.page-body, .tab-body, .home-body, .pc-stack, ${GROUPS}) > :not(${GROUPS})`;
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
