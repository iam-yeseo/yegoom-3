import type { PerspectiveCamera } from "three";

/** The driver's field of view, top to bottom, in degrees. */
export const CAB_FOV = 66;
/** The yellow bar across the rails. Its centre is where the bumper should stand. */
export const STOP_LINE = { y: 0.177, height: 0.02, depth: 0.175 } as const;

type Box = Pick<DOMRectReadOnly, "left" | "right" | "top" | "width" | "height">;
export interface CabSight {
  /** The height the field of view spans and where the screen sits inside it,
   * as PerspectiveCamera.setViewOffset takes them. */
  fullHeight: number; offsetX: number; offsetY: number;
  /** How far below the camera's axis the track leaves the picture, in radians. */
  dip: number;
}

/** Aims through the clear part of the screen (`frame`), including the left
 * column in landscape. A shifted frustum keeps verticals straight and the HUD
 * fixed. The track leaves the picture under the desk when the desk lies across
 * it, and at the bottom of the screen when the desk stands beside it. */
export function cabSight(width: number, height: number, canvas: Box, frame: Box, desk: Box): CabSight {
  const fullHeight = Math.max(1, Math.min(height, frame.height * 1.5));
  const focusX = frame.left - canvas.left + frame.width / 2;
  const focusY = Math.min(height / 2, frame.top - canvas.top + frame.height * 0.6);
  const deskTop = desk.top - canvas.top;
  const across = deskTop > focusY && desk.left - canvas.left <= focusX && focusX <= desk.right - canvas.left;
  const edge = across ? Math.min(height, deskTop) : height;
  const dip = Math.atan((edge - focusY) / (fullHeight / 2) * Math.tan(CAB_FOV * Math.PI / 360));
  return { fullHeight, offsetX: width / 2 - focusX, offsetY: fullHeight / 2 - focusY, dip };
}

/** Seats the driver behind the bumper (at z = -x) by exactly what the screen
 * needs: the stop line comes to rest on the edge where the track leaves the
 * picture, still in full view, when the remaining distance reads zero. The
 * setback depends only on the screen and the brake's nod, never on the
 * distance, so apparent speed tracks the simulation throughout. */
export function seatCab(camera: PerspectiveCamera, dip: number, x: number, brake: number, sway: number) {
  const rock = Math.sin(x * 0.22) * 0.004 * sway, bob = Math.sin(x * 0.5) * 0.0025 * sway;
  const eye = 2.75 + bob, nod = 0.05 + brake * 0.006;
  const drop = eye - (STOP_LINE.y - STOP_LINE.height / 2);
  camera.position.set(-0.45 + rock, eye, -x + STOP_LINE.depth / 2 + drop / Math.tan(dip + nod));
  camera.rotation.set(-nod, 0, rock * 0.25);
}
