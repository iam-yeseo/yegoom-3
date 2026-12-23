import { memo, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type Ref } from 'react';
import type { Friend } from '../../../shared/case';
import { art, type Scene } from '../pictures';
import { Courier, type Facing, type Pose } from './Courier';
import { dark, doorstep, floor, front, homes, places, returned, rooms, start, wallClock, type Place, type RoomId } from './ep01';
import { ground, inside, type Ground, type Point } from './walk';

export interface Person { id: Friend; at: Point; face: 0 | 1 | 2; label: string }
export type Mark = 'new' | 'seen' | 'ready';
/** What the rest of the game may ask of the map. */
export interface Walk { at: () => Point; put: (to: Point) => void }

const [W, H] = floor.size;
const WALK = 205, FOLLOW = 118, NEAR = 66, GRACE_MS = 1_300, HEELS_MS = 3_900;
const keys: Record<string, Point> = {
  KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, -1], KeyS: [0, 1],
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
};
const clamp = (n: number, low: number, high: number) => Math.min(Math.max(n, low), high);
const px = (n: number) => `calc(var(--k) * ${n}px)`;
const roomAt = (x: number, y: number): RoomId => rooms.find(r => inside(x, y - 14, r.at))?.id ?? 'hall';
const facing = (dx: number, dy: number): Facing => Math.abs(dx) > Math.abs(dy) ? dx > 0 ? 'right' : 'left' : dy > 0 ? 'down' : 'up';

/** Furniture drawn again over whoever stands behind it. Only its own small area becomes a layer. */
const pieces = front.map(([foot, outline]) => {
  const xs = outline.map(p => p[0]), ys = outline.map(p => p[1]), x = Math.min(...xs), y = Math.min(...ys);
  return { foot, style: {
    left: px(x), top: px(y), width: px(Math.max(...xs) - x), height: px(Math.max(...ys) - y),
    backgroundSize: `${px(W)} ${px(H)}`, backgroundPosition: `${px(-x)} ${px(-y)}`,
    clipPath: `polygon(${outline.map(p => `${px(p[0] - x)} ${px(p[1] - y)}`).join(',')})`,
  } as CSSProperties };
});

const Floor = memo(function Floor() {
  return <img className="hs-floor" src={art('c1-map')} alt="" draggable={false} />;
});

