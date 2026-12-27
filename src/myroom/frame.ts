import { point, tile, type Layout, type Point } from './layout';
import { walkPath } from './navigation';

/** Find a viewing position in front of a wall piece, or [] if already there. */
export function planWallVisit(layout: Layout, start: Point, id: 'drawing' | 'stocks'): Point[] | null {
  if (layout[id].stored || layout.girl.stored) return null;

  // Raising a wall decoration shifts both tile coordinates equally. Their
  // difference gives the distance along the wall, independent of hanging height.
  const { u, v } = tile(layout[id]);
  const right = u > v, along = Math.abs(u - v);
  function inView(p: Point) {
    const t = tile(p);
    const depth = right ? t.v : t.u;
    const side = (right ? t.u : t.v) - along;
    return depth >= 1.25 && depth <= 3.5 && Math.abs(side) <= 1;
  }
  // A picture can be viewed at an angle. For the ticker, prefer a centered
  // position even if the player just stood up next to the stool.
  const here = inView(start) ? walkPath(layout, start, start) : null;
  if (id === 'drawing' && here) return here;

  // Start centered. Furniture may require standing farther back or to one
  // side. Check the actual endpoint since walkPath can adjust blocked targets.
  for (const side of [0, -.8, .8]) {
    for (const depth of [2.25, 3.25, 1.5]) {
      const target = right ? point(along + side, depth) : point(depth, along + side);
      const path = walkPath(layout, start, target);
      if (path && inView(path.at(-1) ?? start)) return path;
    }
  }
  return here;
}
