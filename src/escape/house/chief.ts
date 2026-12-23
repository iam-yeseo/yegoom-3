import { inside, type Ground, type Point, type Rect } from './walk';

/** How Goi moves. No browser needed, so a night of patrols can be tested in a blink. */
export interface Chief {
  readonly at: Point;
  /** 0 to 1: how far the edges of the screen close in. */
  readonly dread: number;
  /** What he is muttering, if anything. */
  readonly says: string;
  step(dt: number, hero: Point, land: Ground): Step;
  /** Back to where he begins, after a polite pause. */
  reset(): void;
}
export interface Step { moving: boolean; dx: number; /** Volume of a footstep to play now. */ heels: number; caught: boolean }

const REACH = 36, GRACE_MS = 1_300, HEELS_MS = 3_900;
const clamp = (n: number, low: number, high: number) => Math.min(Math.max(n, low), high);
const tenth = (n: number) => Math.round(clamp(n, 0, 1) * 10) / 10;
const between = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** Walks along `path` in place, and says how far left or right it went. */
function advance(at: Point, path: Point[], reach: number) {
  let dx = 0, dy = 0;
  while (reach > 0 && path.length) {
    const to = path[0]!, d = between(to, at);
    if (d) { dx = (to[0] - at[0]) / d; dy = (to[1] - at[1]) / d; }
    if (d <= reach) { at[0] = to[0]; at[1] = to[1]; reach -= d; path.shift(); continue; }
    at[0] += dx * reach; at[1] += dy * reach; reach = 0;
  }
  return [dx, dy] as Point;
}

/** Episode 1: he knows where you are, and he never runs. */
export function pursuer(home: Point): Chief {
  const FOLLOW = 118, at: Point = [...home];
  let trail: Point[] = [], rest = GRACE_MS, look = 0, heard = 0, dread = 0, held = false;
  return {
    at, get dread() { return dread; }, says: '',
    step(dt, hero, land) {
      const still = { moving: false, dx: 0, heels: 0, caught: false };
      if (held) return still;
      const distance = between(hero, at);
      dread = tenth(1 - (distance - 60) / 420);
      if ((rest -= dt) > 0) return still;
      let heels = 0;
      if ((heard -= dt) <= 0) { heard = HEELS_MS; heels = clamp(1.1 - distance / 700, .18, 1); }
      if ((look -= dt) <= 0 || !trail.length) { look = 350; trail = land.route(at, hero); }
      const [dx] = advance(at, trail, FOLLOW * dt / 1000);
      held = between(hero, at) < REACH;
      return { moving: true, dx, heels, caught: held };
    },
    reset() { [at[0], at[1]] = home; trail = []; rest = GRACE_MS; look = heard = dread = 0; held = false; },
  };
}

