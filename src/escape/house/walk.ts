/** Where a walker may stand, and the way from one place to another. No browser needed. */
export type Point = [number, number];
export type Rect = [number, number, number, number];
export interface Floor {
  size: Point;
  /** Feet stay inside these, and outside every block. */
  walk: Rect[];
  block: Rect[];
}
export const inside = (x: number, y: number, r: Rect) => x >= r[0] && x <= r[2] && y >= r[1] && y <= r[3];
const CELL = 8, WIDE = 11, DEEP = 4;
const corners: Point[] = [[-WIDE, -DEEP], [WIDE, -DEEP], [-WIDE, DEEP], [WIDE, DEEP]];

export function ground({ size, walk, block }: Floor, people: Point[] = []) {
  const solid: Rect[] = [...block, ...people.map(([x, y]): Rect => [x - 24, y - 9, x + 24, y + 7])];
  const free = (x: number, y: number) => corners.every(([a, b]) => walk.some(r => inside(x + a, y + b, r)))
    && !solid.some(r => x + WIDE > r[0] && x - WIDE < r[2] && y + DEEP > r[1] && y - DEEP < r[3]);
  const W = Math.ceil(size[0] / CELL), H = Math.ceil(size[1] / CELL);
  const middle = (i: number): Point => [(i % W + .5) * CELL, (Math.floor(i / W) + .5) * CELL];
  const grid = Array.from({ length: W * H }, (_, i) => free(...middle(i)));
  const clear = (a: Point, b: Point) => {
    const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4);
    for (let i = 1; i <= steps; i++) if (!free(a[0] + (b[0] - a[0]) * i / steps, a[1] + (b[1] - a[1]) * i / steps)) return false;
    return true;
  };
  function nearest(x: number, y: number) {
    let best = -1, least = Infinity;
    for (let i = 0; i < grid.length; i++) {
      if (!grid[i]) continue;
      const [cx, cy] = middle(i), d = (cx - x) ** 2 + (cy - y) ** 2;
      if (d < least) { least = d; best = i; }
    }
    return best;
  }
  /** Corners to walk through, ending as close to the goal as a foot can stand. */
  function route(from: Point, to: Point): Point[] {
    const start = nearest(...from), end = nearest(...to), came = new Map([[start, -1]]), queue = [start];
    for (let head = 0; head < queue.length && !came.has(end); head++) {
      const c = queue[head]!, cx = c % W;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as Point[]) {
        const next = c + dx + dy * W;
        if (cx + dx < 0 || cx + dx >= W || !grid[next] || came.has(next)) continue;
        if (dx && dy && !(grid[c + dx] && grid[c + dy * W])) continue;
        came.set(next, c); queue.push(next);
      }
    }
    if (!came.has(end)) return [];
    const cells: Point[] = [];
    for (let c = end; c !== -1; c = came.get(c)!) cells.unshift(middle(c));
    if (free(...to) && clear(cells[cells.length - 1]!, to)) cells.push(to);
    const path: Point[] = [];
    let at = from;
    for (let i = 0; i < cells.length;) {
      let j = cells.length - 1;
      while (j > i && !clear(at, cells[j]!)) j--;
      path.push(at = cells[j]!); i = j + 1;
    }
    return path;
  }
  return { free, route };
}
export type Ground = ReturnType<typeof ground>;
