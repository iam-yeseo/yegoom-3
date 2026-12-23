import { memo, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type PointerEvent, type Ref } from 'react';
import { catalog } from './episodes';
import type { Episode, EscapeRun } from '../../shared/escape';
import { saveKey, type RoomId } from './model';
import { art, hasArt, type Scene } from './pictures';
type Target = {id:string;x:number;y:number;label:string;art:string;seen?:boolean;ready?:boolean};

type Point = { x: number; y: number };
export type Facing = 'up' | 'down' | 'left' | 'right';
export type Pose = { direction: Facing; frame: number };
const zero = { x: 0, y: 0 };
const clamp = (n: number, low: number, high: number) => Math.min(Math.max(n, low), high);
const offsets: Record<Facing, number> = { down: 0, right: 3, left: 3, up: 6 };
const keys = ['KeyA', 'KeyD', 'KeyS', 'KeyW'];

function distance(foot: Point, spot: Target) {
  const y = spot.y < 32 ? 42 : spot.y + (spot.y < 65 ? 9 : 0);
  return Math.hypot((foot.x - spot.x) * 1.5, foot.y - y);
}

function spawn(room: RoomId, run: EscapeRun, episode: Episode) {
  try {
    const pos = JSON.parse(sessionStorage.getItem(saveKey('position', episode)) ?? 'null');
    if (pos?.id === run.id && pos.room === room && Number.isFinite(pos.x) && Number.isFinite(pos.y))
      return { x: clamp(pos.x, 18, 82), y: clamp(pos.y, 43, 93) };
  } catch { /* fall through to the entrance */ }
  if (room === 'front' && run.phase === 'chest' && !run.workshop?.completed.length) return { x: 34, y: 56 };
  return { x: 50, y: room === 'back' ? 65 : 47 };
}

/** The walker. Its picture changes several times a second, so it is drawn apart from the room. */
export function Courier({ hero, turn }: { hero: Ref<HTMLDivElement>; turn: Ref<(pose: Pose) => void> }) {
  const [pose, setPose] = useState<Pose>({ direction: 'down', frame: 0 });
  useImperativeHandle(turn, () => setPose, []);
  const standing = offsets[pose.direction], drawn = hasArt('courier' + (standing + pose.frame));
  const sprite = drawn ? standing + pose.frame : hasArt('courier' + standing) ? standing : 0;
  return <div ref={hero} className={'eg-courier facing-' + pose.direction} aria-label="배달부 모루" role="img">
    <div>
      <img src={art('courier' + sprite)} alt="" />
      {drawn && pose.frame === 2 && pose.direction !== 'left' && pose.direction !== 'right' &&
        <img className="eg-stride" src={art('courier' + sprite)} alt="" />}
    </div>
  </div>;
}

// While the walker moves, the browser works out every running animation again on each
// frame. So the drops drift three to a group, and only the group is animated. They stay
// close together: a wide group is mostly empty, and costs more to draw. Phones show the
// first three groups, which span the room by themselves.
const drifts = [[4, 2.3], [36, 3.3], [68, 2.7], [20, 1.9], [52, 3.7]].map(([left, seconds], g) => ({
  style: { animationDuration: seconds + 's', animationDelay: -g * 1.3 + 's' },
  drops: [0, 1, 2].map(n => ({ left: left! + n * 10 + '%', top: (g * 2 + n * 4) % 7 - 3 + 'cqh' })),
}));
const Weather = memo(function Weather({ effect }: { effect: string }) {
  return <div className={'eg-weather ' + effect} aria-hidden="true">{drifts.map(({ style, drops }, g) =>
    <i key={g} style={style}>{drops.map((drop, n) => <b key={n} style={drop} />)}</i>)}</div>;
});

