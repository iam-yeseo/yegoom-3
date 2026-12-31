import {
  BufferGeometry, CanvasTexture, CircleGeometry, Color, DoubleSide, Float32BufferAttribute, Group, LatheGeometry,
  Mesh, MeshBasicMaterial, Path, SRGBColorSpace, Vector2,
} from "three";
import { GREENWAY, type GolfHole } from "../../../shared/olympics/golf";
import { greenHeight } from "../../../shared/olympics/golf-slope";
import { randomOf } from "../../../shared/olympics/math";

const TURN = Math.PI * 2;
export const GREEN_SEGMENTS = 48;
// Path.getPoints doubles the requested divisions for ellipses.
const SPOKES = GREEN_SEGMENTS * 2, BANDS = 40;
export function greenBoundary(hole: GolfHole) {
  const { x, y, rx, ry } = hole.green;
  return new Path().absellipse(x, y, rx, ry, 0, TURN, false, 0);
}

/** The putting surface gets its own texel density. This keeps the short
 * blades, mower passes and darker fringe legible at the closest zoom. */
function puttingSurface(hole: GolfHole) {
  const { x, y, rx, ry } = hole.green;
  const surface = document.createElement("canvas"), n = 1024;
  surface.width = surface.height = n;
  const pen = surface.getContext("2d")!, random = randomOf(hole.id);
  pen.setTransform(n / (2 * rx), 0, 0, n / (2 * ry), n / 2, n / 2);
  pen.fillStyle = "#345a28"; pen.fillRect(-rx, -ry, 2 * rx, 2 * ry);
  function cut(inset: number, shade: string, shift: number) {
    pen.beginPath(); pen.ellipse(0, shift, rx - inset, ry - inset, 0, 0, TURN);
    pen.fillStyle = shade; pen.fill();
  }
  cut(1.9, "#538d37", 1.6);
  cut(2.9, "#78bf49", 2.3);
  cut(5.9, "#91d65c", 1.4);
  pen.save();
  pen.rotate(.36 + hole.id * .87);
  for (let i = -40; i <= 40; i += 3.6) {
    pen.fillStyle = "#f1ffbb18"; pen.fillRect(i, -40, 1.8, 80);
    pen.fillStyle = "#4987370e"; pen.fillRect(-40, i, 80, 1.8);
  }
  pen.restore();
  for (let i = 0; i < 46000; i++) {
    pen.fillStyle = i % 2 ? "#2d652522" : "#efffa83d";
    pen.fillRect((random() * 2 - 1) * rx, (random() * 2 - 1) * ry, .045 + random() * .088, .05);
  }
  // Worn grass along the cut, with an inner edge flush with the cup.
  const cx = hole.cup.x - x, cy = hole.cup.y - y;
  const wear = pen.createRadialGradient(cx, cy, GREENWAY.cup, cx, cy, GREENWAY.cup * 1.6);
  wear.addColorStop(0, "#47792ac9"); wear.addColorStop(.32, "#69993977"); wear.addColorStop(1, "#84bc4d00");
  pen.fillStyle = wear; pen.fillRect(cx - 1, cy - 1, 2, 2);
  const map = new CanvasTexture(surface);
  map.colorSpace = SRGBColorSpace; map.anisotropy = 4;
  return map;
}

/** A section through the cut grass, soil, rolled edge of the liner and
 * recessed cup. Depth shading is baked into the rings for a single draw. */
export function makeCup(hole?: GolfHole) {
  const r = GREENWAY.cup;
  const base = hole ? greenHeight(hole, hole.cup.x, hole.cup.y) : 0;
  const profile: [number, number, string][] = [
    [r + .045, .003, "#678836"], [r, 0, "#3a5c28"],
    [r, -.035, "#64442c"], [r, -.083, "#392b22"],
    [r, -.086, "#d8d9cb"], [r - .022, -.086, "#fffef0"],
    [r - .035, -.102, "#e1e3d9"], [r - .035, -.147, "#a7b4b6"],
    [r - .032, -.155, "#88999f"], [r - .035, -.165, "#d2d9d9"],
    [r - .035, -.19, "#a7b4b6"],
    [r - .035, -.33, "#586571"], [r - .035, -.62, "#1f2b35"],
    [r - .045, -.94, "#0f1d28"], [0, -.94, "#19222b"],
  ];
  const geometry = new LatheGeometry(profile.map(([radius, height]) => new Vector2(radius, height)), SPOKES);
  const position = geometry.getAttribute("position");
  const colors: number[] = [];
  for (let i = 0; i <= SPOKES; i++) {
    const light = .82 + .18 * Math.cos(i * TURN / SPOKES - .85);
    for (let j = 0; j < profile.length; j++) {
      const [, height, tint] = profile[j];
      // Follow the cut turf around the opening, then level out the soil
      // before the first metal ring. The liner and floor stay horizontal.
      if (hole && height > -.083) {
        const k = i * profile.length + j;
        const y = greenHeight(hole, hole.cup.x + position.getX(k), hole.cup.y + position.getZ(k));
        position.setY(k, height + (y - base) * (1 + Math.min(0, height) / .083));
      }
      const color = new Color(tint).multiplyScalar(light);
      colors.push(color.r, color.g, color.b);
    }
  }
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  const wall = new Mesh(geometry, new MeshBasicMaterial({ vertexColors: true, side: DoubleSide }));
  if (hole) wall.position.set(hole.cup.x, base, hole.cup.y);
  return wall;
}

export function greenGeometry(hole: GolfHole) {
  const { green, cup } = hole;
  const edge = greenBoundary(hole).getPoints(GREEN_SEGMENTS);
  const positions: number[] = [], uv: number[] = [], indices: number[] = [];
  // Join the off-centre scoring circle to the exact contour cut out of
  // the island. The final point of the closed ellipse repeats the first.
  for (let i = 0; i < SPOKES; i++) {
    const angle = i * TURN / SPOKES;
    const startX = cup.x + GREENWAY.cup * Math.cos(angle), startZ = cup.y + GREENWAY.cup * Math.sin(angle);
    for (let j = 0; j <= BANDS; j++) {
      const t = j / BANDS;
      const x = startX + (edge[i].x - startX) * t, z = startZ + (edge[i].y - startZ) * t;
      positions.push(x, j === BANDS ? 0 : greenHeight(hole, x, z), z);
      uv.push(.5 + (x - green.x) / (2 * green.rx), .5 - (z - green.y) / (2 * green.ry));
      if (j === BANDS) continue;
      const a = i * (BANDS + 1) + j, b = ((i + 1) % SPOKES) * (BANDS + 1) + j;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geometry = new BufferGeometry().setIndex(indices);
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  geometry.computeVertexNormals();
  return geometry;
}

export function makeGreen(hole: GolfHole) {
  const group = new Group();
  group.add(new Mesh(greenGeometry(hole), new MeshBasicMaterial({ map: puttingSurface(hole), side: DoubleSide })));
  group.add(makeCup(hole));
  return group;
}

/** A soft contact patch that fades away as the airborne ball rises. */
export function ballShadow() {
  const geometry = new CircleGeometry(1, 40);
  const rgba = new Float32Array(geometry.attributes.position.count * 4).fill(1);
  for (let i = 7; i < rgba.length; i += 4) rgba[i] = 0;
  geometry.setAttribute("color", new Float32BufferAttribute(rgba, 4));
  const mesh = new Mesh(geometry, new MeshBasicMaterial({ color: "#234429", vertexColors: true, transparent: true, depthWrite: false }));
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}
