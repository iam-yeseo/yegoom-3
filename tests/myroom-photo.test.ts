import { describe, expect, it } from 'vitest';
import { enlarge, filled, LARGEST, lay, RATIO, slide, type Crop } from '../src/myroom/photo';

const wide = { width: 1600, height: 900 }, tall = { width: 900, height: 1600 }, paper = 1 / RATIO;
const covers = (photo: typeof wide, crop: Crop) => {
  const { x, y, width, height } = lay(photo, crop);
  return x <= 1e-9 && y <= 1e-9 && x + width >= 1 - 1e-9 && y + height >= paper - 1e-9;
};

describe('fitting a photo into the frame', () => {
  it('fills the paper with the middle of the photo and never squeezes it', () => {
    for (const photo of [wide, tall]) {
      const crop = filled(photo), at = lay(photo, crop);
      expect(covers(photo, crop)).toBe(true);
      expect(at.width / at.height).toBeCloseTo(photo.width / photo.height, 9);
      expect(at.x + at.width / 2).toBeCloseTo(.5, 9);
      expect(at.y + at.height / 2).toBeCloseTo(paper / 2, 9);
    }
  });
  it('shows all of it when the whole photo is wanted', () => {
    for (const photo of [wide, tall]) {
      const at = lay(photo, { ...filled(photo), fit: true });
      expect(at.x).toBeGreaterThanOrEqual(-1e-9);
      expect(at.y).toBeGreaterThanOrEqual(-1e-9);
      expect(Math.min(1 - at.width, paper - at.height)).toBeCloseTo(0, 9);
      expect(at.x + at.width / 2).toBeCloseTo(.5, 9);
    }
  });
  it('is never pulled away from the edge of the paper', () => {
    let crop = filled(wide);
    for (const by of [{ x: 9, y: 9 }, { x: -9, y: -9 }, { x: .01, y: 0 }]) {
      crop = slide(wide, crop, by);
      expect(covers(wide, crop)).toBe(true);
    }
    for (const to of [2, 40, .1]) {
      crop = enlarge(wide, crop, to);
      expect(covers(wide, crop)).toBe(true);
    }
    expect(crop.zoom).toBe(1);
    expect(enlarge(wide, crop, 40).zoom).toBe(LARGEST);
  });
  it('keeps what is under the fingers there while it grows', () => {
    const around = { x: .3, y: .4 }, before = filled(tall), after = enlarge(tall, before, 2.5, around);
    const share = (crop: Crop) => { const at = lay(tall, crop); return { x: (around.x - at.x) / at.width, y: (around.y - at.y) / at.height }; };
    expect(share(after).x).toBeCloseTo(share(before).x, 9);
    expect(share(after).y).toBeCloseTo(share(before).y, 9);
  });
});
