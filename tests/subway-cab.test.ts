import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { CAB_FOV, STOP_LINE, cabSight, seatCab } from '../src/subway/cab';

// The driver judges the stop by eye: the yellow line must reach the edge where
// the track leaves the picture exactly when the remaining distance reads zero.
const box = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width });
// Each screen as measured in the browser: the play view's frame and the controls.
const SCREENS = [
  { name: 'a phone held upright', width: 390, height: 844, frame: box(17.3, 60.5, 355.3, 533), desk: box(16, 603.5, 358, 226.5), edge: 603.5 },
  { name: 'a small phone held upright', width: 320, height: 568, frame: box(53.5, 47, 213, 319.5), desk: box(16, 372.5, 288, 187.5), edge: 372.5 },
  { name: 'a phone on its side, controls beside the track', width: 829, height: 390, frame: box(49.9, 11, 245.3, 367.9), desk: box(323.1, 124.5, 448, 187.5), edge: 390 },
  { name: 'a desktop window', width: 1280, height: 800, frame: box(8, 94.7, 1264, 551.3), desk: box(0, 646, 1280, 114), edge: 646 },
] as const;
const DISTANCE = 523;

function cab(screen: typeof SCREENS[number]) {
  const camera = new PerspectiveCamera(CAB_FOV, 1, 0.12, 730);
  const sight = cabSight(screen.width, screen.height, box(0, 0, screen.width, screen.height), screen.frame, screen.desk);
  camera.setViewOffset(screen.width, sight.fullHeight, sight.offsetX, sight.offsetY, screen.width, screen.height);
  /** The screen row of the line's near edge with `remaining` metres to go. */
  function row(remaining: number, brake = 0, sway = 0, across = 0) {
    seatCab(camera, sight.dip, DISTANCE - remaining, brake, sway);
    camera.updateMatrixWorld();
    const near = new Vector3(across, STOP_LINE.y - STOP_LINE.height / 2, -DISTANCE + STOP_LINE.depth / 2).project(camera);
    return (1 - near.y) / 2 * screen.height;
  }
  return { camera, sight, row };
}

describe('the cab view of the stop line', () => {
  for (const screen of SCREENS) {
    it(`rests the line on the edge of the track's picture at zero on ${screen.name}`, () => {
      const { row } = cab(screen);
      // Whatever the brake's nod, and anywhere across the rails.
      for (const brake of [0, 0.4, 1.2]) {
        for (const across of [-1.36, 0, 1.36]) expect(row(0, brake, 0, across)).toBeCloseTo(screen.edge, 6);
      }
      // The ride's sway may move it by less than a pixel.
      expect(Math.abs(row(0, 1.2, 1) - screen.edge)).toBeLessThan(1);
    });

    it(`keeps the line in view before the mark and takes it away after on ${screen.name}`, () => {
      const { row } = cab(screen);
      let previous = 0;
      for (const remaining of [40, 10, 3, 1, 0.3, 0.05]) {
        const y = row(remaining, 0.8);
        // It only ever comes closer, and stays clear of the edge until zero.
        expect(y).toBeGreaterThan(previous);
        expect(y).toBeLessThan(screen.edge - 0.5);
        previous = y;
      }
      expect(row(-0.05, 0.8)).toBeGreaterThan(screen.edge + 0.5);
    });

    it(`sits the same distance behind the bumper all along the line on ${screen.name}`, () => {
      const { camera, sight } = cab(screen);
      const behind = [0, 120, DISTANCE, DISTANCE + 9].map(x => {
        seatCab(camera, sight.dip, x, 0.8, 0);
        return camera.position.z + x;
      });
      for (const back of behind) expect(back).toBeCloseTo(behind[0], 9);
      // Near enough that the rails still rush under the cab.
      expect(behind[0]).toBeGreaterThan(2);
      expect(behind[0]).toBeLessThan(8);
    });
  }

  it('falls back to the bottom of the screen while the controls are not laid out', () => {
    const { width, height, frame } = SCREENS[0];
    const hidden = cabSight(width, height, box(0, 0, width, height), frame, box(0, 0, 0, 0));
    const beside = cabSight(width, height, box(0, 0, width, height), frame, box(width, 0, 0, height));
    expect(hidden.dip).toBe(beside.dip);
    expect(hidden.dip).toBeGreaterThan(cabSight(width, height, box(0, 0, width, height), frame, SCREENS[0].desk).dip);
  });
});
