import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { FREETHROW_RULES } from '../shared/balance';
import { AIM_RATIO, COURT, clampShot, hoopMotion, replayShots, simulateShot, validShot, type ShotResult } from '../shared/freethrow-physics';
import { STAGE, project } from '../src/freethrow/render';

const fingerprint = (moving = false, ratio?: number) => {
  const hash = createHash('sha256');
  for (let power = 0; power <= 100; power += 3) for (let aim = -100; aim <= 100; aim += 9) {
    const t = moving ? (power * 1000 + (aim + 100) * 61) % 30_000 : 0;
    const shot = simulateShot({ power, aim }, t, power + aim + 100, ratio);
    hash.update(`${power},${aim}:${shot.kind}:${shot.rimHits}:${shot.boardHits}:${shot.frames.length}:${JSON.stringify(shot.frames[shot.frames.length - 1])};`);
  }
  return hash.digest('hex');
};

describe('free-throw physics', () => {
  it('gives the same shot for the same input', () => {
    for (const input of [{ power: 0, aim: 0 }, { power: 54, aim: 7 }, { power: 77, aim: -20 }, { power: 100, aim: 100 }]) {
      expect(JSON.stringify(simulateShot(input))).toBe(JSON.stringify(simulateShot({ ...input })));
    }
  });

  it('keeps every outcome stable (update this hash only when the court is retuned on purpose)', () => {
    // Step 2 re-simulates official shots on the server; a silent change here
    // would make the browser and the Worker disagree about recorded sets.
    expect(fingerprint()).toBe(FIXED_FINGERPRINT);
    expect(fingerprint(true)).toBe(MOVING_FINGERPRINT);
    // Engines 2 and 3 leaned less. Their sets are still replayed exactly.
    expect(fingerprint(false, .105)).toBe('52a5b593b09275213f04764e010ff7f4e13dc86c913ddf3c1e0b65a054a0f19e');
    expect(fingerprint(true, .105)).toBe('434bbde2875667c42aba9d24f81d06944ec17256bf63772472d64dea01d50fd2');
    const leaned = [{ power: 54, aim: 64, t: 15_000 }];
    expect(replayShots(leaned, 0, 3)[0]!.kind).toBe('swish');
    expect(replayShots(leaned, 0, FREETHROW_RULES.engine)[0]!.kind).toBe('right');
  });

  it('reads like a real free throw at aim 0: short, then a scoring band, then long', () => {
    const at = (power: number) => simulateShot({ power, aim: 0 });
    for (let power = 0; power <= 33; power++) expect(at(power).kind).toBe('short');
    for (let power = 52; power <= 60; power++) expect(at(power).made, `power ${power}`).toBe(true);
    expect(at(53).kind).toBe('swish');
    for (let power = 85; power <= 100; power++) expect(at(power).kind).toBe('board-out');
    // Below the band the ball meets the front of the rim; above it, the back or the glass.
    for (let power = 34; power <= 45; power++) expect(at(power).firstRim).toBe('front');
    for (let power = 61; power <= 70; power++) expect(at(power).made || at(power).firstRim === 'back' || at(power).firstContact === 'board').toBe(true);
  });

  it('misses to the side the swipe leaned', () => {
    for (const power of [45, 55, 65]) {
      const left = simulateShot({ power, aim: -100 }), right = simulateShot({ power, aim: 100 });
      expect(left.made).toBe(false); expect(right.made).toBe(false);
      expect(left.frames.at(-1)!.x).toBeLessThan(0); expect(right.frames.at(-1)!.x).toBeGreaterThan(0);
    }
    expect(simulateShot({ power: 55, aim: -100 }).kind).toBe('left');
    expect(simulateShot({ power: 55, aim: 100 }).kind).toBe('right');
  });

  it('visibly flies the way it was thrown, and a full lean stays in the picture', () => {
    const middle = STAGE.width / 2;
    for (const side of [-1, 1]) {
      const drawn = (aim: number) => {
        const { frames, miss } = simulateShot({ power: 55, aim: side * aim });
        const top = frames.reduce((best, frame) => frame.y > best.y ? frame : best);
        return { top: side * (project(top.x, top.y, top.z).x - middle), hoop: side * miss!.dx * project(0, COURT.rim.y, COURT.rim.z).scale };
      };
      // At the top of its flight the ball is already two ball widths to the side, and it passes the hoop at the edge.
      expect(drawn(100).top).toBeGreaterThan(90);
      expect(drawn(100).hoop).toBeGreaterThan(145);
      expect(drawn(100).hoop).toBeLessThan(middle);
      expect(drawn(50).hoop).toBeGreaterThan(70);
      expect(drawn(50).hoop).toBeLessThan(drawn(100).hoop);
    }
  });

  it('mirrors left and right exactly', () => {
    for (const [power, aim] of [[50, 12], [57, 30], [72, 8], [40, 60]] as const) {
      const a = simulateShot({ power, aim }), b = simulateShot({ power, aim: -aim });
      expect(a.made).toBe(b.made);
      expect(a.frames.length).toBe(b.frames.length);
      a.frames.forEach((frame, i) => { expect(frame.x).toBeCloseTo(-b.frames[i]!.x, 9); expect(frame.y).toBeCloseTo(b.frames[i]!.y, 9); });
    }
  });

  it('records the moment and order of contacts', () => {
    const made: ShotResult = simulateShot({ power: 57, aim: 0 });
    expect(made.madeAt).toBeGreaterThan(0.6);
    expect(made.events.map(event => event.type)).toContain('net');
    expect(made.events.every((event, i, all) => i === 0 || all[i - 1]!.t <= event.t)).toBe(true);
    const bank = simulateShot({ power: 75, aim: 0 });
    expect(bank.kind).toBe('bank');
    expect(bank.events[0]!.type).toBe('board');
  });

  it('accepts only whole numbers in range and clamps loose input', () => {
    expect(validShot({ power: 50, aim: -3 })).toBe(true);
    for (const bad of [null, {}, { power: 50.5, aim: 0 }, { power: 101, aim: 0 }, { power: 0, aim: -101 }, { power: '50', aim: 0 }]) expect(validShot(bad)).toBe(false);
    expect(clampShot({ power: 120.4, aim: -300 })).toEqual({ power: 100, aim: -100 });
    expect(clampShot({ power: Number.NaN, aim: 4.6 })).toEqual({ power: 0, aim: 5 });
  });

  it('stays cheap enough to re-run on the Worker', () => {
    let longest = 0;
    const started = performance.now();
    for (let i = 0; i < 1000; i++) {
      const before = performance.now();
      simulateShot({ power: (i * 37) % 101, aim: ((i * 53) % 201) - 100 }, (i * 250) % 30_000, i);
      longest = Math.max(longest, performance.now() - before);
    }
    expect((performance.now() - started) / 1000).toBeLessThan(1);
    expect(longest).toBeLessThan(20);
  });
});
const FIXED_FINGERPRINT = 'f98eb244e72376227978d63cf13120836ab8180db7866684c29d08b44d3d2c4e';
const MOVING_FINGERPRINT = '920e4dfeeb652a6d6f6a551ae9d6b3076a60a8d186acd43e72b78c39a95ebcd9';

