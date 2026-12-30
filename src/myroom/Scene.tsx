import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type HTMLAttributes, type PointerEvent, type ReactNode } from 'react';
import { dollImage } from '../../shared/dolls';
import { dur } from '../motion';
import { Edge, Fading, Rays, Shine, useAccent, Waypoint, type Accent } from './accents';
import { boxOf, floorOf, glass, inRoom, isLoaded, shadow, spriteSrc, wallsOf, type Box, type Looks, type ShadowArea } from './art';
import type { Doll } from './dolls';
import { floorings, wallpapers } from '../../shared/room-looks';
import { around, handOf, isHere, seated as sitting, seatShade, standing, type Heading, type Layer } from './figure';
import { headingOf, Person, seatHeading, stepPose, useSharp, useWave } from './Person';
import type { Picture } from './picture';
import { useRoomSound } from './sound';
import { isSeat, places, type SitFrame, type WalkFrame, type WalkAction, type Visit } from './useWalk';
import { SIDE, board, corners, distance, footprint, ids, move, piece, point, position, rugs, slope, stacking, tile, type Layout, type Point, type Id } from './layout';
import { dollSpots, domeSpot } from './sprites';

/** Moved by x and y, where the whole picture is SIDE wide whatever the size of the room. */
type Camera = { scale: number; x: number; y: number };
export const homeCamera: Camera = { scale: 1, x: 0, y: 0 };
export function camera(scale: number, x: number, y: number): Camera {
  scale = Math.max(.75, Math.min(2.5, scale));
  const limit = Math.max(0, (scale - 1) * SIDE / 2);
  const clamp = (v: number) => Math.max(-limit, Math.min(limit, v));
  return { scale, x: clamp(x), y: clamp(y) };
}

const percent = (x: number) => (100 * x / SIDE) + '%';
const place = ({ x, y }: Point, [left, top, width, height]: Box): CSSProperties => ({
  left: percent(x + left), top: percent(y + top), width: percent(width), height: percent(height),
});
function center(a: Point, b: Point) { return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }
const outline = (points: Point[]) => points.map(p => `${p.x},${p.y}`).join(' ');

/** What depends on how large the room is. */
function shell(size: number) {
  const { x, y, side } = board(size), { back, left, right, front, top, leftTop, rightTop } = corners(size);
  const clip = (...points: Point[]) => `polygon(${points.map(p => `${percent(p.x)} ${percent(p.y)}`).join()})`;
  // Shadows end where the floor or the wall they fall on ends.
  const areas: Record<ShadowArea, string> = {
    floor: clip(back, right, front, left),
    left: clip(top, back, right, front, left, leftTop),
    right: clip(top, rightTop, right, front, left, back),
    room: clip(top, rightTop, right, front, left, leftTop),
  };
  /** The lines each way that the editor lays over the floor. */
  const lines = Array.from({ length: size + 1 }, (_, i) => {
    const [a, b, c, d] = [point(i, 0), point(i, size), point(0, i), point(size, i)];
    return `M${a.x} ${a.y}L${b.x} ${b.y}M${c.x} ${c.y}L${d.x} ${d.y}`;
  }).join('');
  // Everything in the room keeps its 1254px coordinates. Only the square they are
  // measured in becomes a smaller part of the picture as the room grows around it.
  const share = (n: number) => 100 * n / side + '%';
  const frame: CSSProperties = { left: share(-x), top: share(-y), width: share(SIDE), height: share(SIDE) };
  /** The soft patch on the ground under the room. */
  const under: CSSProperties = { left: percent(left.x), top: percent(left.y + 41), width: percent(right.x - left.x), height: percent(.3835 * (right.x - left.x)) };
  const edge = `M${left.x} ${left.y}L${front.x} ${front.y}L${right.x} ${right.y}`;
  return { x, y, side, areas, lines, frame, under, edge };
}

/** Where the selected piece stands: its tiles on the floor, or its outline on the wall. */
function Spot({ layout, id, ok }: { layout: Layout; id: Id; ok: boolean }) {
  const p = layout[id], { kind, width, height } = piece(id);
  if (p.parent) return null;
  if (kind === 'wall') {
    const half = width / 2, tilt = Math.sign(p.x - 625) * 42.5 / 73.5, tall = (height - width * 42.5 / 73.5) / 2;
    return <polygon className="mr-spot" data-ok={ok} points={outline([
      { x: p.x - half, y: p.y - half * tilt - tall }, { x: p.x + half, y: p.y + half * tilt - tall },
      { x: p.x + half, y: p.y + half * tilt + tall }, { x: p.x - half, y: p.y - half * tilt + tall }])}/>;
  }
  const { u, v } = tile(p), size = footprint(id, p.turn), du = size.u / 2, dv = size.v / 2;
  return <polygon className="mr-spot" data-ok={ok}
    points={outline([point(u - du, v - dv), point(u + du, v - dv), point(u + du, v + dv), point(u - du, v + dv)])}/>;
}

