/** The small movements of the 수다방: they show where a message, an answer or a reaction
 * comes from and goes to. Nothing here is needed to use the room. */
import { useRef, type TouchEvent } from "react";
import { anim, fadeIn, popIn } from "../motion";

/** A short tick in the hand, on phones that can. */
export const buzz = () => { try { navigator.vibrate?.(8); } catch { /* Unsupported. */ } };

const linesOf = (log: HTMLElement) => [...log.querySelectorAll<HTMLElement>("[data-key]")];
export interface Look { keys: Set<string>; /** Not yet with the server. */ waiting: Set<string> }
export function look(log: HTMLElement): Look {
  const lines = linesOf(log);
  return { keys: new Set(lines.map(line => line.dataset.key!)), waiting: new Set(lines.filter(line => "waiting" in line.dataset).map(line => line.dataset.key!)) };
}
/** What is on the screen now and was not at the last look. Older messages that came in above do not count. */
export function newLines(log: HTMLElement, { keys }: Look) {
  const lines = linesOf(log), known = lines.findIndex(line => keys.has(line.dataset.key!));
  return lines.filter((line, index) => index > known && !keys.has(line.dataset.key!));
}
/** The conversation glides up to make room, and each new bubble grows out of its tail. */
export function welcome(log: HTMLElement, fresh: HTMLElement[], glide: boolean) {
  // Coming back to a room full of news: it is simply there.
  if (!fresh.length || fresh.length > 4) return;
  const lines = linesOf(log), last = fresh.at(-1)!, before = lines[lines.indexOf(fresh[0]!) - 1];
  if (glide && before) {
    const room = last.getBoundingClientRect().bottom - before.getBoundingClientRect().bottom;
    anim(log, [{ translate: `0 ${room}px` }, { translate: "0 0" }], { dur: 300, fill: "none" });
  }
  for (const line of fresh) {
    const group = line.closest(".chat-group")!, own = group.classList.contains("mine");
    anim(line.querySelector(".chat-bubble"), [{ scale: ".8", translate: own ? "0 14px" : "-6px 6px", opacity: 0 }, { scale: "1", translate: "0 0", opacity: 1 }],
      { dur: 380, ease: "spring", fill: "backwards" });
    if (!own && line === group.querySelector("[data-key]")) popIn(group.querySelector(".avatar"), { fill: "backwards" });
  }
}
/** The time appears as a message has reached the others. */
export function arrived(log: HTMLElement, { waiting }: Look) {
  for (const line of linesOf(log)) if (waiting.has(line.dataset.key!) && !("waiting" in line.dataset)) fadeIn(line.querySelector(".chat-time"), { fill: "none" });
}
/** The arrow flies off with the message, and the next one comes up. */
export const launch = (arrow: Element | null | undefined) => anim(arrow, [
  { translate: "0 0", opacity: 1 }, { translate: "0 -26px", opacity: 0, offset: .42 },
  { translate: "0 24px", opacity: 0, offset: .43 }, { translate: "0 0", opacity: 1 },
], { dur: 420, fill: "none" });

export const FLIGHT_MS = 380;
/** A reaction flies from the menu to its place under the message. */
export function fly(src: string, from: DOMRect, to: DOMRect) {
  const ghost = document.createElement("img"), half = from.width / 2;
  const at = (rect: DOMRect) => ({ x: rect.left + rect.width / 2 - half, y: rect.top + rect.height / 2 - half });
  const a = at(from), b = at(to);
  ghost.src = src; ghost.alt = ""; ghost.className = "chat-flying"; ghost.width = ghost.height = from.width;
  document.body.appendChild(ghost);
  const flight = anim(ghost, [
    { translate: `${a.x}px ${a.y}px`, scale: "1" },
    { translate: `${(a.x + b.x) / 2}px ${Math.min(a.y, b.y) - 18}px`, scale: "1.2", offset: .45 },
    { translate: `${b.x}px ${b.y}px`, scale: String(18 / from.width) },
  ], { dur: FLIGHT_MS, ease: "inOut" });
  const land = () => ghost.remove();
  if (flight) flight.finished.then(land, land); else land();
}

/** How far a line is pulled before letting go answers it. */
const ANSWER_AT = 52;
/** Pulling a line to the left answers it, as in KakaoTalk. Up and down still scrolls (touch-action). */
export function useSwipe(answer: (id: number) => void) {
  // One gesture for the whole room. The second finger can land on a different line.
  const drag = useRef<{ line: HTMLElement; finger: number; x: number; y: number; pulling: boolean; armed: boolean } | null>(null);
  const release = () => {
    if (!drag.current) return;
    const { line } = drag.current;
    drag.current = null;
    line.removeAttribute("data-pulling");
    line.removeAttribute("data-armed");
    line.style.removeProperty("--pulled");
    line.style.removeProperty("--pull");
  };
  return {
    release,
    onTouchStart: ({ target, touches }: TouchEvent<HTMLElement>) => {
      release();
      if (touches.length !== 1 || !(target instanceof Element)) return;
      const line = target.closest<HTMLElement>(".chat-line[data-id]"), finger = touches[0]!;
      if (line) drag.current = { line, finger: finger.identifier, x: finger.clientX, y: finger.clientY, pulling: false, armed: false };
    },
    onTouchMove: ({ touches }: TouchEvent<HTMLElement>) => {
      const start = drag.current;
      if (!start) return;
      if (touches.length !== 1 || touches[0]!.identifier !== start.finger) return release();
      const { line } = start, x = start.x - touches[0]!.clientX, y = Math.abs(touches[0]!.clientY - start.y);
      if (!start.pulling) {
        if (Math.max(Math.abs(x), y) < 10) return;
        if (x < y * 1.5) return release();
        start.pulling = true;
        line.toggleAttribute("data-pulling", true);
      }
      const by = Math.max(0, x - 10), armed = by >= ANSWER_AT;
      if (armed && !start.armed) buzz();
      start.armed = armed;
      line.toggleAttribute("data-armed", armed);
      // Past the point it takes more and more to go further.
      line.style.setProperty("--pulled", `${-(armed ? ANSWER_AT + (by - ANSWER_AT) * .25 : by)}px`);
      line.style.setProperty("--pull", String(Math.min(1, by / ANSWER_AT)));
    },
    onTouchEnd: ({ touches, changedTouches }: TouchEvent<HTMLElement>) => {
      const start = drag.current;
      release();
      if (start?.armed && !touches.length && changedTouches[0]?.identifier === start.finger) answer(Number(start.line.dataset.id));
    },
    onTouchCancel: release,
  };
}