export function HouseMap({ id, scene, people, mark, lit, dawn, chasing, blocked, lift, names, walk, step, heels, enter, visit, caught }: {
  id: string; scene: Scene; people: Person[]; mark: (place: Place) => Mark; lit: Partial<Record<RoomId, boolean>>;
  dawn: boolean; chasing: boolean; blocked: boolean; lift: number; names: (text: string) => string; walk: Ref<Walk>;
  step: () => void; heels: (volume: number) => void; enter: (room: RoomId) => void; visit: (place: Place) => void; caught: () => void;
}) {
  const view = useRef<HTMLDivElement>(null), world = useRef<HTMLDivElement>(null), hero = useRef<HTMLDivElement>(null);
  const goi = useRef<HTMLDivElement>(null), fear = useRef<HTMLDivElement>(null), tap = useRef<HTMLDivElement>(null), knob = useRef<HTMLDivElement>(null);
  const turn = useRef<(pose: Pose) => void>(null);
  const [near, setNear] = useState<Place | null>(null);
  const [room, setRoom] = useState<RoomId>('entrance');
  const stick = useRef<Point>([0, 0]), finger = useRef<number | null>(null);
  // Read by the frame loop, so a new dialogue or a new save never restarts it.
  const now = useRef({ blocked, lift, chasing, people, step, heels, enter, visit, caught });
  now.current = { blocked, lift, chasing, people, step, heels, enter, visit, caught };
  const engine = useRef<{ wake: () => void; go: (to: Point, place?: Place) => void; put: (to: Point) => void; at: () => Point; world: (x: number, y: number) => Point; land: (g: Ground) => void; chase: () => void } | null>(null);
  useImperativeHandle(walk, () => ({ at: () => engine.current?.at() ?? start, put: to => engine.current?.put(to) }), []);
  const settled = people.map(p => p.at.join()).join(' ');

  useLayoutEffect(() => {
    // The friends are solid while they stand in the hall, and stand aside once everybody runs.
    let land: Ground = ground(floor, chasing ? [] : people.map(p => p.at));
    let x = start[0], y = start[1];
    try {
      const saved = JSON.parse(sessionStorage.getItem('escape.house') ?? 'null');
      if (saved?.id === id && land.free(saved.x, saved.y)) [x, y] = [saved.x, saved.y];
    } catch { /* begin at the entrance */ }
    // A save opened in the middle of the chase must not begin in the chief's arms.
    if (now.current.chasing && Math.hypot(x - homes.goi.at[0], y - homes.goi.at[1]) < 120) [x, y] = returned;
    const pressed = new Set<string>();
    const cam = { x: 0, y: 0 };
    let k = 1, w = 0, h = 0, pads = [0, 0], placed = false;
    let path: Point[] = [], goal: Place | undefined, stuck = 0;
    let request = 0, last = 0, walked = 0, pose: Pose = { direction: 'down', frame: 0 };
    let beside: Place | null = null, here: RoomId | '' = '';
    let gx = homes.goi.at[0], gy = homes.goi.at[1], trail: Point[] = [], rest = GRACE_MS, look = 0, heard = 0, dread = -1, held = false;
    const depths = [...pieces.map(p => p.foot)];
    const depth = (foot: number) => 2 * [...depths, ...now.current.people.map(p => p.at[1])].filter(d => d <= foot).length + 1;

    const stand = (frame: number, direction = pose.direction) => {
      if (frame !== pose.frame || direction !== pose.direction) turn.current?.(pose = { direction, frame });
    };
    function drawHero() {
      const el = hero.current!;
      el.style.transform = `translate3d(${x * k}px,${y * k}px,0)`;
      el.style.zIndex = String(depth(y));
      let best = NEAR, closest: Place | null = null;
      for (const p of places) {
        const person = p.who && now.current.people.find(who => who.id === p.who);
        const d = person ? Math.min(Math.hypot(person.at[0] - x, person.at[1] - y), now.current.chasing ? Infinity : Math.hypot(p.stand[0] - x, p.stand[1] - y))
          : Math.hypot(p.stand[0] - x, p.stand[1] - y);
        if (d < best) { best = d; closest = p; }
      }
      if (closest !== beside) setNear(beside = closest);
      const r = roomAt(x, y);
      if (r !== here) { setRoom(here = r); now.current.enter(r); }
    }
    /** Returns whether the camera is still on its way. */
    function drawCamera(dt: number) {
      const vw = w / k, vh = h / k, side = 24;
      const tx = vw >= W + side * 2 ? (W - vw) / 2 : clamp(x - vw / 2, -side, W + side - vw);
      const top = -pads[0]! / k, bottom = H + (pads[1]! + now.current.lift) / k;
      const ty = vh >= bottom - top ? (top + bottom - vh) / 2 : clamp(y - 36 - vh * .47 + now.current.lift / k * (h > w ? .5 : .3), top, bottom - vh);
      const pull = placed ? 1 - Math.pow(.86, dt / 16) : 1;
      placed = true;
      cam.x += (tx - cam.x) * pull; cam.y += (ty - cam.y) * pull;
      const far = Math.abs(tx - cam.x) + Math.abs(ty - cam.y) > .4;
      if (!far) { cam.x = tx; cam.y = ty; }
      world.current!.style.transform = `translate3d(${-cam.x * k}px,${-cam.y * k}px,0)`;
      return far;
    }
    function drawGoi(moving: boolean, dx = 0) {
      const el = goi.current;
      if (!el) return;
      const sway = moving ? Math.sin(performance.now() / 150) : 0;
      el.style.transform = `translate3d(${gx * k}px,${gy * k}px,0) rotate(${sway * 2.4}deg)`;
      el.style.zIndex = String(depth(gy));
      if (dx) el.classList.toggle('left', dx < 0);
    }
    function slide(dx: number, dy: number) {
      const fx = x, fy = y;
      if (land.free(x + dx, y + dy)) { x += dx; y += dy; }
      else if (land.free(x + dx, y)) x += dx;
      else if (land.free(x, y + dy)) y += dy;
      return Math.hypot(x - fx, y - fy);
    }
    function follow(dt: number) {
      if (held) return;
      const distance = Math.hypot(x - gx, y - gy);
      const next = Math.round(clamp(1 - (distance - 60) / 420, 0, 1) * 10) / 10;
      if (next !== dread) fear.current!.style.opacity = String(dread = next);
      if ((rest -= dt) > 0) { drawGoi(false); return; }
      if ((heard -= dt) <= 0) { heard = HEELS_MS; now.current.heels(clamp(1.1 - distance / 700, .18, 1)); }
      if ((look -= dt) <= 0 || !trail.length) { look = 350; trail = land.route([gx, gy], [x, y]); }
      let left = FOLLOW * dt / 1000, dx = 0;
      while (left > 0 && trail.length) {
        const [tx, ty] = trail[0]!, d = Math.hypot(tx - gx, ty - gy);
        if (d <= left) { gx = tx; gy = ty; left -= d; trail.shift(); continue; }
        dx = tx - gx; gx += dx / d * left; gy += (ty - gy) / d * left; left = 0;
      }
      drawGoi(true, dx);
      if (Math.hypot(x - gx, y - gy) < 36) { path = []; goal = undefined; held = true; now.current.caught(); }
    }
    function frame(t: number) {
      request = 0;
      const dt = last ? Math.min(t - last, 48) : 16; last = t;
      const { blocked, chasing } = now.current;
      let dx = 0, dy = 0, busy = false;
      if (!blocked) {
        for (const code of pressed) { dx += keys[code]![0]; dy += keys[code]![1]; }
        dx += stick.current[0]; dy += stick.current[1];
        let arrive = false;
        const reach = WALK * dt / 1000, push = Math.hypot(dx, dy);
        if (push >= .12) {
          path = []; goal = undefined;
          const scale = reach / Math.max(push, 1); dx *= scale; dy *= scale;
        } else {
          dx = dy = 0;
          while (path.length) {
            const d = Math.hypot(path[0]![0] - x, path[0]![1] - y);
            if (d > reach) { dx = (path[0]![0] - x) / d * reach; dy = (path[0]![1] - y) / d * reach; break; }
            const [tx, ty] = path.shift()!;
            if (land.free(tx, ty)) { x = tx; y = ty; }
            arrive = !path.length;
          }
        }
        if (dx || dy) {
          const moved = slide(dx, dy), stride = Math.floor(walked / 34);
          walked += moved;
          if (stride !== Math.floor(walked / 34)) now.current.step();
          stuck = path.length && moved < reach * .2 ? stuck + 1 : 0;
          if (stuck > 12) { path = []; goal = undefined; stuck = 0; }
          stand(moved > .05 ? [1, 0, 2, 0][Math.floor(walked / 17) % 4]! : 0, facing(dx, dy));
          drawHero(); busy = true;
        } else stand(0);
        if (chasing) { follow(dt); busy = true; }
        if (arrive) {
          drawHero();
          const to = goal; goal = undefined;
          if (to) greet(to);
        }
        busy ||= path.length > 0 || pressed.size > 0 || finger.current !== null;
      } else stand(0);
      const drifting = drawCamera(dt);
      if (busy || drifting) request ||= requestAnimationFrame(frame); else { last = 0; save(); }
    }
    function greet(place: Place) {
      const person = place.who && now.current.people.find(p => p.id === place.who);
      const [tx, ty] = person ? person.at : place.mark;
      stand(0, facing(tx - x, ty - y));
      now.current.visit(place);
    }
    /** The chief starts from the door again, after a polite pause. */
    function back() {
      [gx, gy] = homes.goi.at; trail = []; rest = GRACE_MS; look = heard = 0; dread = -1; held = false;
      fear.current!.style.opacity = '0'; drawGoi(false); drawHero();
    }
    const wake = () => { request ||= requestAnimationFrame(frame); };
    const save = () => { try { sessionStorage.setItem('escape.house', JSON.stringify({ id, x, y })); } catch { /* optional */ } };
    function halt() { pressed.clear(); stick.current = [0, 0]; finger.current = null; path = []; if (knob.current) knob.current.style.transform = ''; save(); wake(); }
    function resize() {
      const box = view.current!; w = box.clientWidth; h = box.clientHeight;
      k = Math.max(.86, Math.min(1.3, w / 760), Math.min(2, Math.max(w / W, h / H)));
      const touch = matchMedia('(any-pointer: coarse)').matches;
      pads = [92, touch && h > w ? 176 : 84];
      box.style.setProperty('--k', String(k)); placed = false;
      drawHero(); drawGoi(false); drawCamera(16);
    }
    engine.current = {
      wake, at: () => [x, y], land: g => { land = g; },
      world: (cx, cy) => { const r = view.current!.getBoundingClientRect(); return [(cx - r.left) / k + cam.x, (cy - r.top) / k + cam.y]; },
      put: to => { [x, y] = to; path = []; goal = undefined; stand(0, 'down'); back(); save(); wake(); },
      chase: back,
      go(to, place) {
        const person = place?.who && now.current.people.find(p => p.id === place.who);
        if (place && (beside === place || person && Math.hypot(person.at[0] - x, person.at[1] - y) < NEAR)) { path = []; greet(place); return; }
        if (person && now.current.chasing) to = [person.at[0] - 34, person.at[1]];
        path = land.route([x, y], to); goal = place; stuck = 0;
        const end = path[path.length - 1];
        if (!place && end) {
          const ring = tap.current!;
          ring.style.left = end[0] * k + 'px'; ring.style.top = end[1] * k + 'px';
          ring.classList.remove('on'); void ring.offsetWidth; ring.classList.add('on');
        }
        wake();
      },
    };
    const down = (e: KeyboardEvent) => {
      const free = document.activeElement === document.body || !document.activeElement;
      if (['KeyE', 'Space', 'Enter'].includes(e.code) && free && beside && !now.current.blocked && !e.repeat) { e.preventDefault(); path = []; greet(beside); return; }
      if (now.current.blocked || !keys[e.code] || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault(); pressed.add(e.code); wake();
    };
    const up = (e: KeyboardEvent) => { pressed.delete(e.code); };
    const observer = new ResizeObserver(resize);
    observer.observe(view.current!); resize();
    window.addEventListener('keydown', down); window.addEventListener('keyup', up);
    window.addEventListener('blur', halt); window.addEventListener('pagehide', halt); document.addEventListener('visibilitychange', halt);
    return () => {
      cancelAnimationFrame(request); observer.disconnect(); save(); engine.current = null;
      window.removeEventListener('keydown', down); window.removeEventListener('keyup', up);
      window.removeEventListener('blur', halt); window.removeEventListener('pagehide', halt); document.removeEventListener('visibilitychange', halt);
    };
  }, [id]);
  useEffect(() => { engine.current?.land(ground(floor, chasing ? [] : people.map(p => p.at))); engine.current?.chase(); engine.current?.wake(); }, [settled, chasing]);
  useEffect(() => { engine.current?.wake(); }, [blocked, lift, scene.ready]);

  function moveStick(e: PointerEvent<HTMLDivElement>) {
    if (e.pointerId !== finger.current) return;
    const box = e.currentTarget.getBoundingClientRect(), max = box.width * .31;
    const dx = e.clientX - box.left - box.width / 2, dy = e.clientY - box.top - box.height / 2, far = Math.max(max, Math.hypot(dx, dy));
    stick.current = [dx / far, dy / far];
    knob.current!.style.transform = `translate(${dx / far * max}px,${dy / far * max}px)`;
    engine.current?.wake();
  }
  const letGo = (e: PointerEvent) => {
    if (e.pointerId !== finger.current) return;
    finger.current = null; stick.current = [0, 0]; knob.current!.style.transform = '';
  };
  const feet = [...pieces.map(p => p.foot), ...people.map(p => p.at[1])];
  const layer = (foot: number) => 2 * feet.filter(f => f < foot).length + 2;
  const unlit = (r: RoomId) => !!dark[r] && !lit[r] && room !== r;
  const act = (place: Place) => { if (!blocked) engine.current?.go(place.stand, place); };
  return <>
    <div className={'hs-view' + (dawn ? ' dawn' : '')} ref={view} onClick={e => {
      if (blocked || (e.target as Element).closest('button')) return;
      engine.current?.go(engine.current.world(e.clientX, e.clientY));
    }}>
      <div className="hs-world" ref={world} style={{ width: px(W), height: px(H) }}>
        <Floor />
        <div className="hs-edge" />
        {dawn && <svg className="hs-hands" viewBox="-24 -24 48 48" aria-hidden="true" style={{ left: px(wallClock[0] - 24), top: px(wallClock[1] - 24), width: px(48), height: px(48) }}>
          <path d="M0 0V13M0 0V-18" /></svg>}
        <div className="hs-tap" ref={tap} />
        {pieces.map((p, i) => <div key={i} className="hs-front" style={{ ...p.style, backgroundImage: `url("${art('c1-map')}")`, zIndex: layer(p.foot) }} />)}
        {people.map(p => <div key={p.id} className={'hs-person ' + p.id} style={{ left: px(p.at[0]), top: px(p.at[1]), height: px(homes[p.id].tall), zIndex: layer(p.at[1]) }}>
          <img src={art(`c1-${p.id}${p.face}`)} alt="" /></div>)}
        {chasing && <div ref={goi} className="hs-person goi" style={{ height: px(homes.goi.tall) }}><img src={art('c1-goi2')} alt="뒤따라오는 고이 실장" /></div>}
        <Courier hero={hero} turn={turn} />
        {(Object.keys(dark) as RoomId[]).map(r => {
          const [x1, y1, x2, y2] = dark[r]!, info = rooms.find(room => room.id === r)!;
          return <div key={r} className={'hs-dark' + (unlit(r) ? '' : ' lit')} style={{ left: px(x1), top: px(y1), width: px(x2 - x1), height: px(y2 - y1) }}>
            <span>{info.name}</span></div>;
        })}
        {places.map(p => {
          const person = p.who && people.find(who => who.id === p.who), state = mark(p);
          const [mx, my] = person ? [person.at[0], person.at[1] - homes[person.id].tall - 14] : p.mark;
          return <button key={p.id} type="button" tabIndex={-1} aria-label={names(p.name)} disabled={blocked}
            className={`hs-mark ${state}${p === near ? ' near' : ''}${p.who ? ' talk' : ''}`} hidden={unlit(p.room) && !person}
            style={{ left: px(mx), top: px(my) }} onClick={() => act(p)}><span>{p === near && !p.who ? <img src={art('look')} alt="" /> : p.who ? <i>…</i> : null}</span></button>;
        })}
      </div>
      <div className="hs-shade" /><div className="hs-fear" ref={fear} />
      {!scene.ready && <div className="eg-loading" role={scene.failed ? 'alert' : 'status'}>
        {scene.failed ? <>그림을 받지 못했어요.<br />연결을 확인하고 다시 시도해 주세요.
          <button className="secondary-button" onClick={scene.retry}>다시 시도</button></> : '빈소를 여는 중…'}
      </div>}
    </div>
    <div className="hs-controls" hidden={blocked}>
      <div className="eg-stick" role="group" aria-label="이동 조이스틱" onPointerDown={e => {
        if (blocked || finger.current !== null) return;
        finger.current = e.pointerId; e.currentTarget.setPointerCapture(e.pointerId); moveStick(e);
      }} onPointerMove={moveStick} onLostPointerCapture={letGo} onPointerUp={letGo} onPointerCancel={letGo}><div ref={knob} /></div>
      <div className="eg-key-help"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 또는 바닥 누르기</div>
      <button type="button" className="eg-near" disabled={!near || blocked} onClick={() => near && act(near)}>
        <img src={art(near?.who ? 'c1-i-letter' : 'look')} alt="" hidden={!!near?.who} />{near ? near.who ? names('{' + near.who + '이랑} 이야기하기') : near.name + ' 살펴보기' : '가까이 가면 살펴볼 수 있어'}
      </button>
    </div>
  </>;
}
export { doorstep, returned };