// The sheet of paper in the frame, .15 of a tile off the wall. The player's own
// drawing is laid over it at the slant of the wall it hangs on.
const paper = { width: 95.6, height: 79.8, out: .15, drop: 10.2 };
function Paper({ pose, picture }: { pose: Layout['drawing']; picture: Picture }) {
  const left = pose.x < 625, side = left ? -1 : 1, slant = side * 42.5 / 73.5;
  const x = pose.x - side * paper.out * 73.5, y = pose.y + paper.out * 42.5 + paper.drop;
  return <svg className="mr-picture" viewBox={`0 0 ${SIDE} ${SIDE}`} role="img" aria-label={picture.photo ? '액자에 걸린 사진' : '액자에 걸린 그림 ' + picture.answer}>
    <image href={picture.image} x={-paper.width / 2} y={-paper.height / 2} width={paper.width} height={paper.height}
      preserveAspectRatio="xMidYMid meet" transform={`matrix(1 ${slant} 0 1 ${x} ${y})`}/>
  </svg>;
}

// The front of the cabinet in the order the dolls stand behind each other: from the end
// farther away to the nearer one, the upper board first.
const rows = { 0: [2, 1, 0, 5, 4, 3], 1: [0, 1, 2, 3, 4, 5] };
/** What can be seen through the open front above each board: a slanted window that no doll
 * reaches out of, with its height from corner to corner. */
const openings = { 0: [[-45, -295, 157, 185], [-45, -196, 157, 172]], 1: [[-112, -295, 157, 185], [-112, -196, 157, 172]] } satisfies Record<number, Box[]>;
/** The player's own dolls. */
function Dolls({ dolls, at, turn, faded }: { dolls: readonly Doll[]; at: Point; turn: number; faded: boolean }) {
  if (turn > 1) return null;
  const front = turn as 0 | 1;
  return openings[front].map((box, row) => {
    const [left, top, width, height] = box, lean = 100 * slope * width / height, [a, b] = front ? [0, lean] : [lean, 0];
    return <span key={row} className="mr-shelf-dolls" aria-hidden="true" data-faded={faded}
      style={{ ...place(at, box), clipPath: `polygon(0 ${a}%, 100% ${b}%, 100% ${100 - a}%, 0 ${100 - b}%)` }}>
      {rows[front].slice(3 * row, 3 * row + 3).map(i => {
        const doll = dolls[i], spot = dollSpots[front][i]!;
        return doll && <img key={i} data-shelf-doll={doll} src={dollImage(doll)} alt="" draggable={false} style={{
          left: 100 * (spot[0] - left) / width + '%', top: 100 * (spot[1] - top) / height + '%',
          width: 100 * spot[2] / width + '%', height: 100 * spot[3] / height + '%' }}/>;
      })}
    </span>;
  });
}

/** The foot of the glass case, the doll on it and the glass over both. Each layer that can be
 * pressed has an element of its own, as the layers of a person have (`opaque`). */
export function Dome({ doll, sharp = false }: { doll: Doll; sharp?: boolean }) {
  const [left, top, width, height] = boxOf('dome-0');
  const layer = ([x, y, w, h]: Box): CSSProperties => ({
    left: 100 * (x - left) / width + '%', top: 100 * (y - top) / height + '%', width: 100 * w / width + '%', height: 100 * h / height + '%' });
  return <>
    <span style={layer(boxOf('dome-base-0'))}><Sprite name="dome-base-0" sharp={sharp} alt=""/></span>
    {doll && <span className="mr-dome-doll" style={layer(domeSpot)}><img data-dome-doll={doll} src={dollImage(doll)} alt="" draggable={false}/></span>}
    <span style={layer(boxOf(glass))}><Sprite name={glass} sharp={sharp} alt="" data-glass=""/></span>
  </>;
}

function characterAction(greet: () => void, name: string): HTMLAttributes<HTMLDivElement> {
  return {
    role: 'button', 'aria-label': name, tabIndex: 0,
    onClick: e => { if (!e.detail) greet(); },
    onKeyDown: e => {
      if (!e.repeat && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); greet(); }
    },
  };
}