describe('moving hoop', () => {
  it('starts still, then increases the range and speed without jumping at a turn or the next lap', () => {
    expect(hoopMotion(4_999)).toEqual({ stage: 0, x: 0, vx: 0 });
    for (const [stage, start] of [0, 5_000, 12_000, 20_000, 25_000].entries()) {
      expect(hoopMotion(start).stage).toBe(stage);
    }
    for (const slot of [0, 1, 2, 3]) {
      const ranges = [0, 0, 0, 0, 0], speeds = [...ranges];
      let previous = hoopMotion(0, slot), maxStep = 0, maxChange = 0;
      for (let t = 10; t <= 30_000; t += 10) {
        const next = hoopMotion(t, slot);
        ranges[next.stage] = Math.max(ranges[next.stage], Math.abs(next.x));
        speeds[next.stage] = Math.max(speeds[next.stage], Math.abs(next.vx));
        maxStep = Math.max(maxStep, Math.abs(next.x - previous.x));
        maxChange = Math.max(maxChange, Math.abs(next.vx - previous.vx));
        previous = next;
      }
      expect(maxStep).toBeLessThan(0.012);
      expect(maxChange).toBeLessThan(0.07);
      expect(ranges[4]).toBeLessThan(AIM_RATIO * COURT.rim.z);
      for (let i = 1; i <= 4; i++) {
        expect(ranges[i]).toBeGreaterThan(ranges[i - 1]);
        expect(speeds[i]).toBeGreaterThan(speeds[i - 1]);
      }
      expect(previous).toEqual(hoopMotion(0, slot));
    }
  });

  it('uses the hoop at contact, including direction, the final rhythm and a buzzer shot', () => {
    const straight = { power: 54, aim: 0 };
    expect(hoopMotion(15_000).x).toBe(0);
    expect(simulateShot(straight, 15_000).made).toBe(false);
    expect(simulateShot({ power: 54, aim: 27 }, 15_000).kind).toBe('swish');
    expect(simulateShot({ power: 54, aim: -27 }, 15_000, 1).kind).toBe('swish');
    expect(simulateShot(straight, 25_500, 0).made).toBe(true);
    expect(simulateShot(straight, 25_500, 2).made).toBe(false);
    const buzzer = simulateShot(straight, 29_600);
    expect(buzzer.kind).toBe('swish');
    expect(buzzer.madeAt).toBeGreaterThan(0.4);
  });

  it('keeps a clean shot within swipe range throughout each pattern', () => {
    const power = 54;
    const flightMs = simulateShot({ power, aim: 0 }).madeAt! * 1000;
    for (const slot of [0, 1, 2, 3]) for (let t = 0; t <= 30_000; t += 125) {
      const target = hoopMotion(t + flightMs, slot);
      const aim = Math.round(100 * target.x / (COURT.rim.z * AIM_RATIO));
      expect(simulateShot({ power, aim }, t, slot).kind, `slot ${slot} at ${t}ms`).toBe('swish');
    }
  });
});
