import { describe, expect, it } from 'vitest';
import { ids, initial, piece, point, tile, type Layout } from '../src/myroom/layout';
import { planSeat, restoreSeat } from '../src/myroom/seating';

function room() {
  const layout: Layout = structuredClone(initial);
  for (const id of ids) if (piece(id).kind === 'furniture') layout[id].stored = true;
  return layout;
}
const place = (u: number, v: number, turn = 0) => ({ ...point(u, v), turn });

describe('seating in the room', () => {
  it('reaches either cushion in the furnished room without crossing the coffee table', () => {
    for (const slot of [0, 1]) {
      const tap = { x: initial.sofa.x + (slot ? 50 : -25), y: initial.sofa.y - 60 };
      const { seat, path } = planSeat(initial, initial.girl, 'sofa', tap)!;
      expect(seat.slot).toBe(slot);
      expect(path.at(-1)).toEqual(seat.approach);
      expect(tile(seat.approach).u).toBeLessThan(tile(initial.table).u - 1.54);
    }
  });

  it.each([
    { turn: 0, du: 1, dv: 0, left: 0, back: false, flip: false },
    { turn: 1, du: 0, dv: 1, left: 0, back: false, flip: true },
    { turn: 2, du: -1, dv: 0, left: 1, back: true, flip: true },
    { turn: 3, du: 0, dv: -1, left: 1, back: true, flip: false },
  ])('follows both cushions around sofa turn $turn and walks around the back', ({ turn, du, dv, left, back, flip }) => {
    const layout = room();
    layout.sofa = place(4, 4, turn);
    const start = point(4 - du * 2, 4 - dv * 2);
    for (const side of [-1, 1]) {
      const tap = { x: layout.sofa.x + side * 50, y: layout.sofa.y - 60 };
      const { seat, path } = planSeat(layout, start, 'sofa', tap)!;
      expect(seat).toMatchObject({ id: 'sofa', slot: side < 0 ? left : 1 - left, back, flip });
      expect(Math.abs(tap.x - seat.hip.x)).toBeLessThan(30);
      expect(path.length).toBeGreaterThan(2);
      expect(path.at(-1)).toEqual(seat.approach);
      const floor = tile(seat.approach);
      expect((floor.u - 4) * du + (floor.v - 4) * dv).toBeCloseTo(1.08);
      expect(planSeat(layout, seat.approach, 'sofa', tap)).toEqual({ seat, path: [] });
      layout.girl = { ...seat.approach, turn: 0 };
      expect(restoreSeat(layout, 'sofa', seat.slot)).toEqual(seat);
      expect(restoreSeat(layout, 'sofa', 1 - seat.slot)).toBeNull();
    }
  });

  it('allows a slight sideways step, then falls back to the free cushion when fully blocked', () => {
    const layout = room(), tap = point(4, 4.47), start = point(6, 3);
    layout.sofa = place(4, 4);
    layout.plant = place(5.2, 5.13);
    const { seat } = planSeat(layout, start, 'sofa', tap)!;
    expect(seat.slot).toBe(0);
    expect(tile(seat.approach).v).toBeCloseTo(4.34);
    layout.girl = { ...seat.approach, turn: 0 };
    expect(restoreSeat(layout, 'sofa', 0)).toEqual(seat);
    layout.plant = place(5.2, 4.47);
    expect(restoreSeat(layout, 'sofa', 0)).toBeNull();
    expect(planSeat(layout, start, 'sofa', tap)?.seat.slot).toBe(1);
  });

  it('cannot sit through a table, a wall or an impassable row of furniture', () => {
    const layout = room(), start = point(1, 4);
    layout.sofa = place(4, 4);
    layout.table = place(5.9, 4);
    expect(planSeat(layout, start, 'sofa', layout.sofa)).toBeNull();
    layout.table.stored = true;
    layout.sofa = place(7.31, 4);
    expect(planSeat(layout, start, 'sofa', layout.sofa)).toBeNull();
    layout.sofa = place(1.3, 4, 1);
    layout.desk = place(4, 4);
    layout.table = place(6.8, 4);
    expect(planSeat(layout, point(1, 1), 'sofa', layout.sofa)).toBeNull();
  });

  it('prefers the forward stool edge in the default room and follows the stool turn', () => {
    const layout = structuredClone(initial);
    for (const turn of [0, 1]) {
      layout.stool.turn = turn;
      const { seat } = planSeat(layout, layout.girl, 'stool', layout.stool)!;
      expect(seat).toMatchObject({
        id: 'stool', slot: 0, back: false, flip: !!turn,
        hip: { x: layout.stool.x, y: layout.stool.y - 74 },
      });
      expect(seat.approach.y).toBeGreaterThan(layout.stool.y);
    }
  });

  it('faces away from an obstruction and restores only a valid approach', () => {
    const layout = room();
    layout.stool = place(4, 4);
    layout.desk = place(5.3, 4, 1);
    const { seat } = planSeat(layout, point(4, 7), 'stool', layout.stool)!;
    expect(seat).toMatchObject({ back: false, flip: true });
    layout.girl = { ...seat.approach, turn: 1 };
    expect(restoreSeat(layout, 'stool', 0)).toEqual(seat);
    expect(restoreSeat(layout, 'stool', 1)).toBeNull();
    layout.stool.stored = true;
    expect(restoreSeat(layout, 'stool', 0)).toBeNull();
    expect(planSeat(layout, layout.girl, 'stool', layout.stool)).toBeNull();
  });

  it('can use the rear edge of a stool tucked into a corner', () => {
    const layout = room();
    layout.stool = place(7.5, 7.5);
    const { seat } = planSeat(layout, point(4, 4), 'stool', layout.stool)!;
    expect(seat.back).toBe(true);
    layout.girl = { ...seat.approach, turn: 0 };
    expect(restoreSeat(layout, 'stool', 0)).toEqual(seat);
    layout.stool = place(4, 4);
    expect(restoreSeat(layout, 'stool', 0)).toBeNull();
  });
});