// Pixel-accurate picking lets players reach a small prop through the transparent
// corner of a neighboring sprite. Read pixels just once per loaded image.
const masks = new WeakMap<HTMLImageElement, { src: string; width: number; data: Uint8ClampedArray }>();
const FINE = 160;
/** Whether the picture is painted at a point given as a share of its own size. */
function painted(img: HTMLImageElement, u: number, v: number) {
  if (u < 0 || v < 0 || u >= 1 || v >= 1) return false;
  if (!img.complete || !img.naturalWidth) return true;
  const width = FINE * Number(img.dataset.cells ?? 1);
  let mask = masks.get(img);
  if (!mask || mask.src !== img.currentSrc) {
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = FINE;
    const ctx = canvas.getContext('2d');
    if (!ctx) return true;
    try {
      ctx.drawImage(img, 0, 0, width, FINE);
      mask = { src: img.currentSrc, width, data: ctx.getImageData(0, 0, width, FINE).data };
      masks.set(img, mask);
    } catch { return true; }
  }
  // Glass is there although it can be seen through.
  return mask.data[4 * (Math.floor(v * FINE) * mask.width + Math.floor(u * mask.width)) + 3]! > (img.dataset.glass === undefined ? 35 : 8);
}
/** Whether one picture, or one cell of a strip, is painted at a point on the screen. */
function hits(el: Element, img: HTMLImageElement, p: Point) {
  const box = el.getBoundingClientRect();
  const u = (p.x - box.x) / box.width, v = (p.y - box.y) / box.height;
  if (u < 0 || v < 0 || u >= 1 || v >= 1) return false;
  const cells = Number(img.dataset.cells ?? 1);
  return painted(img, (Number(img.dataset.cell ?? 0) + u) / cells, v);
}
function opaque(el: HTMLElement, p: Point) {
  if (el instanceof HTMLImageElement) return hits(el, el, p);
  // The topmost of the layers decides: the arm of a chair in front of somebody is not them.
  for (const layer of [...el.children].reverse()) {
    if (layer instanceof HTMLImageElement) { if (hits(layer, layer, p)) return false; }
    else if (hits(layer, layer.querySelector('img')!, p)) return true;
  }
  return false;
}

/** The share of `back` that `front` is painted over. */
function covered(back: HTMLElement, front: HTMLElement) {
  const box = back.getBoundingClientRect(), n = 18;
  let own = 0, hidden = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const p = { x: box.x + box.width * (i + .5) / n, y: box.y + box.height * (j + .5) / n };
    if (!opaque(back, p)) continue;
    own++;
    if (opaque(front, p)) hidden++;
  }
  return own ? hidden / own : 0;
}

export interface Draft { layout: Layout; ok: boolean; id: Id }
interface SceneProps {
  layout: Layout;
  selected: Id | null;
  edit: boolean;
  /** Not everything is here yet: draw what is, and let nothing be touched. */
  still: boolean;
  /** The room is being saved: it can be looked at, but nothing in it is moved. */
  held?: boolean;
  walk: WalkFrame | null;
  sit: SitFrame | null;
  visit: Visit | null;
  looks: Looks;
  /** One for each of the six places in the cabinet. */
  dolls: readonly Doll[];
  /** The one in the glass case. */
  dome: Doll;
  picture: Picture | null;
  stopWalk: () => void;
  onWalk: (point: Point, id?: WalkAction) => void;
  onGreet: () => void;
  view: Camera;
  onView: (view: Camera) => void;
  onSelect: (id: Id | null) => void;
  /** While a piece is dragged, and null once it is let go. */
  onDraft: (draft: Draft | null) => void;
  /** Pieces that were let go on top of another. */
  bad: Id[];
  onCovered: (covered: boolean) => void;
  /** The room after this piece has been put somewhere. */
  onCommit: (layout: Layout, id: Id) => void;
  onSteps: (id: Id, dx: number, dy: number) => void;
  /** Somebody else is looking around: whose room it is, and what in it can be seen up close. */
  guest?: { name: string; see: readonly Visit[] };
  /** What has just happened here. */
  accent?: Accent | null;
}
interface Grip {
  id: Id | null;
  start: Point;
  origin: Point;
  view: Camera;
  moving: boolean;
}

/** She looks at what she came for. */
export function facing(layout: Layout, id: Visit): Heading {
  const { turn } = layout[id], { girl } = layout;
  if (id === 'dome') return headingOf({ x: layout.dome.x - girl.x, y: layout.dome.y - girl.y }, 's');
  return id === 'shelf' ? (['nw', 'ne', 'se', 'sw'] as const)[turn]! : turn ? 'nw' : 'ne';
}
const actions = new Set<Id>(Object.keys(places) as Id[]);
const action = (id: Id | null) => id && actions.has(id) ? id as WalkAction : undefined;

