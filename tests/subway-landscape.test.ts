import { Raycaster, Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SUBWAY_ROUTES, SUBWAY_WORLD, subwayCourse } from '../shared/subway-engine';
import { buildLandscape } from '../src/subway/landscape';
import { Scenery } from '../src/subway/scenery';

describe('outdoor subway scenery without downloaded artwork', () => {
  beforeEach(() => {
    // Keep all image requests pending and test actual Three.js surfaces.
    vi.stubGlobal('Image', class extends EventTarget {});
    vi.stubGlobal('document', {
      createElement: () => ({ getContext: () => null }),
      createElementNS: () => new EventTarget(),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  for (const [line, route] of SUBWAY_ROUTES.entries()) {
    if (route.underground) continue;
    it(`keeps a floor on both sides of the ${route.id} track from approach through overrun`, () => {
      const world = new Scenery(subwayCourse(504828, line), () => {});
      buildLandscape(world);
      world.flush();
      world.root.updateMatrixWorld();
      const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0));
      function floorAt(x: number, z: number) {
        ray.ray.origin.set(x, 0, z);
        const hit = ray.intersectObject(world.root)[0];
        expect(hit, `no surface below x=${x}, z=${z}`).toBeDefined();
        return hit.point.y;
      }
      const base = route.id === 'city' ? -26 : route.id === 'river' ? -6.72 : -4;
      for (const z of [0, world.entry + 17, world.entry, world.mark, world.mark - SUBWAY_WORLD.passBeyond]) {
        for (const x of [-18, -5, 5, 18]) expect(floorAt(x, z)).toBeGreaterThan(base);
        // Water alone must not count as ground on the cliff side.
        if (route.id === 'coast') expect(floorAt(5, z)).toBeGreaterThan(-1);
      }
      // The outside camera looks back past the start of the line.
      for (const z of [world.start + 120, world.end - 120]) expect(floorAt(-100, z)).toBeGreaterThan(base);
    });
  }
});
