import type { Spot } from './golf-course';

/** March the zero contour of the actual playing area. Each grid edge has a
 * unique key so adjacent cells join exactly, including at bays and inlets. */
export function contours(margins: Float32Array, cols: number, left: number, top: number, step: number) {
  const rows = margins.length / cols;
  const x = (i: number) => i % cols * step + left;
  const z = (i: number) => Math.floor(i / cols) * step + top;
  const links = new Map<number, number[]>(), points = new Map<number, Spot>();
  const edge = (a: number, b: number) => {
    const key = Math.min(a, b) * 2 + (Math.abs(a - b) === 1 ? 0 : 1);
    const f = margins[a]! / (margins[a]! - margins[b]!);
    points.set(key, { x: x(a) + (x(b) - x(a)) * f, y: z(a) + (z(b) - z(a)) * f });
    return key;
  };
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
    const i = r * cols + c;
    const above = margins[i]! > 0, right = margins[i + 1]! > 0;
    const below = margins[i + cols]! > 0, corner = margins[i + cols + 1]! > 0;
    if (above === right && right === below && below === corner) continue;
    const crossing: number[] = [];
    if (above !== right) crossing.push(edge(i, i + 1));
    if (right !== corner) crossing.push(edge(i + 1, i + 1 + cols));
    if (below !== corner) crossing.push(edge(i + cols, i + cols + 1));
    if (above !== below) crossing.push(edge(i, i + cols));
    for (let k = 0; k < crossing.length; k += 2) {
      const a = crossing[k]!, b = crossing[k + 1]!;
      links.set(a, [...(links.get(a) ?? []), b]); links.set(b, [...(links.get(b) ?? []), a]);
    }
  }
  const loops: Spot[][] = [];
  for (const start of links.keys()) {
    const loop: Spot[] = [];
    let id: number | undefined = start;
    while (id !== undefined) {
      loop.push(points.get(id)!);
      const next: number | undefined = links.get(id)?.find(k => links.has(k));
      links.delete(id); id = next;
    }
    if (loop.length > 3) loops.push(loop);
  }
  return loops.sort((a, b) => b.length - a.length);
}