export function Scene({ layout, selected, edit, still, held, walk, sit, visit, looks, dolls, dome, picture, stopWalk, onWalk, onGreet, view, onView,
  bad, onSelect, onDraft, onCovered, onCommit, onSteps, guest, accent }: SceneProps) {
  /** What pressing it does. A guest sits down nowhere. */
  const usable = (id: Id | null) => guest && !(guest.see as readonly (Id | null)[]).includes(id) ? undefined : action(id);
  const field = useRef<HTMLDivElement>(null);
  const whole = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const { x: x0, y: y0, side, areas, lines, frame, under, edge } = useMemo(() => shell(layout.size), [layout.size]);
  const grip = useRef<Grip | null>(null);
  const fingers = useRef(new Map<number, Point>());
  const pinch = useRef<{ start: number; center: Point; view: Camera } | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const sound = useRoomSound(), settle = useAccent(stage, accent, layout);
  const [hover, setHover] = useState<WalkAction | undefined>();
  const [greeting, setGreeting] = useState(0);
  const [faded, setFaded] = useState<Id[]>([]);
  const [sharp, setSharp] = useState(false);
  const heading = useRef<Heading>('s');
  const interrupted = edit || !!walk || !!visit || (!!sit && sit.phase !== 'seated');
  useEffect(() => {
    if (!greeting) return;
    if (interrupted) { setGreeting(0); return; }
    const timer = window.setTimeout(() => setGreeting(0), 2100);
    return () => window.clearTimeout(timer);
  }, [greeting, interrupted]);
  const wave = useWave(greeting, matchMedia('(prefers-reduced-motion: reduce)').matches);
  function greet() {
    // Whoever is waving already does not begin again.
    if (edit || visit || still || greeting || (sit && sit.phase !== 'seated')) return;
    if (walk) stopWalk();
    setGreeting(n => n + 1);
    onGreet();
  }
  useEffect(() => {
    // A quick drag can start native inertial scrolling that consumes the next
    // toolbar tap. The field handles its own gestures, including two-finger zoom.
    const el = field.current!;
    const preventScroll = (event: TouchEvent) => { if (event.cancelable) event.preventDefault(); };
    el.addEventListener('touchstart', preventScroll, { passive: false });
    return () => el.removeEventListener('touchstart', preventScroll);
  }, []);
  // A held piece also loses its original coordinates when a pending resize arrives.
  // Discard both the temporary picture and the editor's validation of that drag.
  useLayoutEffect(() => {
    const el = field.current!, held = [...fingers.current.keys()];
    fingers.current.clear();
    grip.current = null;
    pinch.current = null;
    show(null);
    for (const id of held) if (el.hasPointerCapture(id)) el.releasePointerCapture(id);
  }, [edit, layout.size]);
  const active = walk ? { ...layout, girl: { ...layout.girl, ...walk.position } } : draft?.layout ?? layout;
  const goal = walk?.path.at(-1);
  // At higher zoom, keep the feet and face in frame without recentering on every step.
  useEffect(() => {
    if ((!walk && !sit) || view.scale <= 1 || fingers.current.size) return;
    const focus = walk?.position ?? { x: sit!.seat.hip.x, y: sit!.seat.hip.y + 63 };
    const project = (coord: number, offset: number) => (coord * SIDE / side - SIDE / 2) * view.scale + offset;
    const margin = (val: number, min: number, max: number) => Math.max(min, Math.min(max, val)) - val;
    const dx = margin(project(focus.x - x0, view.x), -475, 475);
    const dy = margin(project(focus.y - y0, view.y), 270 * SIDE / side * view.scale - 617, 504);
    if (dx || dy) onView(camera(view.scale, view.x + dx, view.y + dy));
  }, [walk, sit]);

  const order = [
    ...ids.filter(id => piece(id).kind === 'wall' && !active[id].stored), ...stacking(active),
  ];
  const seated = sit && sit.progress >= .5 ? sit : null;

  // The large pictures only come once the room is drawn larger than the plain ones.
  useEffect(() => {
    const el = stage.current!;
    const measure = () => setSharp(el.offsetWidth * view.scale * devicePixelRatio / SIDE > 1.15);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [view.scale, layout.size]);

  // What stands in front of the selected piece turns see-through instead of
  // the piece jumping to the front, so its place in the room stays readable.
  useLayoutEffect(() => {
    const find = (id: Id) => stage.current!.querySelector<HTMLElement>(`[data-piece="${id}"]`);
    const target = edit && selected && piece(selected).kind !== 'rug' ? find(selected) : null;
    const front = target ? order.slice(order.indexOf(selected!) + 1).filter(id => {
      if (active[id].parent === selected) return false;
      const el = find(id);
      // A leaf over the arm of the sofa hides nothing.
      return el && covered(target, el) > .15;
    }) : [];
    const next = [...front, ...ids.filter(id => front.includes(active[id].parent!) && !front.includes(id))];
    if (next.join() !== faded.join()) { setFaded(next); onCovered(next.length > 0); }
  }, [edit, selected, active]);

  function pick(p: Point, touch = false) {
    const els = Array.from(stage.current!.querySelectorAll<HTMLElement>('[data-piece]')).reverse();
    const own = edit && selected ? els.find(el => el.dataset.piece === selected) : undefined;
    if (own && opaque(own, p)) return selected;
    const hit = (els.find(el => opaque(el, p))?.dataset.piece ?? null) as Id | null;
    // A mug is a few pixels wide on a phone. A finger beside it still means the mug.
    if (edit && touch && (!hit || piece(hit).kind !== 'prop')) {
      for (const el of els) if (piece(el.dataset.piece as Id).kind === 'prop') for (let i = 0; i < 8; i++) {
        const a = Math.PI * i / 4;
        if (opaque(el, { x: p.x + 9 * Math.cos(a), y: p.y + 9 * Math.sin(a) })) return el.dataset.piece as Id;
      }
    }
    return hit;
  }
  function show(next: Draft | null) { setDraft(next); onDraft(next); }

  function down(e: PointerEvent<HTMLDivElement>) {
    if (still || held || e.button !== 0 || fingers.current.size >= 2) return;
    settle();
    setHover(undefined);
    const p = { x: e.clientX, y: e.clientY };
    fingers.current.set(e.pointerId, p);
    e.currentTarget.setPointerCapture(e.pointerId);
    if (fingers.current.size === 2) {
      const [a,b] = [...fingers.current.values()];
      grip.current = null;
      show(null);
      pinch.current = { start: Math.max(1,distance(a,b)), center: center(a,b), view };
      return;
    }
    // Chosen once it is dragged or let go: this may be the first of two fingers.
    const id = edit ? pick(p, e.pointerType === 'touch') : null;
    grip.current = { id, start: p, origin: id ? position(layout,id) : p, view, moving: false };
  }

  function drag(e: PointerEvent<HTMLDivElement>) {
    if (!edit && !still && e.pointerType === 'mouse' && !e.buttons && !fingers.current.size) {
      setHover(usable(pick({ x: e.clientX, y: e.clientY })));
    }
    if (!fingers.current.has(e.pointerId) || !whole.current) return;
    const p = { x: e.clientX, y: e.clientY };
    fingers.current.set(e.pointerId, p);
    const rect = whole.current.getBoundingClientRect();
    const unit = SIDE / whole.current.offsetWidth;
    if (pinch.current && fingers.current.size === 2) {
      const [a,b] = [...fingers.current.values()];
      const mid = center(a,b), pinchStart = pinch.current;
      // Past the largest and the smallest size the room stays where the fingers hold it.
      const { scale } = camera(pinchStart.view.scale * distance(a,b) / pinchStart.start, 0, 0);
      const ratio = scale / pinchStart.view.scale;
      const cx = rect.x + rect.width / 2 - view.x / unit;
      const cy = rect.y + rect.height / 2 - view.y / unit;
      onView(camera(scale,
        (mid.x - cx) * unit - ((pinchStart.center.x - cx) * unit - pinchStart.view.x) * ratio,
        (mid.y - cy) * unit - ((pinchStart.center.y - cy) * unit - pinchStart.view.y) * ratio));
      return;
    }
    const g = grip.current;
    const tapSlop = e.pointerType === 'touch' ? 8 : 4;
    if (!g || (!g.moving && distance(g.start, p) < tapSlop)) return;
    if (!g.moving && g.id) onSelect(g.id);
    g.moving = true;
    const dx = (p.x - g.start.x) * unit, dy = (p.y - g.start.y) * unit;
    if (!g.id) {
      onView(camera(g.view.scale, g.view.x + dx, g.view.y + dy));
      return;
    }
    // The same way on the glass is a longer one in a larger room.
    const far = side / SIDE / g.view.scale, tx = g.origin.x + dx * far, ty = g.origin.y + dy * far;
    const { pose, ok } = move(layout, g.id, { x: tx, y: ty });
    const next = { id: g.id, ok, layout: { ...layout, [g.id]: pose } };
    show(next);
    return next;
  }

  function up(e: PointerEvent<HTMLDivElement>) {
    if (!fingers.current.has(e.pointerId)) return;
    const g = grip.current;
    if (g && e.type === 'pointerup') {
      const dropped = drag(e);
      // Left on top of something it stays there, marked, until it is moved again.
      if (dropped) onCommit(dropped.layout, dropped.id);
      else if (g.id) onSelect(g.id);
      else if (!g.moving) {
        const rect = stage.current!.getBoundingClientRect();
        const dest = { x: (e.clientX - rect.left) * SIDE / rect.width, y: (e.clientY - rect.top) * SIDE / rect.height };
        if (!edit) {
          const hit = pick(g.start);
          if (hit === 'girl') greet();
          else onWalk(dest, usable(hit));
        } else if (selected) {
          const target = selected;
          const { pose, ok } = move(layout, target, dest);
          if (ok && distance(position({ ...layout, [target]: pose }, target), dest) < 50) {
            onCommit({ ...layout, [target]: pose }, target);
          } else onSelect(null);
        }
      }
    }
    grip.current = null;
    pinch.current = null;
    fingers.current.delete(e.pointerId);
    show(null);
  }

  /** In the editor every piece can be reached and moved from the keyboard as well. */
  function editing(id: Id): HTMLAttributes<HTMLElement> {
    return {
      role: 'button', tabIndex: 0, 'aria-pressed': selected === id, 'aria-label': piece(id).name + ' 고르기',
      // A screen reader presses without a pointer. The field sees to the fingers and the mouse.
      onClick: e => { if (e.detail === 0) onSelect(id); },
      onKeyDown: e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(id); return; }
        const dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft');
        const dy = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp');
        if (!dx && !dy) return;
        e.preventDefault(); e.stopPropagation();
        onSteps(id, dx, dy);
      },
    };
  }

  const state = (id: Id) => ({
    'data-piece': id, 'data-turn': active[id].turn, 'data-selected': selected === id,
    'data-with': !!selected && active[id].parent === selected, 'data-valid': draft && (id === draft.id || active[id].parent === draft.id) ? draft.ok
      : bad.includes(id) || bad.includes(active[id].parent!) ? false : undefined,
    'data-faded': faded.includes(id),
  });
  const floor = floorOf(active), walls = wallsOf(active);
  const { look } = active, greetingName = guest ? `${guest.name} 님에게 인사하기` : '내 캐릭터 인사하기';

  /** What was there before the last accent, for as long as it is seen. */
  const was = accent && 'from' in accent ? accent.from : null, restyled = accent?.kind === 'style' ? was : null;
  const lifted = (id: Id) => !!draft && (id === draft.id || active[id].parent === draft.id);
  const old = (name: typeof floor) => <Sprite name={name} sharp={sharp} alt="" style={place({ x: 0, y: 0 }, boxOf(name))}/>;

  function thing(id: Exclude<Id, 'girl'>): ReactNode {
    const def = piece(id), p = active[id], pos = position(active, id), name = inRoom(id, p.turn, looks);
    if (still && ![name, ...id === 'dome' ? [glass] : []].every(part => isLoaded(spriteSrc(part)))) return null;
    const use = !edit && !still && usable(id), occupied = sit && sit.seat.id === id;
    const reach = () => onWalk(occupied ? sit.seat.hip : pos, use as WalkAction);
    const shared = { ...state(id),
      'data-invite': !!use && !occupied && (walk?.target ? walk.target.id === id : hover === id),
      ...(use ? {
        role: 'button', tabIndex: 0,
        'aria-label': occupied ? places[use] + '에서 일어나기' : isSeat(use) ? def.name + '에 앉기' : places[use] + ' 보기',
        // Pointer taps are already handled by the stage with precise hit testing.
        onClick: (e: { detail: number }) => { if (e.detail === 0) reach(); },
        onKeyDown: (e: React.KeyboardEvent) => {
          if (!e.repeat && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); reach(); }
        },
      } : edit ? editing(id) : {}), 'data-parent': p.parent };
    if (id === 'dome') return <div key={id} role="img" aria-label={def.name} className="mr-piece mr-dome" {...shared} data-holds={dome ?? undefined} style={place(pos, boxOf('dome-0'))}>
      <Dome doll={still ? null : dome} sharp={sharp}/></div>;
    return <Sprite key={id} name={name} sharp={sharp} className="mr-piece" alt={def.name} {...shared} style={place(pos, boxOf(name))}/>;
  }

  /** Directions arrive in the background after the room. Until then she is drawn from the front. */
  const drawn = (layers: Layer[]) => isHere(layers) ? layers : standing(look, 's');
  const spot = ({ seat: { id, slot } }: SitFrame) => ({ id, slot, turn: active[id].turn });
  function girl(): ReactNode {
    if (still) return null;
    if (seated) {
      const layers = drawn(sitting(look, spot(seated))), calm = seated.phase === 'seated' && !wave;
      return <div key="girl" className="mr-piece mr-person mr-seated" {...state('girl')}
        {...(seated.phase === 'seated' ? characterAction(greet, greetingName) : { role: 'img', 'aria-label': piece('girl').name })}
        data-pose={seated.phase} data-seat={seated.seat.id} data-slot={seated.seat.slot} data-greeting={!!wave}
        style={place(active[seated.seat.id], around(layers))}>
        <Person layers={layers} pose={wave ?? 'stand'} sharp={sharp} idle={calm} rest={.7}/>
      </div>;
    }
    const at = position(active, 'girl');
    let pose = 'stand', calm = false, pos: Point = at;
    if (sit) {
      heading.current = seatHeading(sit);
      pose = 'rise';
      const t = sit.progress;
      pos = { x: at.x + (sit.seat.hip.x - at.x) * t * .5, y: at.y + (sit.seat.hip.y + 40 - at.y) * t * .5 - 14 * Math.sin(Math.PI * t) };
    } else if (walk) {
      heading.current = headingOf(walk.direction, heading.current);
      pose = stepPose(walk);
    } else if (visit) heading.current = facing(active, visit);
    else { heading.current = 's'; pose = wave ?? 'stand'; calm = !wave; }
    const layers = drawn(standing(look, heading.current));
    return <div key="girl" className="mr-piece mr-person" {...state('girl')}
      {...(edit ? editing('girl') : visit || sit ? { role: 'img', 'aria-label': piece('girl').name } : characterAction(greet, greetingName))}
      data-pose={sit?.phase} data-walking={walk ? true : undefined} data-heading={heading.current} data-viewing={visit ?? undefined}
      data-seat={sit?.seat.id} data-slot={sit?.seat.slot} data-greeting={!!wave} style={place(pos, around(layers))}>
      <Person layers={layers} pose={pose} sharp={sharp} idle={calm} rest={.97}/>
    </div>;
  }

  /** Where the hand is while she greets. */
  function hand(): Point {
    const [x, y] = handOf(look, seated ? spot(seated) : undefined), at = seated ? active[seated.seat.id] : position(active, 'girl');
    return { x: at.x + x, y: at.y + y };
  }

  const shades: { id: Id; area: ShadowArea; el: ReactNode }[] = [];
  for (const id of order) {
    if (active[id].parent || (still && id === 'girl')) continue;
    if (id === 'girl') {
      if (!seated) shades.push({ id, area: 'floor', el: <Shade key={id} id={id} name="girl.shadow" at={active.girl} lifted={lifted(id)}/> });
      continue;
    }
    const { name, area } = shadow(id, active[id]);
    shades.push({ id, area: piece(id).kind === 'wall' ? 'room' : area, el: <Shade key={id} id={id} name={name} at={active[id]} faded={faded.includes(id)} lifted={lifted(id)}/> });
  }
  const shown = (name: typeof floor) => !still || isLoaded(spriteSrc(name));

  return <div ref={field} className="mr-field" data-notouchfx="" onPointerDown={down} onPointerMove={drag}
    onPointerLeave={() => setHover(undefined)}
    onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up}
    onWheel={e => {
      if (e.ctrlKey || e.metaKey || still) return;
      onView(camera(view.scale - Math.sign(e.deltaY) * .1, view.x, view.y));
    }} data-edit={edit} data-pointing={!!hover} data-zoom={view.scale > 1}>
    <div className="mr-stand-area" data-still={still}>
      <div ref={whole} className="mr-stage" style={{
        transform: `translate(${percent(view.x)},${percent(view.y)}) scale(${view.scale})`
      }}><div ref={stage} data-room-stage="" data-size={active.size} className="mr-board" style={frame}>
        <span className="mr-under" aria-hidden="true" style={under}/>
        {shown(floor) && <Sprite name={floor} sharp={sharp} className="mr-room"
          alt={`${wallpapers[active.look.paper]} 벽지와 ${floorings[active.look.floor]} 바닥이 있는 ${guest ? guest.name + '의' : '내'} 방`} style={place({ x: 0, y: 0 }, boxOf(floor))}/>}
        {restyled && floorOf(restyled) !== floor && <Fading key={`floor-${accent!.n}`} ms={180}>{old(floorOf(restyled))}</Fading>}
        {shown(walls) && <Sprite name={walls} sharp={sharp} className="mr-room" alt="" style={place({ x: 0, y: 0 }, boxOf(walls))}/>}
        {restyled && wallsOf(restyled) !== walls && <Fading key={`walls-${accent!.n}`} ms={180}>{old(wallsOf(restyled))}</Fading>}
        {rugs.map(id => !active[id].stored && [<Shade key={id + '-shade'} id={id} name={shadow(id as 'rug', active[id]).name} at={active[id]} lifted={lifted(id)}/>, thing(id as 'rug')])}
        {edit && <svg className="mr-grid" viewBox={`0 0 ${SIDE} ${SIDE}`} aria-hidden="true">
          <path d={lines}/>
          {selected && !active[selected].stored && <Spot layout={active} id={selected} ok={draft ? draft.ok : !bad.includes(selected)}/>}
          {accent?.kind === 'size' && <Edge key={accent.n} d={edge}/>}
        </svg>}
        {accent?.kind === 'away' && <Fading key={accent.n} ms={dur.xs}><svg className="mr-grid" viewBox={`0 0 ${SIDE} ${SIDE}`}><Spot layout={accent.from} id={accent.id} ok/></svg></Fading>}
        {(Object.keys(areas) as ShadowArea[]).map(area => <div key={area} className="mr-shadows" style={{ clipPath: areas[area] }}>
          {shades.filter(row => row.area === area).map(row => row.el)}
        </div>)}
        {goal && <Waypoint key={`${goal.x} ${goal.y}`} at={goal}/>}
        {order.map(id => {
          const parent = active[id].parent;
          if (id === 'girl') return seated ? null : [girl(), restyled && !samePerson(restyled.look, look) &&
            <Fading key={`person-${accent!.n}`} ms={180}><Before layers={standing(restyled.look, 's')} at={position(active, 'girl')} sharp={sharp}/></Fading>];
          return [
            parent && piece(id).kind === 'prop' && <Shade key={id + '-shade'} id={id} name={shadow(id, active[id]).name}
              at={position(active, id)} faded={faded.includes(id)} lifted={lifted(id)}/>,
            thing(id),
            id === 'shelf' && !still && <Dolls key="dolls" dolls={dolls} at={active.shelf} turn={active.shelf.turn} faded={faded.includes(id)}/>,
            id === 'drawing' && looks.framed && picture && <Paper key="paper" pose={active.drawing} picture={picture}/>,
            accent?.kind === 'open' && accent.id === id && <Shine key={`light-${accent.n}`} src={spriteSrc(inRoom(id, active[id].turn, looks))} style={place(position(active, id), boxOf(inRoom(id, active[id].turn, looks)))}/>,
            seated && seated.seat.id === id && [
              <Shade key="seat-shade" id="girl" name={seatShade(spot(seated))} at={active[id]}/>, girl(),
            ],
          ];
        })}
        {!!greeting && <Rays key={greeting} at={hand()} up={() => sound?.play('wave')}/>}
      </div></div>
    </div>
  </div>;
}