// Input is sampled at paint time. Diagonals, touch displacement and the camera use
// room coordinates, never the size or the rotation of the physical screen.
export function Room<T extends Target>({ episode, run, room, blocked: paused, step, inspect, say, spots, effect, scene }: {
  spots:T[]; scene: Scene; effect?: string;
  episode: Episode; run: EscapeRun; room: RoomId; blocked: boolean; step: () => void; inspect: (spot: T) => void; say: (text: string) => void;
}) {
  // Only the floor and one standing pose hold the door. Other poses join as they arrive.
  const blocked = paused || !scene.ready;
  const windowRef = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null);
  const hero = useRef<HTMLDivElement>(null), knob = useRef<HTMLDivElement>(null);
  const [initial] = useState(() => spawn(room, run, episode));
  const foot = useRef(initial);
  const stick = useRef(zero), pointer = useRef<number | null>(null);
  const [near, setNear] = useState<T | null>(null);
  const turn = useRef<(pose: Pose) => void>(null), stance = useRef<Pose>({ direction: 'down', frame: 0 });
  const sound = useRef(step);
  sound.current = step;
  const id = run.id;
  function release() {
    pointer.current = null; stick.current = zero;
    if (knob.current) knob.current.style.transform = '';
  }
  // A second finger landing on the stick and leaving must not stop the walk.
  const letGo = (e: PointerEvent) => { if (e.pointerId === pointer.current) release(); };
  useLayoutEffect(() => {
    const pressed = new Set<string>();
    let request = 0, last = 0, walking = 0, width = 0, height = 0, overflow = 0;
    let beside: T | null | undefined;
    // Runs on every frame of a walk: move finished layers only, and never lay out the room.
    function paint() {
      const pos = foot.current;
      hero.current!.style.transform = 'translate3d(' + pos.x / 100 * width + 'px,' + pos.y / 100 * height + 'px,0)';
      const pan = clamp((pos.x / 100 - .5) * width + overflow / 2, 0, overflow);
      stage.current!.style.transform = 'translate3d(' + -pan + 'px,0,0)';
      let closest: T | null = null, best = 27;
      for (const spot of spots) {
        const d = distance(pos, spot);
        if (d < best) { closest = spot; best = d; }
      }
      if (closest !== beside) setNear(beside = closest);
    }
    function pose(frame: number, direction = stance.current.direction) {
      if (direction === stance.current.direction && frame === stance.current.frame) return;
      turn.current?.(stance.current = { direction, frame });
    }
    function rest() {
      pose(0);
      stage.current?.classList.remove('walking');
    }
    function resize() {
      width = stage.current!.offsetWidth; height = stage.current!.offsetHeight;
      overflow = Math.max(0, width - windowRef.current!.clientWidth);
      paint();
    }
    const observer = new ResizeObserver(resize);
    observer.observe(windowRef.current!); observer.observe(stage.current!); resize();
    function save() {
      try { sessionStorage.setItem(saveKey('position', episode), JSON.stringify({ id, room, ...foot.current })); } catch { /* optional */ }
    }
    function stop() {
      pressed.clear(); release(); save();
      cancelAnimationFrame(request); request = 0; last = 0; walking = 0;
      rest();
    }
    const down = (e: KeyboardEvent) => {
      if (!keys.includes(e.code) || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault(); pressed.add(e.code); wake();
    };
    function frameAt(t: number) {
      request = 0;
      const dt = last ? Math.min(t - last, 48) : 16; last = t;
      const dx = stick.current.x + Number(pressed.has('KeyD')) - Number(pressed.has('KeyA'));
      const dy = stick.current.y + Number(pressed.has('KeyS')) - Number(pressed.has('KeyW'));
      const length = Math.hypot(dx, dy);
      if (length < .12) {
        if (pointer.current === null && !pressed.size) stop();
        else { last = 0; rest(); }
        return;
      }
      const speed = .051 * dt / Math.max(length, 1);
      const pos = foot.current;
      const x = clamp(pos.x + dx * speed / 1.5, 18, 82), y = clamp(pos.y + dy * speed, 43, 93);
      const move = Math.hypot((x - pos.x) * 1.5, y - pos.y);
      const facing = Math.abs(dx) > Math.abs(dy) ? dx > 0 ? 'right' : 'left' : dy > 0 ? 'down' : 'up';
      stage.current!.classList.add('walking');
      if (move) {
        foot.current = { x, y }; paint();
        const phase = Math.floor(walking / 12);
        walking += move;
        if (phase !== Math.floor(walking / 12)) sound.current();
      }
      pose(move ? [1, 0, 2, 0][Math.floor(walking / 6) % 4]! : 0, facing);
      request = requestAnimationFrame(frameAt);
    }
    function wake() { if (!request) request = requestAnimationFrame(frameAt); }
    const up = (e: KeyboardEvent) => { if (pressed.delete(e.code)) wake(); };
    const blur = () => stop();
    if (!blocked) {
      kickoff.current = wake;
      window.addEventListener('keydown', down); window.addEventListener('keyup', up);
      window.addEventListener('blur', blur); window.addEventListener('pagehide', blur);
      document.addEventListener('visibilitychange', blur);
    }
    return () => {
      observer.disconnect(); kickoff.current = null; stop();
      window.removeEventListener('keydown', down); window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur); window.removeEventListener('pagehide', blur);
      document.removeEventListener('visibilitychange', blur);
    };
  }, [room, id, blocked, episode, spots]);

  const kickoff = useRef<(() => void) | null>(null);
  function moveStick(e: PointerEvent<HTMLDivElement>) {
    if (e.pointerId !== pointer.current) return;
    const rect = e.currentTarget.getBoundingClientRect(), max = rect.width * .31;
    const dx = e.clientX - rect.left - rect.width / 2, dy = e.clientY - rect.top - rect.height / 2;
    const div = Math.max(max, Math.hypot(dx, dy));
    stick.current = { x: dx / div, y: dy / div };
    knob.current!.style.transform = 'translate(' + dx / div * max + 'px,' + dy / div * max + 'px)';
    kickoff.current?.();
  }
  function interact(s: T) {
    if (blocked) return;
    if (distance(foot.current, s) > 27) { say(s.label + ' 쪽으로 더 가까이 걸어가 봐.'); return; }
    inspect(s);
  }
  return <>
    <div className="eg-window" ref={windowRef}>
      <div className="eg-scene" ref={stage}>
        <img className="eg-floor" src={art(catalog[episode][room])} draggable={false} alt={catalog[episode].rooms[room]} />
        {episode === 1 && room === 'front' && (run.workshop ? run.workshop.completed.includes('C') : run.phase !== 'chest') && <img className="eg-opened-chest" src={art('opened')} alt="열린 상자" />}
        {effect && <Weather effect={effect} />}
        {spots.map(spot => <button key={spot.id} aria-label={spot.label} type="button" disabled={blocked}
          className={'eg-spot' + (spot === near ? ' near' : '') + (spot.seen ? ' seen' : spot.ready===false?' waiting':spot.ready?' available':'') + (spot.id === 'return' ? ' return' : '')}
          style={{ left: spot.x + '%', top: spot.y + '%' }} onClick={() => interact(spot)}>
          <span>{spot === near || spot.id === 'return' ? <img alt="" src={art(spot.id === 'return' ? spot.art : 'look')} /> : null}</span>
          {spot.id === 'return' && catalog[episode].rooms.front}
        </button>)}
        <Courier hero={hero} turn={turn} />
      </div>
      {!scene.ready && <div className="eg-loading" role={scene.failed ? 'alert' : 'status'}>
        {scene.failed ? <>그림을 받지 못했어요.<br />연결을 확인하고 다시 시도해 주세요.
          <button className="secondary-button" onClick={scene.retry}>다시 시도</button></> : '방을 여는 중…'}
      </div>}
    </div>
    <div className="eg-controls">
      <div className="eg-stick" role="group" aria-label="이동 조이스틱" onPointerDown={e => {
        if (blocked || pointer.current !== null) return;
        pointer.current = e.pointerId; e.currentTarget.setPointerCapture(e.pointerId); moveStick(e);
      }} onPointerMove={moveStick} onLostPointerCapture={letGo} onPointerUp={letGo} onPointerCancel={letGo}>
        <div ref={knob} />
      </div>
      <div className="eg-key-help"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 이동</div>
      <button type="button" disabled={!near || blocked} className="eg-near" onClick={() => near && interact(near)}>
        <img src={art('look')} alt="" />{near ? near.label + ' 조사' : '반짝이는 곳에 다가가 봐'}
      </button>
    </div>
  </>;
}
