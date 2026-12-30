import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { anim, dur, reduced } from '../motion';
import { position, SIDE, type Id, type Layout, type Point, type SeatId } from './layout';
import type { places } from './useWalk';

// What moves for a moment when something has happened in the room, once and never in a loop. Only
// pictures move: where things stand, and where they can be pressed, is what the layout says.

export type Accent = { /** Another one each time. */ n: number } & (
  /** Put down somewhere else, turned, or left where there is no room for it. */
  | { kind: 'land' | 'turn' | 'tight'; id: Id }
  /** Somebody has sat down there, or has come to look at it. */
  | { kind: 'sat' | 'open'; id: keyof typeof places }
  /** Back in the cabinet. `from` is the room as it was. */
  | { kind: 'away'; id: Id; from: Layout }
  /** Other clothes, wallpaper or boards; or another size. */
  | { kind: 'style' | 'size'; from: Layout });
export type Happening = Accent extends infer A ? A extends Accent ? Omit<A, 'n'> : never : never;

/** These give way under whoever sits down. Under the others only the shadow does. */
const soft = new Set<Id>(['sofa', 'pudding', 'marsh', 'navysofa'] satisfies SeatId[]);
const lines = (colour: string) => [['1.2px', '#fff', '2.4px'], ['1px', colour, '2px']] as const;
/** The line around the chosen piece (.mr-piece[data-selected=true]), at its usual width or twice that. */
const outlined = (el: Element, wide: boolean) => lines((el as HTMLElement).dataset.valid === 'false' ? '#f47c66' : '#6fcdb0').flatMap(([usual, colour, twice]) => {
  const w = wide ? twice : usual;
  return [`${w} 0`, `-${w} 0`, `0 ${w}`, `0 -${w}`].map(at => `drop-shadow(${at} ${colour})`);
}).join(' ');

/** Plays the accent on what is drawn already. Returns what drops it: a finger that comes down finds everything in its place. */
export function useAccent(board: RefObject<HTMLElement | null>, accent: Accent | null | undefined, layout: Layout) {
  const playing = useRef<(Animation | null | undefined)[]>([]);
  const drop = () => { for (const one of playing.current) one?.cancel(); playing.current = []; };
  useLayoutEffect(() => {
    const room = board.current;
    if (!accent || !room) return;
    const all = (selector: string) => [...room.querySelectorAll<HTMLElement | SVGElement>(selector)];
    if (accent.kind === 'land') {
      const at = position(layout, accent.id), unit = room.offsetWidth / SIDE;
      // What touches the floor stays where it is, also under what stands on top of the piece.
      const own = [...all(`[data-piece="${accent.id}"], [data-parent="${accent.id}"]`),
        ...accent.id === 'shelf' ? all('.mr-shelf-dolls') : accent.id === 'drawing' ? all('.mr-picture') : []];
      playing.current = own.map(el => {
        const [left, top] = el instanceof HTMLElement ? [el.offsetLeft, el.offsetTop] : [0, 0];
        const transformOrigin = `${at.x * unit - left}px ${at.y * unit - top}px`;
        return anim(el, [{ scale: '1.025', transformOrigin }, { scale: '1', transformOrigin }], { dur: dur.s, fill: 'none' });
      });
    } else if (accent.kind === 'sat' && !reduced()) {
      const press = (el: Element, scale: string, transformOrigin = '50% 50%') =>
        anim(el, [{ scale: '1', transformOrigin }, { scale, transformOrigin, offset: .4 }, { scale: '1', transformOrigin }], { dur: dur.m, ease: 'inOut', fill: 'none' });
      playing.current = [
        ...all(`[data-shadow="${accent.id}"], [data-shadow=girl]`).map(el => press(el, '1.03')),
        ...soft.has(accent.id) ? all(`[data-piece="${accent.id}"]`).map(el => press(el, '1 .975', '50% 100%')) : [],
      ];
    } else if (accent.kind === 'turn') {
      playing.current = all(`[data-piece="${accent.id}"]`).map(el => el.animate([{ filter: outlined(el, true) }, { filter: outlined(el, false) }], { duration: dur.xs, easing: 'linear' }));
    } else if (accent.kind === 'tight') {
      playing.current = all('.mr-spot[data-ok=false]').map(el => el.animate([{ fillOpacity: 1 }, { fillOpacity: .4 }], { duration: dur.xs, easing: 'linear' }));
    }
    return drop;
  }, [accent]);
  return drop;
}

/** What was there a moment ago, over what has taken its place, until it has faded. */
export function Fading({ ms, children }: { ms: number; children: ReactNode }) {
  const layer = useRef<HTMLSpanElement>(null), [gone, leave] = useState(false);
  useLayoutEffect(() => {
    const fade = layer.current!.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms, easing: 'linear', fill: 'forwards' });
    fade.onfinish = () => leave(true);
    return () => fade.cancel();
  }, []);
  return gone ? null : <span ref={layer} className="mr-fading" aria-hidden="true">{children}</span>;
}