const samePerson = (a: Layout['look'], b: Layout['look']) => a.who === b.who && JSON.stringify(a.parts) === JSON.stringify(b.parts);
/** Who stood there in other clothes. */
function Before({ layers, at, sharp }: { layers: Layer[]; at: Point; sharp: boolean }) {
  return isHere(layers) ? <span className="mr-before" style={place(at, around(layers))}><Person layers={layers} pose="stand" sharp={sharp} idle={false} rest={.97}/></span> : null;
}

function Shade({ id, name, at, faded, lifted }: { id: Id; name: string; at: Point; faded?: boolean; lifted?: boolean }) {
  const [failed, setFailed] = useState<string>();
  return isKnown(name) && failed !== name ? <img className="mr-shadow" onError={() => setFailed(name)} data-shadow={id} data-faded={faded} data-lifted={lifted} src={spriteSrc(name)} alt="" aria-hidden="true" draggable={false}
    data-x={at.x} data-y={at.y} style={place(at, boxOf(name))}/> : null;
}
/** A shadow may still be on its way. It must not show as a broken picture. */
function isKnown(name: string): name is Parameters<typeof boxOf>[0] { return !!boxOf(name as 'rug-0'); }

function Sprite({ name, sharp, alt, ...rest }: { name: Parameters<typeof boxOf>[0]; sharp: boolean; alt: string } & HTMLAttributes<HTMLImageElement>) {
  return <img {...rest} src={useSharp(name, sharp)} alt={alt} draggable={false}/>;
}
