import { describe, expect, it } from 'vitest';
import { planWallVisit } from '../src/myroom/frame';
import { distance, footprint, ids, initial, move, point, rotate, tile, type Layout, type Point } from '../src/myroom/layout';
import { stepWalk } from '../src/myroom/navigation';
import { planSeat } from '../src/myroom/seating';

const place = (u: number, v: number, turn = 0) => ({ ...point(u, v), turn });
function room() {
  const layout = structuredClone(initial);
  for (const id of ids) if (id !== 'girl' && id !== 'drawing') layout[id].stored = true;
  return layout;
}

function visit(layout: Layout, start: Point, id: 'drawing' | 'stocks' = 'drawing') {
  const path = planWallVisit(layout, start, id)!;
  expect(path.length).toBeGreaterThan(0);
  let from = start;
  for (const to of path) {
    const actual = stepWalk(layout, from, { x: to.x - from.x, y: to.y - from.y });
    expect(distance(actual, to)).toBeLessThan(.001);
    from = to;
  }
  expect(planWallVisit(layout, from, id)).toEqual([]);
  return tile(from);
}

describe('wall frame viewing positions', () => {
  it('can reach the picture from the default room, sofa and stool', () => {
    const { girl, sofa, stool } = initial;
    const couch = planSeat(initial, girl, 'sofa', sofa)!;
    const chair = planSeat(initial, girl, 'stool', stool)!;
    for (const start of [girl, couch.seat.approach, chair.seat.approach]) {
      const end = visit(initial, start);
      expect(end.u).toBeCloseTo((761 - 625) / 73.5);
      expect(end.v).toBeCloseTo(2.25);
    }
  });

  it('faces the opposite wall after rotating the picture in the furnished room', () => {
    const layout = rotate(initial, 'drawing')!;
    expect(layout.drawing.y + 55).toBeLessThan(layout.shelf.y - 355);
    const end = visit(layout, layout.girl);
    expect(end.u).toBeCloseTo(2.25);
    expect(end.v).toBeCloseTo((625 - layout.drawing.x) / 73.5);
  });

  it.each([0, 1])('follows moves across wall %i regardless of hanging height', turn => {
    const layout = room();
    layout.drawing.turn = turn;
    for (const offset of [1, 294, 588]) {
      for (const y of [0, 900]) {
        const x = 625 + (turn ? -offset : offset);
        layout.drawing = move(layout, 'drawing', { x, y }).pose;
        const end = visit(layout, point(5, 6));
        expect(turn ? end.u : end.v).toBeCloseTo(2.25);
        expect(turn ? end.v : end.u).toBeCloseTo(Math.abs(layout.drawing.x - 625) / 73.5);
      }
    }
  });

  it('stands back beyond the desk and stool when they are under the frame', () => {
    const layout = structuredClone(initial);
    const x = point(tile(layout.stool).u, 0).x;
    const moved = move(layout, 'drawing', { x, y: 550 });
    expect(moved.ok).toBe(true);
    layout.drawing = moved.pose;
    const end = visit(layout, layout.girl);
    expect(end.u).toBeCloseTo(tile(layout.stool).u);
    expect(end.v).toBeGreaterThan(tile(layout.stool).v + .85);
  });

  it('steps to one side if the center line is occupied', () => {
    const layout = room();
    layout.drawing = move(layout, 'drawing', { x: 919, y: 300 }).pose;
    layout.desk = place(4, 2.25, 1);
    const end = visit(layout, point(6, 6));
    expect(Math.abs(end.u - 4)).toBeCloseTo(.99);
    expect(end.v).toBeCloseTo(2.25);
  });

  it('does not cross an impassable row, start outside the floor or visit a stored picture', () => {
    const layout = room(), start = point(4, 6);
    layout.sofa = place(1.3, 4, 1);
    layout.desk = place(4, 4);
    layout.table = place(6.8, 4);
    expect(planWallVisit(layout, start, 'drawing')).toBeNull();
    layout.sofa.stored = true;
    visit(layout, start);
    expect(planWallVisit(layout, point(-1, 3), 'drawing')).toBeNull();
    layout.drawing.stored = true;
    expect(planWallVisit(layout, start, 'drawing')).toBeNull();
  });
});

describe('stock board viewing positions', () => {
  it.each([0, 1])('approaches the ticker on wall %i from the floor, both cushions and the stool', turn => {
    const layout = turn ? rotate(initial, 'stocks')! : initial;
    const { girl, sofa, stool, stocks } = layout;
    const left = planSeat(layout, girl, 'sofa', { ...sofa, x: sofa.x - 35 })!;
    const right = planSeat(layout, girl, 'sofa', { ...sofa, x: sofa.x + 35 })!;
    const chair = planSeat(layout, girl, 'stool', stool)!;
    expect(stocks.turn).toBe(turn);
    for (const start of [girl, left.seat.approach, right.seat.approach, chair.seat.approach]) {
      const end = visit(layout, start, 'stocks');
      expect(turn ? end.v : end.u).toBeCloseTo(Math.abs(stocks.x - 625) / 73.5);
      if (turn) expect(end.u).toBeCloseTo(2.25);
      else expect(end.v).toBeCloseTo(tile(stool).v + .85);
      for (const id of ['desk', 'stool'] as const) {
        const center = tile(layout[id]), size = footprint(id, layout[id].turn);
        const clearance = Math.max(Math.abs(end.u - center.u) - size.u / 2, Math.abs(end.v - center.v) - size.v / 2);
        expect(clearance).toBeGreaterThanOrEqual(footprint('girl', 0).u / 2);
      }
    }
  });

  it('tracks the selected wall piece independently of which one is in storage', () => {
    const layout = structuredClone(initial);
    layout.stocks.stored = true;
    expect(planWallVisit(layout, layout.girl, 'stocks')).toBeNull();
    visit(layout, layout.girl, 'drawing');
    layout.stocks.stored = false;
    layout.drawing.stored = true;
    expect(planWallVisit(layout, layout.girl, 'drawing')).toBeNull();
    visit(layout, layout.girl, 'stocks');
  });
});