/** Where the floor ends, seen once more after the room has become larger or smaller. */
export function Edge({ d }: { d: string }) {
  const line = useRef<SVGPathElement>(null), [gone, leave] = useState(false);
  useLayoutEffect(() => {
    const shine = line.current!.animate([{ opacity: 0 }, { opacity: 1, offset: .35 }, { opacity: 0 }], { duration: reduced() ? dur.s : dur.m, easing: 'linear', fill: 'forwards' });
    shine.onfinish = () => leave(true);
    return () => shine.cancel();
  }, []);
  return gone ? null : <path ref={line} className="mr-edge" d={d}/>;
}

/** A narrow light that crosses the piece whose window is opening, in the piece's own shape. */
export function Shine({ src, style }: { src: string; style: CSSProperties }) {
  const light = useRef<HTMLElement>(null), [gone, leave] = useState(reduced);
  useLayoutEffect(() => {
    const cross = light.current?.animate([{ translate: '-130% 0' }, { translate: '450% 0' }], { duration: dur.m, easing: 'linear', fill: 'both' });
    if (!cross) return;
    cross.onfinish = () => leave(true);
    return () => cross.cancel();
  }, []);
  const mask = `url("${src}")`;
  return gone ? null : <span className="mr-shine" aria-hidden="true" style={{ ...style, maskImage: mask, WebkitMaskImage: mask }}><i ref={light}/></span>;
}

const percent = (n: number) => 100 * n / SIDE + '%';

/** Where she is going. A ring spreads from it once, as it is pressed. */
export function Waypoint({ at }: { at: Point }) {
  const ring = useRef<SVGEllipseElement>(null);
  useLayoutEffect(() => {
    const spread = anim(ring.current, [{ scale: '.4', opacity: .9 }, { scale: '1.6', opacity: 0 }], { dur: dur.s, ease: 'out' });
    return () => spread?.cancel();
  }, []);
  return <svg className="mr-waypoint" viewBox="0 0 96 58" aria-hidden="true" style={{ left: percent(at.x), top: percent(at.y) }}>
    <ellipse cx="48" cy="29" rx="42" ry="24" fill="none" stroke="#fff" strokeWidth="9"/>
    <ellipse cx="48" cy="29" rx="42" ry="24" fill="#8fd9c04d" stroke="#8fd9c0" strokeWidth="5"/>
    <ellipse ref={ring} className="mr-ring" cx="48" cy="29" rx="48" ry="28" fill="none" stroke="#8fd9c0" strokeWidth="6"/>
  </svg>;
}

/** How long a greeting takes to bring the hand all the way up (`useWave`). */
export const HAND_UP = 260;
/** Three short rays over the raised hand. `up` is called at the same moment. */
export function Rays({ at, up }: { at: Point; up: () => void }) {
  const rays = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      up();
      if (!reduced()) anim(rays.current, [{ scale: '.4', opacity: 0 }, { scale: '1', opacity: 1, offset: .4 }, { scale: '1.2', opacity: 0 }], { dur: dur.s, ease: 'linear', fill: 'none' });
    }, HAND_UP);
    return () => window.clearTimeout(timer);
  }, []);
  return <svg ref={rays} className="mr-rays" viewBox="0 0 28 28" aria-hidden="true" style={{ left: percent(at.x), top: percent(at.y) }}>
    <path d="M14 3v5M23 7l-3.6 3.6M5 7l3.6 3.6"/></svg>;
}

/** The tick in the note that says that something has been kept. */
export const Tick = () => <svg className="mr-tick" aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="none">
  <circle cx="9" cy="9" r="9" fill="#256f55"/><path d="m5.2 9.3 2.6 2.6 5-5.4" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/></svg>;

/** Whose room this is, for a moment as it comes into view. The title says so as well, and stays. */
export function RoomName({ children }: { children: ReactNode }) {
  const pill = useRef<HTMLParagraphElement>(null), [gone, leave] = useState(false);
  useEffect(() => {
    anim(pill.current, [{ opacity: 0, translate: '0 6px' }, { opacity: 1, translate: '0 0' }], { dur: dur.s });
    const timer = window.setTimeout(() => {
      const fade = anim(pill.current, [{ opacity: 1 }, { opacity: 0 }], { dur: dur.s, ease: 'linear' });
      if (fade) fade.onfinish = () => leave(true); else leave(true);
    }, 1200);
    return () => window.clearTimeout(timer);
  }, []);
  return gone ? null : <p ref={pill} className="mr-name" aria-hidden="true">{children}</p>;
}
