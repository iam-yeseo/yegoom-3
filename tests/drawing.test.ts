import { describe, expect, it } from "vitest";
import { floodFill, type PixelImage, type Rgba } from "../src/drawing";

function pixels(rows: number[][]): PixelImage {
  return { width: rows[0].length, height: rows.length, data: new Uint8ClampedArray(rows.flatMap(row => row.flatMap(value => [value, value, value, 255]))) };
}
const pixel = (image: PixelImage, x: number, y: number) => Array.from(image.data.slice((y * image.width + x) * 4, (y * image.width + x) * 4 + 4));
const coral: Rgba = [255, 142, 122, 255];

// Independent four-neighbor search for comparison with both fill paths.
function referenceFill(image: PixelImage, seed: number, color: Rgba, tolerance: number) {
  const { width, height, data } = image;
  const source = data.slice(seed * 4, seed * 4 + 4);
  if (source.every((channel, i) => channel === color[i])) return 0;
  const region = new Set([seed]);
  let changed = 0;
  for (const index of region) {
    const offset = index * 4;
    if (source.some((channel, i) => Math.abs(data[offset + i] - channel) > tolerance)) continue;
    if (color.some((channel, i) => channel !== data[offset + i])) changed++;
    data.set(color, offset);
    if (index % width > 0) region.add(index - 1);
    if (index % width < width - 1) region.add(index + 1);
    if (index >= width) region.add(index - width);
    if (index + width < width * height) region.add(index + width);
  }
  return changed;
}

describe("connected scanline fill", () => {
  it("fills only the tapped region, preserving the outline and disconnected equal colors", () => {
    const image = pixels([
      [255, 0, 0, 0, 0, 0, 255],
      [255, 0, 255, 255, 255, 0, 255],
      [255, 0, 255, 255, 255, 0, 255],
      [255, 0, 0, 0, 0, 0, 255],
    ]);
    expect(floodFill(image, 3, 2, coral)).toBe(6);
    expect(pixel(image, 2, 1)).toEqual(coral);
    expect(pixel(image, 4, 2)).toEqual(coral);
    expect(pixel(image, 0, 2)).toEqual([255, 255, 255, 255]);
    expect(pixel(image, 1, 2)).toEqual([0, 0, 0, 255]);
  });

  it("includes antialiased near-color edges within tolerance without crossing dark boundaries", () => {
    const image = pixels([[0, 230, 255, 224, 200, 0, 255]]);
    expect(floodFill(image, 2, 0, coral)).toBe(3);
    expect(pixel(image, 1, 0)).toEqual(coral);
    expect(pixel(image, 3, 0)).toEqual(coral);
    expect(pixel(image, 4, 0)).toEqual([200, 200, 200, 255]);
    expect(pixel(image, 6, 0)).toEqual([255, 255, 255, 255]);
  });

  it("follows a connected region around obstacles and branches on adjacent scanlines", () => {
    const image = pixels([[255, 255, 255, 255, 255], [255, 0, 255, 0, 255], [255, 255, 255, 255, 255]]);
    expect(floodFill(image, 0, 0, coral)).toBe(13);
    expect(pixel(image, 1, 1)).toEqual([0, 0, 0, 255]);
    expect(pixel(image, 4, 2)).toEqual(coral);
  });

  it("terminates when the replacement remains inside the source tolerance", () => {
    const image = pixels(Array.from({ length: 128 }, () => Array(128).fill(255)));
    expect(floodFill(image, 64, 64, [250, 250, 250, 255])).toBe(128 * 128);
    expect(floodFill(image, 64, 64, [250, 250, 250, 255])).toBe(0);
  });

  it("checks alpha, writes the requested opaque color, and ignores out-of-bounds taps", () => {
    const image = pixels([[255, 255]]);
    image.data[7] = 0;
    expect(floodFill(image, -1, 0, coral)).toBe(0);
    expect(floodFill(image, 2, 0, coral)).toBe(0);
    expect(floodFill(image, 0, 0, coral)).toBe(1);
    expect(pixel(image, 0, 0)).toEqual(coral);
    expect(pixel(image, 1, 0)).toEqual([255, 255, 255, 0]);
  });

  it("compares all color channels and includes the exact tolerance boundary", () => {
    const data = new Uint8ClampedArray([
      10, 80, 160, 255, 42, 48, 192, 255, 43, 80, 160, 255,
      10, 80, 160, 255, 10, 80, 160, 222, 10, 80, 160, 255,
    ]);
    const image = { width: 3, height: 2, data };
    expect(floodFill(image, .5, .5, coral)).toBe(3);
    expect(pixel(image, 1, 0)).toEqual(coral);
    expect(pixel(image, 2, 0)).toEqual([43, 80, 160, 255]);
    expect(pixel(image, 1, 1)).toEqual([10, 80, 160, 222]);
    expect(pixel(image, 2, 1)).toEqual([10, 80, 160, 255]);
  });

  it("fills the complete 640px drawing surface without recursion or unvisited gaps", () => {
    const image = { width: 640, height: 640, data: new Uint8ClampedArray(640 * 640 * 4).fill(255) };
    expect(floodFill(image, 639, 639, coral)).toBe(640 * 640);
    expect(pixel(image, 0, 0)).toEqual(coral);
    expect(pixel(image, 639, 639)).toEqual(coral);
    expect(floodFill(image, 0, 0, coral)).toBe(0);
  });

  it.each([4, 5])("fills a solid RGBA subview at byte offset %i without touching adjacent bytes", offset => {
    const storage = new Uint8ClampedArray(offset + 24 + 4).fill(99);
    const data = storage.subarray(offset, offset + 24);
    for (let i = 0; i < data.length; i += 4) data.set([13, 57, 99, 0], i);
    const color: Rgba = [42, 108, 203, 77];
    expect(floodFill({ width: 3, height: 2, data }, 2, 1, color, 0)).toBe(6);
    expect([...storage]).toEqual([...Array(offset).fill(99), ...Array(6).fill(color).flat(), 99, 99, 99, 99]);
  });

  it("matches a four-neighbor fill on seeded random flat, mixed and antialiased regions", () => {
    let state = 42;
    const random = (limit: number) => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return Math.floor(state / 2 ** 32 * limit);
    };
    for (let trial = 0; trial < 100; trial++) {
      const width = 1 + random(12), height = 1 + random(12), seed = random(width * height);
      const data = new Uint8ClampedArray(width * height * 4);
      const base: Rgba = [random(256), random(256), random(256), random(256)];
      const tolerance = [0, 16, 32, 255][random(4)];
      for (let i = 0; i < data.length; i += 4) {
        data.set(base, i);
        if (trial % 4 && random(2)) data[i + random(4)] = random(256);
      }
      const color = random(2) ? base : coral;
      const expected = { width, height, data: data.slice() };
      const count = referenceFill(expected, seed, color, tolerance);
      expect(floodFill({ width, height, data }, seed % width, Math.floor(seed / width), color, tolerance)).toBe(count);
      expect(data).toEqual(expected.data);
    }
  });
});
