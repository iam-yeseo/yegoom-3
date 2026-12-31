import { describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import { LANE, PIN_COUNT, rackOf, rollBall } from '../shared/olympics/bowling';
import { PIN_MIDDLE, floorAt, tumble, type PinPose } from '../src/olympics/play/bowling-tumble';

const pose = (): PinPose => ({ x: 0, h: 0, y: 0, turn: new Quaternion() });
/** 1 for a pin on its foot, 0 for one on its side. */
const upright = ({ turn }: PinPose) => Math.abs(new Vector3(0, 1, 0).applyQuaternion(turn).y);
const throws = Array.from({ length: 80 }, (_, i) => {
  const rack = rackOf(i, 0);
  return { rack, result: rollBall({ pos: (i * 37) % 60 - 30, aim: (i * 13) % 40 - 20, power: (i * 29) % 101 }, rack, rack.map(() => true)) };
}).filter(({ result }) => result.frames.length);

describe('bowling crash in the round', () => {
  it('lays down exactly the pins the judge counts', () => {
    expect(throws.some(({ result }) => result.fallen.length > 6)).toBe(true);
    for (const { rack, result } of throws) {
      const crash = tumble(result, rack);
      for (let pin = 0; pin < PIN_COUNT; pin++) {
        const end = crash.pin(pin, crash.seconds, pose())!;
        if (result.fallen.includes(pin)) expect(upright(end)).toBeLessThan(.5); else expect(upright(end)).toBeGreaterThan(.98);
      }
    }
  });
  it('starts from the standing rack and stays above the floor', () => {
    for (const { rack, result } of throws) {
      const crash = tumble(result, rack);
      rack.forEach((_, pin) => {
        const first = result.frames[0]!.pins[pin]!, start = crash.pin(pin, 0, pose())!;
        expect(start.x).toBeCloseTo(first.x, 4); expect(start.y).toBeCloseTo(first.y, 4);
        for (let at = 0; at <= crash.seconds; at += .05) {
          const now = crash.pin(pin, at, pose())!;
          expect(now.h).toBeGreaterThan(floorAt(now.x, now.y)); expect(now.h).toBeLessThan(1);
        }
      });
    }
  });
  it('shows the same throw the same way, and leaves out pins that were gone', () => {
    const rack = rackOf(3, 0), standing = rack.map((_, pin) => pin !== 0), result = rollBall({ pos: 0, aim: 0, power: 70 }, rack, standing);
    const one = tumble(result, rack), two = tumble(result, rack);
    expect(one.pin(0, .2, pose())).toBeNull();
    for (let pin = 1; pin < PIN_COUNT; pin++) expect(one.pin(pin, .4, pose())).toEqual(two.pin(pin, .4, pose()));
  });
  it('has a lane, two gutters and a pit for a floor', () => {
    expect(floorAt(0, 10)).toBe(0);
    expect(floorAt(LANE.half + .12, 10)).toBeLessThan(-.09);
    expect(floorAt(-LANE.half - .12, 10)).toBe(floorAt(LANE.half + .12, 10));
    expect(floorAt(0, LANE.pit + .2)).toBeLessThan(-PIN_MIDDLE / 2);
  });
});
