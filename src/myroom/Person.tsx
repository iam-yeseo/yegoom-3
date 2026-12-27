import { useEffect, useState } from 'react';
import { isLoaded, load, spriteSrc, type SheetName } from './art';
import { people } from './sprites';
import { slope, type Point } from './layout';
import type { SitFrame, WalkFrame } from './useWalk';

export type Heading = 'e' | 'se' | 's' | 'sw' | 'w' | 'nw' | 'n' | 'ne';
const round: Heading[] = ['e', 'se', 's', 'sw', 'w', 'nw', 'n', 'ne'];

/** The nearest of the eight drawn directions. A little past the halfway line she
 * keeps the one she has, so a path between two of them does not flicker. */
export function headingOf(direction: Point, previous: Heading): Heading {
  const angle = Math.atan2(direction.y / slope, direction.x) / (Math.PI / 4);
  const off = ((angle - round.indexOf(previous) + 12) % 8) - 4;
  return Math.abs(off) < .68 ? previous : round[(Math.round(angle) + 8) % 8]!;
}

const steps = ['walk1', 'pass', 'walk2', 'pass2'];
/** Floor pixels from one footfall to the next picture of the walk. */
const STEP = 34;
export const stepPose = (frame: WalkFrame) => steps[Math.floor(frame.travel / STEP) % steps.length]!;

/** Which way someone sitting there faces: toward the open side of the seat. */
export function seatHeading({ seat }: SitFrame): Heading {
  if (seat.id === 'stool') return 's';
  return seat.back ? seat.flip ? 'nw' : 'ne' : seat.flip ? 'sw' : 'se';
}
export function seatSheet({ seat }: SitFrame): SheetName {
  if (seat.id === 'stool') return 'stool00';
  const turn = seat.back ? seat.flip ? 2 : 3 : seat.flip ? 1 : 0;
  return `sofa${turn}${seat.slot}` as SheetName;
}

/** Her hand goes up and down a few times while she greets. */
export function useWave(greeting: number, still: boolean) {
  const [up, setUp] = useState(false);
  useEffect(() => {
    if (!greeting) return;
    setUp(true);
    if (still) return;
    const timer = window.setInterval(() => setUp(value => !value), 260);
    return () => window.clearInterval(timer);
  }, [greeting, still]);
  return greeting ? up ? 'wave' : 'wave2' : null;
}

/** Directions arrive in the background after the room. Until then she is drawn from the front. */
export const drawn = (sheet: SheetName): SheetName => isLoaded(spriteSrc('girl-' + sheet)) ? sheet : 's';

/** One cell of a strip that holds every pose in the same direction, so that a
 * change of pose never waits for another file. */
export function Person({ sheet, pose, sharp, idle }: { sheet: SheetName; pose: string; sharp: boolean; idle: boolean }) {
  const { poses } = people[sheet] as { poses: readonly string[] };
  const at = Math.max(0, poses.indexOf(pose)), blink = poses.indexOf('blink');
  const large = spriteSrc('girl-' + sheet, true);
  const [, arrived] = useState(0);
  useEffect(() => {
    if (!sharp || isLoaded(large)) return;
    let live = true;
    load(large).then(() => { if (live) arrived(n => n + 1); }, () => { /* The plain picture stays. */ });
    return () => { live = false; };
  }, [sharp, large]);
  const src = sharp && isLoaded(large) ? large : spriteSrc('girl-' + sheet);
  const cell = (index: number) => ({ width: `${100 * poses.length}%`, transform: `translateX(${-100 * index / poses.length}%)` });
  return <span className="mr-cell" data-breathing={idle}>
    <img src={src} alt="" draggable={false} decoding="sync" data-cells={poses.length} data-cell={at} style={cell(at)}/>
    {idle && at === 0 && blink >= 0 && <img className="mr-blink" src={src} alt="" draggable={false} decoding="sync" style={cell(blink)}/>}
  </span>;
}
