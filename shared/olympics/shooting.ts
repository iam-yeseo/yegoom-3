import { isWhole, randomOf } from './math';

// 사격. Ten bullets at dolls that pop up behind three shelves. The booth is
// drawn on a 360 × 560 stage and judged on the same numbers.
export const BOOTH = {
  width: 360, height: 560, bullets: 10,
  /** Front edge of each shelf and how tall a doll standing on it is: the far shelf is the smallest. */
  shelves: [{ y: 196, doll: 100 }, { y: 336, doll: 122 }, { y: 496, doll: 146 }],
  /** Where the dolls come up: two on each shelf. */
  holes: [
    { shelf: 0, x: 96 }, { shelf: 0, x: 262 }, { shelf: 1, x: 108 }, { shelf: 1, x: 250 }, { shelf: 2, x: 92 }, { shelf: 2, x: 268 },
  ],
} as const;
export const SHOOTING = {
  /** "시작!" to the first doll; the clock starts with that doll. */
  firstMs: 900, secondLaneMs: 650,
  riseMs: 170, fallMs: 170,
  /** How long a doll stands: shorter and shorter, down to `standMin`. */
  standMs: 1_500, standStep: 70, standMin: 850, standSpread: 250,
  gapMs: 300, gapSpread: 650,
  /** The next bullet is ready this long after the last. */
  reloadMs: 280,
  /** The clock runs on while the player is away; this only bounds what a record may say. */
  maxMs: 24 * 60 * 60_000,
  points: { head: 2, chest: 2, body: 1, miss: 0 },
} as const;
/** The doll's parts as shares of its height, measured from the middle of its
 * foot: they follow the picture (public/olympics/doll.webp). */
export const DOLL = {
  head: { y: 0.781, r: 0.178 }, chest: { y: 0.39, r: 0.125 },
  /** The rest of it: the rim around the face, the plate and the foot. */
  rim: { y: 0.781, r: 0.235 }, plate: { half: 0.305, from: 0.165, to: 0.62 }, foot: { half: 0.18, from: 0, to: 0.165 },
} as const;
export type ShotZone = keyof typeof SHOOTING.points;

export interface GunInput { x: number; y: number; /** ms after "시작!" */ t: number }
export function cleanShooting(value: unknown): GunInput[] | string {
  if (!Array.isArray(value) || value.length > BOOTH.bullets) return '사격 기록이 올바르지 않아요.';
  let last = -SHOOTING.reloadMs;
  const shots: GunInput[] = [];
  for (const entry of value as (Record<string, unknown> | null)[]) {
    if (!entry || !isWhole(entry.x, 0, BOOTH.width) || !isWhole(entry.y, 0, BOOTH.height)
      || !isWhole(entry.t, last + SHOOTING.reloadMs, SHOOTING.maxMs)) return '쏜 자리와 시간이 올바르지 않아요.';
    last = entry.t;
    shots.push({ x: entry.x, y: entry.y, t: entry.t });
  }
  return shots;
}

/** A doll that is up (or on its way): `lift` 0 is hidden behind the shelf, 1 is standing. */
export interface DollView { hole: number; lift: number; hit: ShotZone | null; standing: boolean }
export interface GunResult { zone: ShotZone; points: number; hole: number | null }
interface Doll { hole: number; rise: number; down: number; hit: ShotZone | null }
interface Lane { random: () => number; holes: readonly number[]; count: number; now: Doll }

export interface Range {
  /** The dolls at this moment, far shelf first. Times never go back. */
  dolls(t: number): DollView[];
  shoot(shot: GunInput): GunResult;
}
/** The booth of one game. Two lanes of dolls come up by themselves; hitting one
 * brings its lane's next doll sooner, so a quick hand finishes sooner. */
