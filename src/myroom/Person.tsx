import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { HAND_UP } from './accents';
import { isLoaded, load, spriteSrc } from './art';
import { around, headings, type Heading, type Layer } from './figure';
import { isRound, slope, type Point } from './layout';
import type { SitFrame, WalkFrame } from './useWalk';

/** The nearest of the eight drawn directions. A little past the halfway line she
 * keeps the one she has, so a path between two of them does not flicker. */
export function headingOf(direction: Point, previous: Heading): Heading {
  const angle = Math.atan2(direction.y / slope, direction.x) / (Math.PI / 4);
  const off = ((angle - headings.indexOf(previous) + 12) % 8) - 4;
  return Math.abs(off) < .68 ? previous : headings[(Math.round(angle) + 8) % 8]!;
}

const steps = ['walk1', 'pass', 'walk2', 'pass2'];
/** Floor pixels from one footfall to the next picture of the walk. */
const STEP = 42;
export const stepPose = (frame: WalkFrame) => steps[Math.floor(frame.travel / STEP) % steps.length]!;

/** Which way someone sitting there faces: toward the open side of the seat. */
export function seatHeading({ seat }: SitFrame): Heading {
  if (isRound(seat.id)) return 's';
  return seat.back ? seat.flip ? 'nw' : 'ne' : seat.flip ? 'sw' : 'se';
}

/** Her hand goes up and down a few times while she greets. The first time takes it a moment (`HAND_UP`). */
export function useWave(greeting: number, still: boolean) {
  const [up, setUp] = useState(false);
  useEffect(() => {
    if (!greeting) return;
    setUp(still);
    if (still) return;
    const timer = window.setInterval(() => setUp(value => !value), HAND_UP);
    return () => window.clearInterval(timer);
  }, [greeting, still]);
  return greeting ? up ? 'wave' : 'wave2' : null;
}

/** The plain picture first; the large one takes its place once it has arrived. */
export function useSharp(name: string, sharp: boolean) {
  const large = spriteSrc(name, true);
  const [, arrived] = useState(0);
  useEffect(() => {
    if (!sharp || isLoaded(large)) return;
    let live = true;
    load(large).then(() => { if (live) arrived(n => n + 1); }, () => { /* The plain picture stays. */ });
    return () => { live = false; };
  }, [sharp, large]);
  return sharp && isLoaded(large) ? large : spriteSrc(name);
}

/** One cell of a strip that holds every pose in the same direction, so that a
 * change of pose never waits for another file. */
function Strip({ layer: { name, poses }, pose, sharp, idle, style, cell: ref }: { layer: Layer; pose: string; sharp: boolean; idle: boolean; style: React.CSSProperties; cell: React.Ref<HTMLSpanElement> }) {
  const src = useSharp(name, sharp);
  // A piece of the seat neither breathes nor blinks.
  if (!poses) return <img className="mr-front" src={src} alt="" draggable={false} decoding="sync" style={style}/>;
  // The clothes have no eyes to close: they keep still while the head blinks.
  const at = Math.max(0, poses.indexOf(pose)), blink = poses.indexOf('blink');
  const cell = (index: number) => ({ width: `${100 * poses.length}%`, transform: `translateX(${-100 * index / poses.length}%)` });
  return <span ref={ref} className="mr-cell" data-breathing={idle} style={style}>
    <img src={src} alt="" draggable={false} decoding="sync" data-cells={poses.length} data-cell={at} style={cell(at)}/>
    {idle && at === 0 && blink >= 0 && <img className="mr-blink" src={src} alt="" draggable={false} decoding="sync" style={cell(blink)}/>}
  </span>;
}

/** The layers of one person on top of each other. They breathe as one, from the same point: `rest` is
 * how far down their picture it lies. */
export function Person({ layers, pose, sharp, idle, rest }: { layers: readonly Layer[]; pose: string; sharp: boolean; idle: boolean; rest: number }) {
  const [left, top, width, height] = around(layers), share = (n: number) => 100 * n + '%';
  const cells = useRef(new Map<string, HTMLSpanElement>()), worn = layers.map(({ key }) => key).join();
  // What is put on while she stands there would begin with a breath of its own.
  useLayoutEffect(() => {
    if (!idle) return;
    const breaths = [...cells.current.values()].flatMap(cell => cell.getAnimations()).filter(anim => (anim as CSSAnimation).animationName === 'mr-breath');
    const begun = breaths.flatMap(({ startTime }) => typeof startTime === 'number' ? startTime : []);
    if (begun.length) for (const breath of breaths) breath.startTime = Math.min(...begun);
  }, [idle, worn]);
  return <>{layers.map(layer => {
    const [x, y, w, h] = layer.box;
    return <Strip key={layer.key} layer={layer} pose={pose} sharp={sharp} idle={idle}
      cell={cell => { if (cell) cells.current.set(layer.key, cell); else cells.current.delete(layer.key); }} style={{
      left: share((x - left) / width), top: share((y - top) / height), width: share(w / width), height: share(h / height),
      transformOrigin: `${share((left + width / 2 - x) / w)} ${share((top + rest * height - y) / h)}` }}/>;
  })}</>;
}
