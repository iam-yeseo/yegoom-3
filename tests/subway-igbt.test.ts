import { describe, expect, it } from 'vitest';
import { IgbtDrive } from '../src/subway/igbt';

describe('Line 1 Toshiba IGBT braking', () => {
  // Stereo reference samples from VVVF Sound Lab's original TrainDrive,
  // mode "igbt", power = −B/7, rail = 0, all other sliders at defaults.
  // Covers the 1/3/5/9-pulse and variable-carrier regions, then cutout.
  it.each([
    [78, 1, .001503237, .000169768],
    [55, 2, -.019232417, -.019140109],
    [43, 3, .001968571, .008626863],
    [34, 4, .015287437, .010090679],
    [27, 5, -.002029511, .007179987],
    [17, 6, .011281749, .020461289],
    [10, 7, -.023608062, -.020578118],
    [5, 7, .001847208, .002405955],
  ])('matches the Lab at %i km/h in B%i', (speed, notch, left, right) => {
    const drive = new IgbtDrive(48000);
    drive.target = { speed, notch };
    const l = new Float32Array(16384), r = new Float32Array(16384);
    drive.render(l, r);
    expect(l.at(-1)).toBeCloseTo(left, 6);
    expect(r.at(-1)).toBeCloseTo(right, 6);
  });

  it('increases effort through B1–7 at a fixed speed and caps EB at full electric braking', () => {
    const energy = Array.from({ length: 9 }, (_, notch) => {
      const drive = new IgbtDrive(44100);
      drive.target = { speed: 40, notch };
      const left = new Float32Array(12288);
      drive.render(left, new Float32Array(left.length));
      return left.reduce((sum, sample) => sum + sample * sample, 0);
    });
    expect(energy[0]).toBe(0);
    for (let n = 1; n <= 7; n++) expect(energy[n]).toBeGreaterThan(energy[n - 1]);
    expect(energy[8]).toBe(energy[7]);
  });

  it('retains phase through handle changes and fades to silence in neutral and at rest', () => {
    const drive = new IgbtDrive(48000);
    const l = new Float32Array(128), r = new Float32Array(128);
    let previous = 0, maxJump = 0, peak = 0;
    for (const notch of [7, 1, 4, 0, 3, 8, 0]) {
      drive.target = { speed: 45, notch };
      for (let i = 0; i < 60; i++) {
        drive.render(l, r);
        for (const sample of l) {
          maxJump = Math.max(maxJump, Math.abs(sample - previous));
          peak = Math.max(peak, Math.abs(sample));
          previous = sample;
        }
      }
      if (notch === 0) expect(l.every(x => x === 0) && r.every(x => x === 0)).toBe(true);
    }
    expect(peak).toBeGreaterThan(.05);
    expect(peak).toBeLessThan(.5);
    expect(maxJump).toBeLessThan(.025);
    drive.target = { speed: 0, notch: 7 };
    drive.render(l, r);
    expect(l.every(x => x === 0) && r.every(x => x === 0)).toBe(true);
  });
});
