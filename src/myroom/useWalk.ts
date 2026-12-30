import { useEffect, useRef, useState } from 'react';
import { distance, seats, slope, type Layout, type Point, type SeatId } from './layout';
import { planWallVisit } from './frame';
import { planDome, planShelf } from './shelf';
import { stepWalk, walkPath } from './navigation';
import { planSeat, restoreSeat, type Seat } from './seating';
import { toward } from './words';

const speed = 380; // projected horizontal pixels per second at the artwork's native size
const floorLength = (v: Point) => Math.hypot(v.x, v.y / slope);
const zero = { x: 0, y: 0 };
/** Standing still for longer than this, in milliseconds, ends a walk. */
const PAUSE = 400;
const keys: Record<string, Point> = {
  KeyA: { x: -1, y: 0 }, ArrowLeft: { x: -1, y: 0 }, KeyD: { x: 1, y: 0 }, ArrowRight: { x: 1, y: 0 },
  KeyW: { x: 0, y: -1 }, ArrowUp: { x: 0, y: -1 }, KeyS: { x: 0, y: 1 }, ArrowDown: { x: 0, y: 1 },
};

/** What the character can walk up to and use. */
export const places = { sofa: '소파', stool: '스툴', pudding: '푸딩 소파', marsh: '마시멜로 스툴', cherrychair: '체리 의자', navysofa: '독서 소파', rattanbench: '라탄 벤치',
  shelf: '인형 진열장', dome: '유리 진열대', drawing: '캐치마인드 액자', stocks: '주식 전광판' };
export type WalkAction = keyof typeof places;
export type Visit = Exclude<WalkAction, SeatId>;
export const isSeat = (id: WalkAction): id is SeatId => (seats as readonly string[]).includes(id);
/** Shown with a dot in its colour: on the way, there, for information, not possible. */
export type Tone = 'going' | 'done' | 'info' | 'blocked';
type Target = Seat | { id: Visit };

export interface WalkFrame {
  position: Point;
  direction: Point;
  travel: number;
  path: Point[];
  target: Target | null;
}

export interface SitFrame {
  seat: Seat;
  phase: 'sitting' | 'seated' | 'rising';
  progress: number;
}

/** Where she sits, if she sat down there and still can. */
export function savedPose(room: Layout): SitFrame | null {
  const saved = room.girl.seat;
  if (!saved || !seats.includes(saved.id)) return null;
  const seat = restoreSeat(room, saved.id, saved.slot);
  return seat ? { seat, phase: 'seated', progress: 1 } : null;
}