/** Where light falls, and where he strolls once he gets there. */
export interface Beat {
  home: Point;
  /** Every lamp and the floor it lights. Anywhere else is dark. */
  lamps: Record<string, Rect[]>;
  rounds: Record<string, Point[]>;
  /** Tall things that hide whoever is behind them. */
  screens: Rect[];
  floor: Rect[];
}
export const SIGHT = 235, WIDTH = .92;
const STROLL = 88, BRISK = 124, CHASE = 158, TURN = 7;
export interface Watchman extends Chief {
  /** The lamps that are on, oldest first. */
  lights: string[];
  /** The lamp he is walking to: always the newest. */
  readonly target: string | undefined;
  /** The lamp whose light this spot is in, if it is on. */
  lit(p: Point): string | undefined;
  /** True while he is in that light, or on his way to it. */
  watches(lamp: string): boolean;
  readonly angle: number;
  readonly hunting: boolean;
  /** The outline of what he can see, for drawing. */
  cone(): Point[];
}
/** Episode 2: he goes to whichever light came on last, and sees nothing in the dark. */
export function watchman(beat: Beat, lights: string[]): Watchman {
  const at: Point = [...beat.home];
  let path: Point[] = [], goal = '', stop = 0, rest = GRACE_MS, look = 0, heard = 0, dread = 0, held = false;
  let angle = 0, hunting = false, lost = 0, says = '', quiet = 0, polite = 0;
  const zone = (p: Point) => Object.keys(beat.lamps).find(id => beat.lamps[id]!.some(r => inside(p[0], p[1], r)));
  const open = (x: number, y: number) => beat.floor.some(r => inside(x, y, r)) && !beat.screens.some(r => inside(x, y, r));
  const speak = (words: string) => { says = words; quiet = 1_700; };
  function clear(to: Point) {
    const steps = Math.ceil(between(at, to) / 12);
    for (let i = 1; i < steps; i++) if (!open(at[0] + (to[0] - at[0]) * i / steps, at[1] + (to[1] - at[1]) * i / steps)) return false;
    return true;
  }
  const off = (to: number) => Math.atan2(Math.sin(to - angle), Math.cos(to - angle));
  const me: Watchman = {
    at, lights, get dread() { return dread; }, get says() { return says; }, get angle() { return angle; }, get hunting() { return hunting; },
    get target() { return me.lights[me.lights.length - 1]; },
    lit: p => { const id = zone(p); return id && me.lights.includes(id) ? id : undefined; },
    watches: lamp => me.target === lamp || zone(at) === lamp && me.lights.includes(lamp) || hunting,
    step(dt, hero, land) {
      const still = { moving: false, dx: 0, heels: 0, caught: false };
      if (held) return still;
      if ((quiet -= dt) <= 0) says = '';
      polite -= dt; heard -= dt;
      const distance = between(hero, at), visible = !!me.lit(hero) && distance < SIGHT
        && (distance < 52 || Math.abs(off(Math.atan2(hero[1] - at[1], hero[0] - at[0]))) < WIDTH) && clear(hero);
      dread = tenth((1 - (distance - 60) / 330) * (hunting ? 1 : me.lit(hero) ? .6 : .35));
      if (!me.lit(hero) && distance < 50 && polite <= 0) { speak('실례합니다'); polite = 5_000; }
      if ((rest -= dt) > 0) return still;
      if (visible && !hunting) { hunting = true; rest = 420; path = []; look = 0; speak('어머'); angle = Math.atan2(hero[1] - at[1], hero[0] - at[0]); return still; }
      if (hunting) {
        lost = visible ? 0 : lost + dt;
        if (lost > 1_000) { hunting = false; lost = 0; path = []; goal = ''; rest = 900; speak('잘못 봤네요'); return still; }
        if (visible && ((look -= dt) <= 0 || !path.length)) { look = 220; path = land.route(at, hero); }
      } else {
        const target = me.target, round = target ? beat.rounds[target]! : [];
        if (target !== goal.split(':')[0]) {
          // Join the round at whichever point is nearest.
          const i = round.reduce((best, p, n) => between(p, at) < between(round[best]!, at) ? n : best, 0);
          goal = target ? target + ':' + i : ''; stop = 0; path = target ? land.route(at, round[i]!) : [];
        } else if (target && !path.length) {
          if (!stop) stop = target === 'ring' ? 1 : 1_100;
          if ((stop -= dt) <= 0) {
            const i = (Number(goal.split(':')[1]) + 1) % round.length;
            goal = target + ':' + i; stop = 0; path = land.route(at, round[i]!);
          }
        }
      }
      if (!path.length) return still;
      const speed = hunting ? CHASE : zone(at) === me.target ? STROLL : BRISK;
      const [dx, dy] = advance(at, path, speed * dt / 1000);
      if (dx || dy) { const turn = off(Math.atan2(dy, dx)), most = TURN * dt / 1000; angle += clamp(turn, -most, most); }
      let heels = 0;
      if (heard <= 0) { heard = HEELS_MS; heels = clamp(1.05 - distance / 720, .12, 1); }
      held = hunting && !!me.lit(hero) && between(hero, at) < REACH;
      return { moving: true, dx, heels, caught: held };
    },
    cone() {
      const edge: Point[] = [[...at]];
      for (let i = -8; i <= 8; i++) {
        const a = angle + WIDTH * i / 8, dx = Math.cos(a), dy = Math.sin(a);
        let far = 0;
        while (far < SIGHT && open(at[0] + dx * (far + 13), at[1] + dy * (far + 13))) far += 13;
        edge.push([at[0] + dx * far, at[1] + dy * far]);
      }
      return edge;
    },
    reset() {
      [at[0], at[1]] = beat.home; path = []; goal = says = ''; rest = GRACE_MS; stop = look = heard = dread = lost = angle = 0; held = hunting = false;
    },
  };
  return me;
}
