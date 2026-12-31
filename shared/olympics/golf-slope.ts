import type { GolfHole, Spot } from './golf-course';

/** Tilt the centre of the green and ease back into the flat apron with
 * continuous elevation and grade at the elliptical boundary. */
export function greenHeight({ green, slope }: GolfHole, x: number, y: number): number {
  const u = x - green.x, v = y - green.y;
  const t = Math.max(0, 1 - (u / green.rx) ** 2 - (v / green.ry) ** 2);
  return -(u * slope.x + v * slope.y) * t * t;
}

/** Negative gradient of greenHeight. The moving grid and the rolling
 * simulation both read this vector at their own position in world space. */
export function greenSlope({ green, slope }: GolfHole, x: number, y: number): Spot {
  const u = x - green.x, v = y - green.y;
  const a = u / (green.rx * green.rx), b = v / (green.ry * green.ry);
  const t = 1 - u * a - v * b;
  if (t <= 0) return { x: 0, y: 0 };
  const falloff = 4 * t * (u * slope.x + v * slope.y);
  return { x: slope.x * t * t - falloff * a, y: slope.y * t * t - falloff * b };
}
