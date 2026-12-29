import { distance, footprint, point, tile, type Layout, type Point } from './layout';
import { walkPath } from './navigation';

/** Walk to the front of the display cabinet. An empty path means it's in reach. */
export function planShelf(layout: Layout, start: Point): Point[] | null {
  const { shelf } = layout;
  if (shelf.stored || layout.girl.stored) return null;
  const center = tile(shelf);
  const [du, dv] = [[1, 0], [0, 1], [-1, 0], [0, -1]][shelf.turn];
  const { u: depth, v: width } = footprint('shelf', 0);
  const radius = footprint('girl', 0).u / 2;

  function inReach(p: Point) {
    const t = tile(p), u = t.u - center.u, v = t.v - center.v;
    const gap = u * du + v * dv - depth / 2 - radius;
    const side = v * du - u * dv;
    return gap >= -.02001 && gap <= .12 && Math.abs(side) <= width / 2;
  }
  if (inReach(start)) return walkPath(layout, start, start);

  // Aim at the cabinet face itself. walkPath projects the target onto the
  // nearest reachable edge, which might be on another piece or behind it.
  const end = width / 2 - radius;
  for (const side of [0, -end, end]) {
    const target = point(center.u + du * depth / 2 - dv * side,
      center.v + dv * depth / 2 + du * side);
    const path = walkPath(layout, start, target);
    if (path && inReach(path.at(-1) ?? start)) return path;
  }
  return null;
}

/** To the glass case, which can be seen from every side: to the one that is nearest on foot. */
export function planDome(layout: Layout, start: Point): Point[] | null {
  const { dome } = layout;
  if (dome.stored || layout.girl.stored) return null;
  const center = tile(dome), half = footprint('dome', 0).u / 2, radius = footprint('girl', 0).u / 2;
  function inReach(p: Point) {
    const t = tile(p), u = Math.abs(t.u - center.u), v = Math.abs(t.v - center.v);
    const gap = Math.max(u, v) - half - radius;
    return gap >= -.02001 && gap <= .12 && Math.min(u, v) <= half;
  }
  if (inReach(start)) return walkPath(layout, start, start);
  const length = (path: Point[]) => path.reduce((sum, p, i) => sum + distance(p, path[i - 1] ?? start), 0);
  let best: Point[] | null = null;
  for (const [du, dv] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) {
    const path = walkPath(layout, start, point(center.u + du * half, center.v + dv * half));
    if (path && inReach(path.at(-1) ?? start) && (!best || length(path) < length(best))) best = path;
  }
  return best;
}
