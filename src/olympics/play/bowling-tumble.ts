import { Quaternion, Vector3 } from "three";
import { LANE, PIN_FRAME_DT, type BowlResult, type PinSpot } from "../../../shared/olympics/bowling";

// The judge works out a throw on the flat lane: where every pin goes and which
// ones fall. This gives that crash its third dimension: each pin keeps the
// judge's place on the lane at every moment, and topples, hops and rolls around
// it. Nothing here can change a score.

/** Where a pin is: its middle (x across, h up, y along the lane) and how it lies. */
export interface PinPose { x: number; h: number; y: number; turn: Quaternion }
export interface BallPose { x: number; h: number; y: number }
export interface Tumble {
  seconds: number;
  ball(at: number): BallPose;
  /** `null` for a pin that did not stand in this throw. */
  pin(index: number, at: number, pose: PinPose): PinPose | null;
}

/** A pin's middle is this high above its foot. */
export const PIN_MIDDLE = .15;
/** The floor of the pit behind the pins, and the curtain at its end. */
const PIT_FLOOR = -.1, CURTAIN = 20.22;
/** How wide a pin is at a few heights: enough of its outline to lie and bounce on. */
const RINGS = [[0, .036], [.12, .071], [.267, .028], [.36, .038], [.392, .016]].map(([height, r]) => ({ at: height! - PIN_MIDDLE, r: r! }));
const GRAVITY = 9.8, STEPS = 4, DT = PIN_FRAME_DT / STEPS;
/** A pin's resistance to being tipped, per kilogram (m²). */
const INERTIA = .0125;
/** x, h, y and the turn, for every pin and picture. */
const SIZE = 7;

/** How high the floor is under a point: the lane, a gutter beside it, or the pit. */
export function floorAt(x: number, y: number): number {
  if (y > LANE.pit) return PIT_FLOOR;
  const beside = Math.abs(x) - LANE.half;
  if (beside <= 0) return 0;
  const across = Math.min(1, Math.abs(beside - .12) / .112);
  return -.012 - .085 * Math.sqrt(1 - across * across);
}
/** The same small differences every time the same throw is shown. */
const chance = (...keys: number[]) => {
  let value = 0x9e3779b9;
  for (const key of keys) { value = Math.imul(value ^ (key + 0x7f4a7c15), 0x85ebca6b); value ^= value >>> 13; }
  return (value >>> 0) / 2 ** 32;
};

/** The judge's way of one body, going on past the point where he stops looking. */
function follow(count: number, seen: number, at: (frame: number) => { x: number; y: number; gone?: boolean }) {
  const path = new Float32Array(count * 2);
  let x = 0, y = 0, vx = 0, vy = 0, free = false;
  for (let frame = 0; frame < count; frame++) {
    const now = frame < seen && !free ? at(frame) : null;
    if (now && !now.gone && now.y < LANE.pit) {
      if (frame) { vx = now.x - x; vy = now.y - y; }
      x = now.x; y = now.y;
      // He lets go of a body the moment it is in the pit.
      if (frame === seen - 1) { vx = 0; vy = 0; }
    } else if (now || free) {
      free = true;
      x += vx; y += vy; vx *= .95; vy *= .95;
      if (y > CURTAIN) { y = CURTAIN; vy *= -.2; vx *= .5; }
    }
    path[frame * 2] = x; path[frame * 2 + 1] = y;
  }
  return path;
}

