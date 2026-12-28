import { footprint, ids, isRound, isSingle, piece, point, tile, type Layout, type Point, type SeatId } from './layout';
import { walkPath } from './navigation';

export type Seat = {
  id: SeatId;
  slot: number;
  hip: Point;
  approach: Point;
  back: boolean;
  flip: boolean;
};

const radius = footprint('girl', 0).u / 2;

// Slot 0 follows the gingham end, slot 1 the flower end. A round stool
// has one seat, but the girl can face any accessible edge of it. A chair
// with a back has one as well, and is only sat on from its front.
function seats(layout: Layout, id: SeatId): Seat[] {
  const pose = layout[id], round = isRound(id), single = isSingle(id);
  if (pose.stored || layout.girl.stored) return [];
  const center = tile(pose), front = footprint(id, 0).u / 2 + radius + .01;
  function seat(turn: number, slot: number): Seat {
    function local(u: number, v: number, height: number) {
      for (let i = 0; i < turn; i++) [u, v] = [-v, u];
      const p = point(center.u + u, center.v + v);
      return { x: p.x, y: p.y - height };
    }
    const side = single ? 0 : slot === 0 ? .47 : -.47;
    return {
      id, slot, back: turn >= 2, flip: turn === 1 || turn === 2,
      hip: round ? { x: pose.x, y: pose.y - 74 } : local(.17, side, 65),
      approach: local(front, side, 0),
    };
  }
  const turn = pose.turn;
  if (!round) return single ? [seat(turn, 0)] : [seat(turn, 0), seat(turn, 1)];
  return [turn, 1 - turn, turn + 2, 3 - turn].map(t => seat(t, 0));
}

// A blocked walk target can resolve to the nearest open spot. Accept a small
// shift along the seat edge, never a point behind it or beyond an obstacle.
function atEdge(seat: Seat, p: Point) {
  const a = tile(seat.approach), b = tile(p);
  const du = Math.abs(a.u - b.u), dv = Math.abs(a.v - b.v);
  // Down-right and up-left face along u, so only v has lateral room.
  return seat.back === seat.flip ? du <= .011 && dv <= .25 : dv <= .011 && du <= .25;
}

export function planSeat(layout: Layout, start: Point, id: SeatId, tap: Point): { seat: Seat; path: Point[] } | null {
  const options = seats(layout, id);
  if (!isRound(id)) options.sort((a, b) => Math.abs(a.hip.x - tap.x) - Math.abs(b.hip.x - tap.x));
  for (const seat of options) {
    const path = walkPath(layout, start, seat.approach);
    if (!path) continue;
    const end = path.at(-1) ?? start;
    if (atEdge(seat, end)) return { seat: { ...seat, approach: { x: end.x, y: end.y } }, path };
  }
  return null;
}

/** Saved poses keep the girl's feet on the floor where she will stand up. */
export function restoreSeat(layout: Layout, id: SeatId, slot: number): Seat | null {
  const { x, y } = layout.girl;
  const seat = seats(layout, id).find(s => s.slot === slot && atEdge(s, layout.girl));
  if (!seat) return null;
  const p = tile(layout.girl);
  if (Math.min(p.u, p.v, layout.size - p.u, layout.size - p.v) < radius - 1e-9) return null;
  for (const key of ids) {
    const pose = layout[key], { kind } = piece(key);
    if (pose.stored || pose.parent || (kind !== 'furniture' && kind !== 'prop')) continue;
    const c = tile(pose), size = footprint(key, pose.turn);
    if (Math.abs(p.u - c.u) < size.u / 2 + radius - .02 &&
        Math.abs(p.v - c.v) < size.v / 2 + radius - .02) return null;
  }
  return { ...seat, approach: { x, y } };
}
