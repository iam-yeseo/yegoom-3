import { describe, expect, it } from 'vitest';
import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { COURSE, GREENWAY } from '../shared/olympics/golf';
import { greenHeight } from '../shared/olympics/golf-slope';
import { makeGolfBall } from '../src/olympics/play/golf-ball';
import { GREEN_SEGMENTS, greenBoundary, greenGeometry, makeCup } from '../src/olympics/play/golf-green';

const down = (x: number, z: number) => new Raycaster(new Vector3(x, 1, z), new Vector3(0, -1, 0));

describe('3D putting green', () => {
  it('joins the flat island contour and preserves the grass texture coordinates', () => {
    const key = (x: number, z: number) => `${Math.fround(x)},${Math.fround(z)}`;
    for (const hole of COURSE) {
      const geometry = greenGeometry(hole), { position, uv } = geometry.attributes;
      const rim = new Set(greenBoundary(hole).getPoints(GREEN_SEGMENTS).map(p => key(p.x, p.y)));
      const { green } = hole;
      let error = 0;
      for (let i = 0; i < position.count; i++) {
        const x = position.getX(i), z = position.getZ(i);
        if (position.getY(i) === 0) rim.delete(key(x, z));
        error = Math.max(error, Math.abs(uv.getX(i) - (.5 + (x - green.x) / (2 * green.rx))),
          Math.abs(uv.getY(i) - (.5 - (z - green.y) / (2 * green.ry))));
      }
      expect(rim.size, hole.name).toBe(0);
      expect(error, hole.name).toBeLessThan(.000002);
      geometry.dispose();
    }
  });

  it('matches the rolling surface between vertices, even on off-centre greens', () => {
    const surface = new MeshBasicMaterial({ side: DoubleSide });
    for (const hole of COURSE) {
      const mesh = new Mesh(greenGeometry(hole), surface), { green, cup } = hole;
      for (let i = 0; i < 8; i++) {
        const angle = (i + .37) * Math.PI / 4;
        const dx = green.x + green.rx * Math.cos(angle) - cup.x;
        const dz = green.y + green.ry * Math.sin(angle) - cup.y;
        for (const t of [.08, .31, .64, .87, .96]) {
          const x = cup.x + t * dx, z = cup.y + t * dz;
          const hit = down(x, z).intersectObject(mesh)[0]!;
          expect(Math.abs(hit.point.y - greenHeight(hole, x, z)), hole.name).toBeLessThan(.002);
        }
      }
      mesh.geometry.dispose();
    }
    surface.dispose();
  });

  it('cuts through the sloping grass at the scoring radius and seats the lip flush all around it', () => {
    const surface = new MeshBasicMaterial({ side: DoubleSide });
    for (const hole of COURSE) {
      const turf = new Mesh(greenGeometry(hole), surface), cup = makeCup(hole);
      cup.updateMatrixWorld();
      const { x, y: z } = hole.cup, base = greenHeight(hole, x, z);
      expect(down(x, z).intersectObject(turf), hole.name).toHaveLength(0);
      for (let i = 0; i < 8; i++) {
        const angle = (i + .21) * Math.PI / 4;
        const ray = (r: number) => down(x + r * Math.cos(angle), z + r * Math.sin(angle));
        const inside = ray(GREENWAY.cup - .001), outside = ray(GREENWAY.cup + .001);
        expect(inside.intersectObject(turf), hole.name).toHaveLength(0);
        expect(inside.intersectObject(cup)[0]!.point.y, hole.name).toBeLessThan(base - .05);
        const grass = outside.intersectObject(turf)[0]!.point, lip = outside.intersectObject(cup)[0]!.point;
        expect(grass.y, hole.name).toBeCloseTo(greenHeight(hole, grass.x, grass.z), 4);
        expect(lip.y, hole.name).toBeCloseTo(grass.y, 3);
      }
      const origin = new Vector3(x, base - GREENWAY.ball, z);
      const wall = new Raycaster(origin, new Vector3(1, 0, 0)).intersectObject(cup);
      expect(wall[0]!.distance, hole.name).toBeGreaterThan(GREENWAY.ball);
      expect(wall[0]!.distance, hole.name).toBeLessThan(GREENWAY.cup);
      const floor = down(x, z).intersectObject(cup)[0]!.point.y;
      expect(base - floor, hole.name).toBeGreaterThan(2 * GREENWAY.ball);
      expect(down(x + GREENWAY.ball, z).intersectObject(cup)[0]!.point.y, hole.name).toBeCloseTo(floor, 5);
      turf.geometry.dispose(); cup.geometry.dispose(); cup.material.dispose();
    }
    surface.dispose();
  });

  it('sculpts the dimples inside the ball shell', () => {
    const ball = makeGolfBall(), position = ball.geometry.getAttribute('position');
    const v = new Vector3(), recesses = new Set<string>();
    let outer = 0;
    for (let i = 0; i < position.count; i++) {
      const r = v.fromBufferAttribute(position, i).length();
      outer = Math.max(outer, r);
      if (r < .97) recesses.add(v.toArray().map(n => Math.round(n * 1000)).join(','));
    }
    expect(outer).toBeCloseTo(1);
    expect(recesses.size).toBeGreaterThanOrEqual(90);
    ball.geometry.dispose();
    if (!Array.isArray(ball.material)) ball.material.dispose();
  });
});
