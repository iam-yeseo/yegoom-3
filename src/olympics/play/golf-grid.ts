import { BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh, ShaderMaterial, Vector2 } from "three";
import type { GolfHole } from "../../../shared/olympics/golf";
import { greenHeight, greenSlope } from "../../../shared/olympics/golf-slope";

const CELL = 2, HALF_WIDTH = .24;

/** Each strip follows a two-metre section of the green. The signed grade
 * along that axis drives the speed and direction of a bead on the strip. */
export function slopeGrid(hole: GolfHole) {
  const { green, cup } = hole;
  const positions: number[] = [], paths: number[] = [], indices: number[] = [];
  function segment(x: number, y: number, dx: number, dy: number) {
    const u = (x - green.x) / green.rx, v = (y - green.y) / green.ry;
    if (u * u + v * v > 1) return;
    const slope = greenSlope(hole, x, y);
    const grade = slope.x * dx + slope.y * dy;
    const start = positions.length / 3;
    for (let i = 0; i <= 4; i++) {
      const t = (i / 4 - .5) * CELL;
      for (const w of [-HALF_WIDTH, HALF_WIDTH]) {
        const a = x + dx * t - dy * w, b = y + dy * t + dx * w;
        positions.push(a, greenHeight(hole, a, b) + .012, b);
        paths.push(t, w, grade);
      }
      if (i) {
        const k = start + 2 * i;
        indices.push(k - 2, k - 1, k, k - 1, k + 1, k);
      }
    }
  }
  const extent = Math.ceil((Math.max(green.rx, green.ry) + Math.hypot(cup.x - green.x, cup.y - green.y)) / CELL);
  for (let i = -extent; i <= extent; i++) for (let j = -extent; j <= extent; j++) {
    const x = cup.x + i * CELL, y = cup.y + j * CELL;
    segment(x, y + CELL / 2, 1, 0);
    segment(x + CELL / 2, y, 0, 1);
  }

  const geometry = new BufferGeometry().setIndex(indices);
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("path", new Float32BufferAttribute(paths, 3));
  const material = new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide,
    uniforms: {
      seconds: { value: 0 }, halfCell: { value: CELL / 2 },
      centre: { value: new Vector2(green.x, green.y) }, radius: { value: new Vector2(green.rx, green.ry) },
    },
    vertexShader: `
      attribute vec3 path;
      uniform vec2 centre, radius;
      varying vec3 strip;
      varying vec2 edge;
      void main() {
        strip = path;
        edge = (position.xz - centre) / radius;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      varying vec3 strip;
      varying vec2 edge;
      uniform float seconds, halfCell;
      void main() {
        // Dark, fine lines let the white aiming dots remain distinct.
        float px = clamp(fwidth(strip.y), .014, .11);
        float line = 1. - smoothstep(.009, .009 + px, abs(strip.y));
        float grade = abs(strip.z);
        float phase = fract(.5 + seconds * grade * 31.);
        float delta = strip.x * sign(strip.z) - (phase * 2. - 1.) * halfCell;
        float fade = smoothstep(0., .12, min(phase, 1. - phase)) * smoothstep(.001, .005, grade);
        float d = length(vec2(delta, strip.y));
        float r = .065 + .036 * smoothstep(0., .03, grade);
        float bead = (1. - smoothstep(r - px * .35, r + px * .35, d)) * fade;
        float halo = (1. - smoothstep(r, r + px, d)) * fade;
        float tail = smoothstep(-.42, -.04, delta) * (1. - smoothstep(0., .04, delta))
                   * (1. - smoothstep(.02, .045 + px, abs(strip.y))) * fade;
        vec3 ink = vec3(.035, .32, .29);
        vec3 gold = mix(vec3(1., 1., .76), vec3(1., .80, .16), smoothstep(.004, .032, grade));
        float opacity = max(max(line * .48, halo * .84), max(bead, tail * .85));
        opacity *= 1. - smoothstep(.76, .995, length(edge));
        gl_FragColor = vec4(mix(ink, gold, max(bead, tail)), opacity);
      }`,
  });
  material.forceSinglePass = true;
  const grid = new Mesh(geometry, material);
  grid.visible = false;
  return grid;
}
