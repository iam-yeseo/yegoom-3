import { describe, expect, it } from 'vitest';
import { distance, ids, initial, piece, point, tile, type Layout, type Point } from '../src/myroom/layout';
import { stepWalk } from '../src/myroom/navigation';
import { planSeat } from '../src/myroom/seating';
import { planShelf } from '../src/myroom/shelf';

const place = (u: number, v: number, turn = 0) => ({ ...point(u, v), turn });
function room() {
  const layout = structuredClone(initial);
  for (const id of ids) if (piece(id).kind === 'furniture') layout[id].stored = true;
  layout.shelf = place(4, 4);
  return layout;
}

function visit(layout: Layout, from: Point) {
  const path = planShelf(layout, from)!;
  expect(path.length).toBeGreaterThan(0);
  for (const to of path) {
    const reached = stepWalk(layout, from, { x: to.x - from.x, y: to.y - from.y });
    expect(distance(reached, to)).toBeLessThan(.001);
    from = to;
  }
  expect(planShelf(layout, from)).toEqual([]);
  return tile(from);
}

describe('display cabinet interaction', () => {
  it('reaches the front center from the initial position, both sofa cushions and the stool', () => {
    const { girl, shelf, sofa, stool } = initial;
    const left = planSeat(initial, girl, 'sofa', { x: sofa.x - 30, y: sofa.y })!;
    const right = planSeat(initial, girl, 'sofa', { x: sofa.x + 30, y: sofa.y })!;
    const chair = planSeat(initial, girl, 'stool', stool)!;
    for (const start of [girl, left.seat.approach, right.seat.approach, chair.seat.approach]) {
      const end = visit(initial, start);
      expect(end.u).toBeCloseTo(tile(shelf).u + .86);
      expect(end.v).toBeCloseTo(tile(shelf).v);
    }
  });

  it.each([
    { turn: 0, du: 1, dv: 0 }, { turn: 1, du: 0, dv: 1 },
    { turn: 2, du: -1, dv: 0 }, { turn: 3, du: 0, dv: -1 },
  ])('walks around a moved cabinet from behind on turn $turn', ({ turn, du, dv }) => {
    const layout = room();
    layout.shelf = place(3.125, 4.625, turn);
    const end = visit(layout, point(3.125 - 2 * du, 4.625 - 2 * dv));
    expect(end.u).toBeCloseTo(3.125 + du * .86);
    expect(end.v).toBeCloseTo(4.625 + dv * .86);
  });

  it('uses a narrow opening at one end when the center and opposite end are blocked', () => {
    const layout = room();
    layout.table = place(5.65, 3.95);
    layout.plant = place(5.21, 5.4);
    const end = visit(layout, point(6, 1));
    expect(end.u).toBeCloseTo(4.86);
    expect(end.v).toBeCloseTo(2.86);
  });

  it('rejects a stored cabinet and a front flush against a wall or desk', () => {
    const layout = room(), start = point(1, 4);
    layout.desk = place(5.1, 4, 1);
    expect(planShelf(layout, start)).toBeNull();
    layout.desk.stored = true;
    layout.shelf = place(7.52, 4);
    expect(planShelf(layout, start)).toBeNull();
    layout.shelf = { ...place(4, 4), stored: true };
    expect(planShelf(layout, start)).toBeNull();
  });

  it('cannot interact from behind a cabinet in an impassable row', () => {
    const layout = room();
    layout.shelf = place(4, 4, 1);
    layout.sofa = place(1.4, 4, 1);
    layout.desk = place(6.6, 4);
    expect(planShelf(layout, point(4, 3))).toBeNull();
    layout.sofa.stored = true;
    expect(visit(layout, point(4, 3)).v).toBeCloseTo(4.86);
  });
});