export function useWalk(enabled: boolean, layout: Layout, arrive: (p: Point, seat?: Seat) => void, notify: (text: string, tone: Tone) => void, visit: (id: Visit) => void,
  /** Called with the first step of a walk, and not again on the way. */
  begin?: () => void) {
  const [frame, setFrame] = useState<WalkFrame | null>(null);
  const [sit, setSit] = useState(() => savedPose(layout));
  const input = useRef({ pressed: new Set<string>(), stick: zero, path: [] as Point[], target: null as Target | null });
  const motion = useRef({ frame: 0, time: 0, travel: 0, position: null as Point | null, pose: sit, moved: -Infinity });
  const current = useRef({ layout, arrive, notify, visit, begin });
  current.current = { layout, arrive, notify, visit, begin };

  function pose(next: SitFrame | null) {
    motion.current.pose = next;
    setSit(next);
  }

  function stop() {
    const m = motion.current, c = input.current;
    cancelAnimationFrame(m.frame);
    m.frame = 0;
    c.pressed.clear();
    c.stick = zero;
    c.path = [];
    c.target = null;
    setFrame(null);
    if (m.position && distance(m.position, current.current.layout.girl) > .001) current.current.arrive(m.position);
    m.position = null;
  }

  // The last walkable point is also the dismount point. Only the rendered
  // character moves onto the cushion, so the editor never sees a collision.
  function enterEdit() {
    stop();
    if (motion.current.pose) {
      current.current.arrive(motion.current.pose.seat.approach);
      pose(null);
    }
  }

  function tick(now: number) {
    const m = motion.current, control = input.current;
    const dt = Math.max(0, Math.min(now - m.time, 50)) / 1000;
    m.time = now;
    const room = current.current.layout;
    if (m.pose) {
      const { seat, phase, progress } = m.pose;
      const value = progress + (phase === 'rising' ? -dt / .28 : dt / .36);
      // A tap from right beside the chair can begin sitting in this very
      // frame. A zero time step must not resemble the end of getting up.
      if (phase === 'sitting' && value >= 1) {
        pose({ seat, progress: 1, phase: 'seated' });
        m.frame = 0;
        current.current.arrive(seat.approach, seat);
        current.current.notify(`${places[seat.id]}에 앉았어요.`, 'done');
        return;
      }
      if (phase === 'sitting' || value > 0) {
        pose({ seat, progress: value, phase });
        m.frame = requestAnimationFrame(tick);
        return;
      }
      pose(null);
      m.position = seat.approach;
    }
    const start = m.position ?? room.girl;
    let next: Point = start;
    const dest = control.path[0];
    if (dest) {
      const d = { x: dest.x - start.x, y: dest.y - start.y };
      const t = Math.min(1, speed * dt / (floorLength(d) || 1));
      next = { x: start.x + t * d.x, y: start.y + t * d.y };
      if (t === 1 || !floorLength(d)) control.path = control.path.slice(1);
    } else if (control.pressed.size || control.stick !== zero) {
      const v = { ...control.stick };
      for (const code of control.pressed) {
        v.x += keys[code].x;
        v.y += keys[code].y;
      }
      const magnitude = Math.min(1, Math.hypot(v.x, v.y));
      const scale = speed * dt * magnitude / (floorLength(v) || 1);
      next = stepWalk(room, start, { x: v.x * scale, y: v.y * scale });
    }
    if (control.target && !control.path.length) {
      if (!('approach' in control.target)) {
        const id = control.target.id;
        m.position = next;
        stop();
        current.current.visit(id);
        return;
      }
      const seat = control.target;
      m.position = seat.approach;
      stop();
      pose({ seat, phase: 'sitting', progress: 0 });
      m.frame = requestAnimationFrame(tick);
      return;
    }
    const delta = { x: next.x - start.x, y: next.y - start.y };
    const length = floorLength(delta);
    if (length > .001) {
      // Pressing somewhere else, or tapping the stick, is still the same walk.
      if (!m.travel && now - m.moved > PAUSE) current.current.begin?.();
      m.moved = now;
      m.travel += length;
      m.position = next;
      setFrame({ position: next, direction: delta, travel: m.travel, path: control.path, target: control.target });
    } else if (dt && !dest) {
      setFrame(null);
      if (m.position) {
        current.current.arrive(m.position);
        m.position = null;
      }
    }
    if (!control.path.length && !control.pressed.size && control.stick === zero) stop();
    else m.frame = requestAnimationFrame(tick);
  }

  function start() {
    const m = motion.current;
    if (m.pose && m.pose.phase !== 'rising') {
      current.current.arrive(m.pose.seat.approach);
      pose({ ...m.pose, phase: 'rising' });
    }
    if (m.frame) return;
    m.time = performance.now() - 16;
    m.travel = 0;
    tick(performance.now());
  }

  function stand() {
    stop();
    if (motion.current.pose) start();
  }

  /** There is no way to what was pressed last. She does not go on to what was pressed before it either. */
  function refuse(text: string) {
    input.current.path = [];
    input.current.target = null;
    if (!motion.current.pose) stop();
    current.current.notify(text, 'blocked');
  }

  function walkTo(point: Point, id?: WalkAction) {
    if (!enabled) return;
    const room = current.current.layout, m = motion.current;
    const from = m.pose?.seat.approach ?? m.position ?? room.girl;
    let path: Point[];
    let target: Target | null = null;
    if (id && !isSeat(id)) {
      const route = id === 'shelf' ? planShelf(room, from) : id === 'dome' ? planDome(room, from) : planWallVisit(room, from, id);
      if (!route) { refuse(`${places[id]} 앞이 막혀 있어요. 앞쪽을 비워 주세요.`); return; }
      path = route;
      target = { id };
    } else if (id) {
      const plan = planSeat(room, from, id, point);
      if (!plan) { refuse('앉을 자리가 막혀 있어요. 앞쪽을 비워 주세요.'); return; }
      if (m.pose && m.pose.seat.id === id && m.pose.seat.slot === plan.seat.slot) { stand(); return; }
      path = plan.path;
      target = plan.seat;
    } else {
      const route = walkPath(room, from, point);
      if (!route) { refuse('그쪽은 막혀 있어서 갈 수 없어요.'); return; }
      if (!route.length) { stand(); return; }
      path = route;
    }
    const c = input.current;
    if (c.path.length && target && target.id !== c.target?.id) current.current.notify(`${toward(places[target.id])} 방향을 바꿨어요.`, 'going');
    c.pressed.clear();
    c.stick = zero;
    c.path = path;
    c.target = target;
    start();
  }

  function manual() {
    input.current.path = [];
    input.current.target = null;
    start();
  }

  function steer(v: Point) {
    const c = input.current;
    if (!enabled) return;
    if (v.x || v.y) {
      c.stick = v;
      manual();
    } else if (c.stick !== zero) {
      c.stick = zero;
      if (!c.pressed.size && !motion.current.pose) stop();
    }
  }

  useEffect(() => {
    if (!enabled) return;
    const down = (e: KeyboardEvent) => {
      if (e.altKey || e.metaKey || e.ctrlKey || e.defaultPrevented) return;
      if (e.key === 'Escape') { stand(); return; }
      if (!keys[e.code]) return;
      e.preventDefault();
      if (e.repeat) return;
      input.current.pressed.add(e.code);
      manual();
    };
    const up = (e: KeyboardEvent) => {
      const c = input.current;
      if (c.pressed.delete(e.code) && !c.pressed.size && c.stick === zero && !motion.current.pose) stop();
    };
    const pause = () => {
      stop();
      if (motion.current.pose?.phase !== 'seated') pose(null);
    };
    const hide = () => { if (document.hidden) pause(); };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', pause);
    window.addEventListener('pagehide', pause);
    document.addEventListener('visibilitychange', hide);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', pause);
      window.removeEventListener('pagehide', pause);
      document.removeEventListener('visibilitychange', hide);
      // Halfway down onto a seat there is nobody left to finish it.
      pause();
    };
  }, [enabled]);

  /** Whether she moves or is about to, also when `frame` does not say so yet. */
  const busy = () => !!motion.current.frame;
  /** The room has become another one around her: she sits if she was left sitting there. */
  const settle = (room: Layout) => pose(savedPose(room));

  return { frame, sit, walkTo, steer, enterEdit, stand, busy, settle };
}
