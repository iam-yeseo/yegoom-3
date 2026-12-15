// Deterministic train braking shared by the browser and the Worker
// (docs/plan-subway.md). Like the other game engines it uses only + - * / and
// integer math on a fixed 10 ms step, so the same inputs always stop the train
// at the same place everywhere.
//
// Units are metres, seconds and m/s². The train enters at the course's speed
// with the brake handle in N; the player moves the handle (N, B1–B7, EB) and
// the brake force follows it at a limited rate, like air filling a cylinder.
// There is no power notch: once the train stands, the run is over. Past the
// course's time limit the emergency brake is applied for the player.

export const SUBWAY_TICK_MS = 10;
const DT = SUBWAY_TICK_MS / 1000;
export const SUBWAY_NOTCHES = ['N', 'B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'EB'] as const;
export const EB_NOTCH = SUBWAY_NOTCHES.length - 1;
export const SUBWAY_WORLD = {
  /** Deceleration each notch asks for: B1–B7 are 0.5–3.5 km/h/s, EB 4.5 km/h/s. */
  decel: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4.5].map(kmhPerSecond => kmhPerSecond / 3.6),
  /** How fast the brake force builds and releases, m/s³ (N to B7 takes about a second). */
  jerk: 0.9,
  /** Rolling resistance in every notch, m/s². */
  resistance: 0.03,
  gravity: 9.8,
  /** The platform runs from this far before the stop mark to this far past it. */
  platformBefore: 195, platformPast: 5,
  /** A train this far past the mark and still moving has run through the station. */
  passBeyond: 50,
  /** The time limit is a calm stop (cruise, then `refDecel` all the way) plus `slackSec`. */
  refDecel: 0.6, slackSec: 3,
  /** Ticks allowed after the limit: the forced emergency brake always stops well inside it. */
  graceTicks: 6000,
  /** The most handle moves one run may record. */
  maxInputs: 2000,
} as const;

/** How the run ended: stopped by the player, stopped by the forced emergency
 * brake after the time limit, or ran through the station. */
export type SubwayKind = 'stop' | 'late' | 'pass';
/** One handle move: the tick it takes effect on and the notch (0 = N … 8 = EB). */
export type SubwayInput = [tick: number, notch: number];
export interface SubwayCourse {
  slot: number;
  route: SubwayRoute;
  /** Station name without "역". */
  station: string;
  /** Line colour index (drawing only). */
  line: number;
  /** Entry speed. */
  speedKmh: number; speed: number;
  /** Metres from the start to the stop mark. */
  distance: number;
  /** Gradient in ‰: positive climbs (helps the brake), negative descends. */
  grade: number;
  /** From this tick the emergency brake is applied whatever the handle says. */
  limitTicks: number;
  maxTicks: number;
}
export interface SubwayState {
  /** The next tick to simulate. */
  tick: number;
  /** Metres travelled by the train's front, and its speed. */
  x: number; v: number;
  /** Brake deceleration in effect right now (it lags behind the notch). */
  brake: number;
  notch: number;
  done: SubwayKind | null;
}
export interface SubwayResult {
  kind: SubwayKind;
  ticks: number;
  /** Where the front came to rest (or was when it ran through). */
  x: number;
  /** Whole centimetres from the stop mark: positive past it, negative short of it. */
  errorCm: number;
}

/** Each setting has a distinct station, line, approach and platform. */
export const SUBWAY_ROUTES = [
  { id: 'river', station: '당산뜻', title: '한강 철교', underground: false },
  { id: 'metro', station: '강냠', title: '도심 환승선', underground: true },
  { id: 'coast', station: '망원경', title: '해안 절벽', underground: false },
  { id: 'vault', station: '을지로삼가요', title: '아치 터널', underground: true },
  { id: 'city', station: '잠실나루토', title: '야간 고가선', underground: false },
  { id: 'depot', station: '예굼방', title: '구도심 지하선', underground: true },
] as const;
export type SubwayRoute = typeof SUBWAY_ROUTES[number];
export const SUBWAY_STATIONS = SUBWAY_ROUTES.map(route => route.station);
export const SUBWAY_LINES = SUBWAY_ROUTES.length;
const GRADES = [-6, -4, -2, 0, 0, 2, 4, 6] as const;

/** mulberry32 on 32-bit integers: identical in every JavaScript engine. */
function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (next: () => number, count: number) => Math.min(count - 1, Math.floor(next() * count));

/** The course of an hour slot: the same station, speed, distance and gradient
 * for every player in that hour. */
