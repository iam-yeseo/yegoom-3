import { describe, expect, it } from 'vitest';
import { footprint, ids, initial, piece, point, tile, type Layout, type Point } from '../src/myroom/layout';
import { stepWalk, walkPath } from '../src/myroom/navigation';

function room() {
  const layout: Layout = structuredClone(initial);
  for (const id of ids) {
    if (piece(id).kind === 'furniture') layout[id].stored = true;
  }
  return layout;
}
const place = (u: number, v: number, turn = 0) => ({ ...point(u, v), turn });
const offset = (a: Point, b: Point) => ({ x: b.x - a.x, y: b.y - a.y });

// Sample the full segments independently of the pathfinder's intersection test.
function checkRoute(layout: Layout, start: Point, path: Point[]) {
  let from = start;
  const bodies = ids.filter(id => !layout[id].stored && !layout[id].parent &&
    ['furniture', 'prop'].includes(piece(id).kind));
  for (const to of path) {
    expect(to).not.toEqual(from);
    for (let i = 0; i <= 100; i++) {
      const p = tile({ x: from.x + (to.x - from.x) * i / 100, y: from.y + (to.y - from.y) * i / 100 });
      expect(Math.min(p.u, p.v, 8 - p.u, 8 - p.v)).toBeGreaterThanOrEqual(.37999);
      for (const id of bodies) {
        const b = tile(layout[id]), size = footprint(id, layout[id].turn);
        const clearance = Math.max(Math.abs(p.u - b.u) - size.u / 2, Math.abs(p.v - b.v) - size.v / 2);
        expect(clearance, id).toBeGreaterThanOrEqual(.37999);
      }
    }
    from = to;
  }
}

describe('tap-to-walk routes', () => {
  it('uses exact unsnapped targets and ignores the previous avatar, rugs, walls and attached props', () => {
    const layout = room(), start = point(1, 4), target = point(7.1278, 4);
    layout.girl = place(2, 4);
    layout.rug = place(3, 4);
    layout.window = place(4, 4);
    layout.cake = { ...place(5, 4), parent: 'table', slot: 0 };
    expect(walkPath(layout, start, target)).toEqual([target]);
    expect(walkPath(layout, target, target)).toEqual([]);
    layout.cake = place(5, 4);
    const path = walkPath(layout, start, target)!;
    expect(path.length).toBeGreaterThan(1);
    checkRoute(layout, start, path);
  });

  it('turns at the corners of a rotated desk and takes a straight line after storage', () => {
    const layout = room(), start = point(1, 5.4), target = point(7, 5.4);
    layout.desk = place(4, 4);
    expect(walkPath(layout, start, target)).toEqual([target]);
    layout.desk.turn = 1;
    const path = walkPath(layout, start, target)!;
    expect(path).toHaveLength(3);
    expect(path.at(-1)).toEqual(target);
    checkRoute(layout, start, path);
    layout.desk.stored = true;
    expect(walkPath(layout, start, target)).toEqual([target]);
  });

  it('clamps a small edge miss but rejects distant taps', () => {
    const start = point(4, 4), layout = room();
    expect(walkPath(layout, start, point(-.1, 5))).toEqual([point(.38, 5)]);
    expect(walkPath(layout, start, point(6, 8.2))).toEqual([point(6, 7.62)]);
    expect(walkPath(layout, start, point(5, 9))).toBeNull();
    expect(walkPath(layout, start, { x: NaN, y: 420 })).toBeNull();
  });

  it('approaches the nearest free edge when the target is occupied', () => {
    const layout = room(), start = point(1, 4);
    layout.stool = place(4, 4);
    const path = walkPath(layout, start, point(4, 4))!;
    expect(path).toHaveLength(1);
    expect(tile(path[0]).u).toBeCloseTo(3.15);
    expect(tile(path[0]).v).toBeCloseTo(4);
    checkRoute(layout, start, path);
  });

  it('routes around the stool and desk in the furnished room', () => {
    const path = walkPath(initial, initial.girl, point(2, .8))!;
    expect(path.length).toBeGreaterThan(1);
    expect(path.at(-1)).toEqual(point(2, .8));
    checkRoute(initial, initial.girl, path);
  });

  it('does not cut through diagonally touching corners', () => {
    const layout = room(), start = point(2, 6), target = point(6, 2);
    layout.stool = place(3.15, 3.15);
    layout.plant = place(4.79, 4.79);
    const path = walkPath(layout, start, target)!;
    expect(path.length).toBeGreaterThan(1);
    checkRoute(layout, start, path);
  });

  it('does not squeeze through an impassable barrier or teleport to the other side', () => {
    const layout = room(), start = point(4, 1);
    layout.sofa = place(1.3, 4, 1);
    layout.desk = place(4, 4);
    layout.table = place(6.8, 4);
    expect(walkPath(layout, start, point(4, 7))).toBeNull();
    layout.table.stored = true;
    const path = walkPath(layout, start, point(4, 7))!;
    expect(path.at(-1)).toEqual(point(4, 7));
    checkRoute(layout, start, path);
  });
});

describe('keyboard movement', () => {
  it('preserves small fractional input and slides along the outer edge', () => {
    const layout = room(), start = point(2, 2);
    expect(stepWalk(layout, start, { x: .034, y: -.56 })).toEqual({ x: start.x + .034, y: start.y - .56 });
    const end = tile(stepWalk(layout, start, offset(start, point(-1, 5))));
    expect(end.u).toBeCloseTo(.38);
    expect(end.v).toBeCloseTo(5);
  });

  it('stops even a very long step at the first contact, slides, then moves freely away', () => {
    const layout = room(), start = point(1, 4);
    layout.stool = place(4, 4);
    const stopped = stepWalk(layout, start, offset(start, point(9, 4)));
    expect(tile(stopped).u).toBeCloseTo(3.15);
    const slide = stepWalk(layout, stopped, offset(stopped, point(4, 4.5)));
    expect(tile(slide).u).toBeCloseTo(3.15);
    expect(tile(slide).v).toBeCloseTo(4.5);
    checkRoute(layout, start, [stopped, slide]);
    expect(tile(stepWalk(layout, slide, offset(slide, start))).u).toBeCloseTo(1);
  });

  it('allows walking away when an edited prop is just inside layout tolerance', () => {
    const layout = room(), start = point(3.16, 4);
    layout.stool = place(4, 4);
    const blocked = stepWalk(layout, start, offset(start, point(5, 4)));
    expect(tile(blocked).u).toBeCloseTo(3.16);
    expect(walkPath(layout, start, point(2, 4))).toEqual([point(2, 4)]);
  });

  it('stops a slide when a second obstacle blocks the wall', () => {
    const layout = room(), start = point(.38, 2);
    layout.plant = place(.6, 4);
    const stopped = stepWalk(layout, start, offset(start, point(-1, 6)));
    expect(tile(stopped).u).toBeCloseTo(.38);
    expect(tile(stopped).v).toBeCloseTo(3.21);
  });
});