const UP = new Vector3(0, 1, 0), axis = new Vector3(), low = new Vector3(), arm = new Vector3(), lever = new Vector3(), step = new Quaternion();
/** The lowest point of a ring around the pin's axis, seen from its middle. */
function lowest(ring: typeof RINGS[number]) {
  low.copy(axis).multiplyScalar(axis.y).sub(UP);
  const tilt = low.length();
  arm.copy(axis).multiplyScalar(ring.at);
  if (tilt > 1e-4) arm.addScaledVector(low, ring.r / tilt);
  return arm;
}
function tumblePin(path: Float32Array, count: number, falls: number, pin: number, key: number): Float32Array {
  const out = new Float32Array(count * SIZE), turn = new Quaternion(), spin = new Vector3();
  let h = PIN_MIDDLE, vh = 0, loose = false, nudged = -1;
  const lean = new Vector3();
  for (let frame = 0; frame < count; frame++) {
    const x = path[frame * 2]!, y = path[frame * 2 + 1]!, to = Math.min(count - 1, frame + 1);
    // Three.js looks down the lane along -z.
    const vx = (path[to * 2]! - x) / PIN_FRAME_DT, vz = -(path[to * 2 + 1]! - y) / PIN_FRAME_DT, speed = Math.hypot(vx, vz);
    if (!loose && frame >= falls) {
      loose = true;
      const luck = (salt: number) => chance(key, pin, salt) * 2 - 1, away = speed > .05 ? Math.atan2(vz, vx) : chance(key, pin, 9) * Math.PI * 2;
      const dx = Math.cos(away), dz = Math.sin(away);
      // Tipped the way it is knocked; a hard knock low down sometimes whips the head back instead.
      const push = Math.min(11, 2.4 + speed * 1.15) * (speed > 3.5 && luck(1) > .5 ? -.9 : 1);
      lean.set(dx, 0, dz);
      spin.set(dz * push, luck(2) * speed * 1.6, -dx * push).addScaledVector(lean, luck(3) * Math.min(5, speed));
      vh = Math.min(2.1, speed * (.22 + .12 * luck(4)));
    }
    if (loose) for (let i = 0; i < STEPS; i++) {
      const share = i / STEPS, floor = floorAt(x + vx * PIN_FRAME_DT * share, y - vz * PIN_FRAME_DT * share);
      vh -= GRAVITY * DT; h += vh * DT;
      const rate = spin.length();
      if (rate > 1e-5) turn.premultiply(step.setFromAxisAngle(low.copy(spin).divideScalar(rate), rate * DT)).normalize();
      let touching = false;
      axis.copy(UP).applyQuaternion(turn);
      for (const ring of RINGS) {
        const point = lowest(ring), deep = floor - (h + point.y);
        if (deep <= 0) continue;
        touching = true;
        h += Math.min(deep, .012);
        lever.crossVectors(point, UP);
        const closing = vh + spin.dot(lever);
        if (closing >= 0) continue;
        const knock = -(closing < -.5 ? 1.36 : 1) * closing / (1 + lever.lengthSq() / INERTIA);
        vh += knock; spin.addScaledVector(lever, knock / INERTIA);
      }
      if (touching) {
        spin.multiplyScalar(1 - 3.2 * DT);
        // The judge has it down, so it may not come to rest on its foot (or its head).
        if (Math.abs(axis.y) > .8) spin.addScaledVector(lever.crossVectors(UP, Math.hypot(axis.x, axis.z) > .02 ? axis : lean).normalize(), 26 * DT * Math.sign(axis.y));
        // Lying down, it rolls along with the way it still slides.
        const flat = 1 - Math.abs(axis.y);
        const roll = (vz * axis.x - vx * axis.z) / .071 * flat;
        spin.addScaledVector(axis, (roll - spin.dot(axis)) * Math.min(1, 14 * DT));
      }
    } else if (nudged < 0 && speed > .02) { nudged = frame; lean.set(vz, 0, -vx).divideScalar(speed); }
    let height = h;
    if (!loose && nudged >= 0) {
      // Only brushed: it rocks on its foot and stays.
      const t = (frame - nudged) * PIN_FRAME_DT, rock = .13 * Math.sin(t * 15) * Math.exp(-t * 3.4);
      turn.setFromAxisAngle(lean, rock); height = PIN_MIDDLE * Math.cos(rock) + .036 * Math.abs(Math.sin(rock));
    }
    out.set([x, height, y, turn.x, turn.y, turn.z, turn.w], frame * SIZE);
  }
  return out;
}

const from = new Quaternion(), onward = new Quaternion();
/** The whole crash of one throw, ready to be shown at any moment of it. */
export function tumble(result: BowlResult, rack: readonly PinSpot[]): Tumble {
  const { frames, input } = result, seen = frames.length, key = input.pos * 40_503 + input.aim * 211 + input.power;
  const count = Math.min(200, seen + 50), seconds = (count - 1) * PIN_FRAME_DT;
  const ballPath = follow(count, seen, frame => frames[frame]!.ball), ballHeight = new Float32Array(count);
  for (let frame = 0, h = 0, vh = 0; frame < count; frame++) {
    const floor = floorAt(ballPath[frame * 2]!, ballPath[frame * 2 + 1]!);
    for (let i = 0; i < STEPS; i++) { vh -= GRAVITY * DT; h += vh * DT; if (h < floor) { h = floor; vh = vh < -.4 ? -vh * .3 : 0; } }
    ballHeight[frame] = h + LANE.ballRadius;
  }
  const pins = rack.map((_, pin) => {
    if (!seen || !frames[0]!.pins[pin]) return null;
    const falls = result.fallen.includes(pin) ? frames.findIndex(frame => frame.pins[pin]!.fallen) : Infinity;
    return tumblePin(follow(count, seen, frame => frames[frame]!.pins[pin]!), count, falls < 0 ? seen - 1 : falls, pin, key);
  });
  const place = (at: number) => { const exact = Math.max(0, Math.min(count - 1, at / PIN_FRAME_DT)), frame = Math.min(count - 2, Math.floor(exact)); return { frame, share: exact - frame }; };
  return {
    seconds,
    ball(at) {
      const { frame, share } = place(at), a = frame * 2, mixed = (one: number, two: number) => one + (two - one) * share;
      return { x: mixed(ballPath[a]!, ballPath[a + 2]!), h: mixed(ballHeight[frame]!, ballHeight[frame + 1]!), y: mixed(ballPath[a + 1]!, ballPath[a + 3]!) };
    },
    pin(index, at, pose) {
      const track = pins[index];
      if (!track) return null;
      const { frame, share } = place(at), a = frame * SIZE, b = a + SIZE, mixed = (i: number) => track[a + i]! + (track[b + i]! - track[a + i]!) * share;
      pose.x = mixed(0); pose.h = mixed(1); pose.y = mixed(2);
      from.fromArray(track, a + 3); onward.fromArray(track, b + 3); pose.turn.slerpQuaternions(from, onward, share);
      return pose;
    },
  };
}