export function subwayCourse(slot: number): SubwayCourse {
  const next = random(Math.imul(slot + 1, 0x9e3779b1) ^ 0x5b0a7);
  // Alternate surface and tunnel. Rotate the starting pair at KST midnight
  // so the same commuter sees different stations on successive days.
  const kstHour = slot + 9;
  const line = (kstHour + 2 * Math.floor(kstHour / 24)) % SUBWAY_LINES;
  const route = SUBWAY_ROUTES[line]!;
  // Old sets already in flight must replay exactly. The first draw used to
  // select the line colour, so keep the speed, cruise and grade on draws 2–4.
  next();
  const speedKmh = 60 + pick(next, 21);
  const speed = speedKmh / 3.6;
  // 9–13 seconds of cruising before a calm brake would have to begin.
  const cruise = 9 + pick(next, 9) * 0.5;
  const grade = GRADES[pick(next, GRADES.length)]!;
  const braking = speed * speed / (2 * SUBWAY_WORLD.refDecel);
  const distance = Math.round(speed * cruise + braking);
  const calm = (distance - braking) / speed + speed / SUBWAY_WORLD.refDecel;
  const limitTicks = Math.ceil((calm + SUBWAY_WORLD.slackSec) * 1000 / SUBWAY_TICK_MS);
  return { slot, route, station: route.station, line, speedKmh, speed, distance, grade, limitTicks, maxTicks: limitTicks + SUBWAY_WORLD.graceTicks };
}

export const subwayStart = (course: SubwayCourse): SubwayState => ({ tick: 0, x: 0, v: course.speed, brake: 0, notch: 0, done: null });

/** Advances one tick. The handle must already be where it should be for this tick. */
export function subwayStep(state: SubwayState, course: SubwayCourse): void {
  if (state.done) return;
  const late = state.tick >= course.limitTicks;
  const target = SUBWAY_WORLD.decel[late ? EB_NOTCH : state.notch]!;
  const change = target - state.brake, most = SUBWAY_WORLD.jerk * DT;
  state.brake += change > most ? most : change < -most ? -most : change;
  const a = -(state.brake + SUBWAY_WORLD.resistance + SUBWAY_WORLD.gravity * course.grade / 1000);
  const v = state.v + a * DT;
  if (v <= 0) {
    // Comes to rest inside this tick: the exact distance it still rolls.
    state.x += state.v * state.v / (2 * -a);
    state.v = 0;
    state.done = late ? 'late' : 'stop';
  } else {
    state.x += (state.v + v) * 0.5 * DT;
    state.v = v;
  }
  state.tick++;
  if (!state.done && (state.x - course.distance > SUBWAY_WORLD.passBeyond || state.tick >= course.maxTicks)) state.done = 'pass';
}

export const subwayResult = (state: SubwayState, course: SubwayCourse): SubwayResult =>
  ({ kind: state.done ?? 'pass', ticks: state.tick, x: state.x, errorCm: Math.round((state.x - course.distance) * 100) + 0 });

/** The handle moves in a fixed shape, or null when they are not a valid record:
 * whole ticks in rising order, each a real notch. */
export function cleanSubwayInputs(value: unknown, course: SubwayCourse): SubwayInput[] | null {
  if (!Array.isArray(value) || value.length > SUBWAY_WORLD.maxInputs) return null;
  const inputs: SubwayInput[] = [];
  let last = -1;
  for (const entry of value as unknown[]) {
    if (!Array.isArray(entry) || entry.length !== 2) return null;
    const [tick, notch] = entry as unknown[];
    if (!Number.isInteger(tick) || !Number.isInteger(notch)) return null;
    if ((tick as number) <= last || (tick as number) > course.maxTicks || (notch as number) < 0 || (notch as number) > EB_NOTCH) return null;
    last = tick as number;
    inputs.push([tick as number, notch as number]);
  }
  return inputs;
}

/** Runs a whole record again. Moves recorded after the train has stopped change nothing. */
export function simulateRun(course: SubwayCourse, inputs: readonly SubwayInput[]): SubwayResult {
  const state = subwayStart(course);
  let next = 0;
  while (!state.done) {
    while (next < inputs.length && inputs[next]![0] <= state.tick) state.notch = inputs[next++]![1];
    subwayStep(state, course);
  }
  return subwayResult(state, course);
}

/** "+12cm" (past the mark), "−3cm" (short of it) or "0cm". */
export const subwayErrorLabel = (errorCm: number): string =>
  errorCm === 0 ? '0cm' : `${errorCm > 0 ? '+' : '−'}${Math.abs(errorCm).toLocaleString('ko-KR')}cm`;
/** Ledger reason: the game and where the train stood. */
export const subwayReason = (kind: SubwayKind, errorCm: number): string =>
  kind === 'pass' ? '초속 0cm · 무정차 통과' : `초속 0cm · 정지위치 ${subwayErrorLabel(errorCm)}`;