export function openRange(seed: number): Range {
  // Each lane owns three holes, one on every shelf, so two dolls never share one.
  const lanes: Lane[] = ([[0, 3, 4], [1, 2, 5]] as const).map((holes, index) => {
    const random = randomOf((seed ^ Math.imul(index + 1, 0x9e3779b1)) >>> 0);
    const lane: Lane = { random, holes, count: 0, now: null! };
    lane.now = raise(lane, SHOOTING.firstMs + index * SHOOTING.secondLaneMs);
    return lane;
  });
  function raise(lane: Lane, at: number): Doll {
    const others = lane.holes.filter(hole => hole !== lane.now?.hole), hole = others[Math.floor(lane.random() * others.length)]!;
    const stand = Math.max(SHOOTING.standMin, SHOOTING.standMs - SHOOTING.standStep * lane.count) + Math.floor(lane.random() * SHOOTING.standSpread);
    lane.count++;
    return { hole, rise: at, down: at + SHOOTING.riseMs + stand, hit: null };
  }
  function advance(t: number) {
    for (const lane of lanes) {
      while (t >= lane.now.down + SHOOTING.fallMs) lane.now = raise(lane, lane.now.down + SHOOTING.fallMs + SHOOTING.gapMs + Math.floor(lane.random() * SHOOTING.gapSpread));
    }
  }
  return {
    dolls(t) {
      advance(t);
      return lanes.map(({ now: doll }) => {
        const lift = t < doll.rise ? 0 : t < doll.rise + SHOOTING.riseMs ? (t - doll.rise) / SHOOTING.riseMs
          : t < doll.down ? 1 : Math.max(0, 1 - (t - doll.down) / SHOOTING.fallMs);
        return { hole: doll.hole, lift, hit: doll.hit, standing: t >= doll.rise + SHOOTING.riseMs / 2 && t < doll.down };
      }).filter(view => view.lift > 0).sort((a, b) => a.hole - b.hole);
    },
    shoot({ x, y, t }) {
      advance(t);
      // A near doll stands in front of a far one.
      const targets = [...lanes].sort((a, b) => b.now.hole - a.now.hole);
      for (const { now: doll } of targets) {
        if (doll.hit || t < doll.rise + SHOOTING.riseMs / 2 || t >= doll.down) continue;
        const zone = zoneOf(doll.hole, x, y);
        if (zone === 'miss') continue;
        doll.hit = zone; doll.down = t;
        return { zone, points: SHOOTING.points[zone], hole: doll.hole };
      }
      return { zone: 'miss', points: 0, hole: null };
    },
  };
}
/** Which part of a standing doll this point is on. */
export function zoneOf(hole: number, x: number, y: number): ShotZone {
  const spot = BOOTH.holes[hole]!, shelf = BOOTH.shelves[spot.shelf]!, size = shelf.doll;
  const dx = (x - spot.x) / size, up = (shelf.y - y) / size;
  const within = (part: { y: number; r: number }) => { const dy = up - part.y; return dx * dx + dy * dy <= part.r * part.r; };
  if (within(DOLL.head)) return 'head';
  if (within(DOLL.chest)) return 'chest';
  const side = dx < 0 ? -dx : dx, on = (part: { half: number; from: number; to: number }) => side <= part.half && up >= part.from && up <= part.to;
  return within(DOLL.rim) || on(DOLL.plate) || on(DOLL.foot) ? 'body' : 'miss';
}
export interface ShootingResult { shots: GunResult[]; points: number; vital: number; complete: boolean; /** Hundredths of a second from the first doll to the tenth bullet. */ cs: number; playedMs: number }
export function judgeShooting(inputs: readonly GunInput[], seed: number): ShootingResult {
  const range = openRange(seed), shots = inputs.map(input => range.shoot(input)), last = inputs[inputs.length - 1]?.t ?? 0;
  return {
    shots, points: shots.reduce((sum, shot) => sum + shot.points, 0), vital: shots.filter(shot => shot.points === 2).length,
    complete: inputs.length === BOOTH.bullets, cs: Math.round(Math.max(0, last - SHOOTING.firstMs) / 10), playedMs: last,
  };
}
