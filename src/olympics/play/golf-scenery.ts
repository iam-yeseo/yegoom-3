import {
  BufferGeometry, CircleGeometry, Color, CylinderGeometry, DodecahedronGeometry, Float32BufferAttribute, Group, InstancedMesh,
  LatheGeometry, Matrix4, MeshBasicMaterial, MeshStandardMaterial, SphereGeometry, Vector2, Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { GolfHole } from "../../../shared/olympics/golf-course";
import { randomOf } from "../../../shared/olympics/math";

// The three crown colours run from the shaded skirt to the sunlit tips.
const PALETTES = {
  meadow:  { leaf: [0x48965e, 0x7dc553, 0xc6df5e], fir: [0x2b8064, 0x45ab71, 0x85d56a], hills: [0x84cf9e, 0x6cbc98, 0x97d5c0], bloom: 0xff957e },
  coast:   { leaf: [0x248574, 0x49b987, 0x98d967], fir: [0x286f6d, 0x379889, 0x6bc6a1], hills: [0x80c7be, 0x77b2bd, 0x9ad6d8], bloom: 0xffdb59 },
  blossom: { leaf: [0xe586a2, 0xffabcd, 0xffdcd6], fir: [0x567c65, 0x84bd75, 0xb8d779], hills: [0xb1d3af, 0x9ec5b4, 0xc4c7e0], bloom: 0xff96bc },
  autumn:  { leaf: [0xbc5543, 0xf28338, 0xffbd57], fir: [0xb77632, 0xe8a436, 0xffde69], hills: [0xc2c37e, 0xa2b376, 0xd8ce98], bloom: 0xffae39 },
} as const;

const cream = 0xfff2ce, coral = 0xe35243, wood = 0x935137, slate = 0x34526a, gold = 0xffc343;
const pi = Math.PI;
const profile = (points: number[][], sides = 10) => new LatheGeometry(points.map(([r, y]) => new Vector2(r, y)), sides);

/** Soft silhouette, from the foot of the trunk to the tip of the crown. */
function treeShadow() {
  const positions: number[] = [], rgba: number[] = [], indices: number[] = [];
  for (const [x, width] of [[0, .13], [.42, .18], [.66, .7], [1, .97], [1.34, .8], [1.7, .84], [2, .55], [2.32, .06]]) {
    for (const f of [-1, -.54, .54, 1]) {
      const i = positions.length / 3;
      positions.push(x, 0, width * f);
      rgba.push(1, 1, 1, Math.abs(f) === 1 || x > 2 ? 0 : .84);
      if (i >= 4 && i % 4) indices.push(i - 5, i - 4, i, i - 5, i, i - 1);
    }
  }
  const geometry = new BufferGeometry().setIndex(indices);
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(rgba, 4));
  return geometry;
}

function shapes() {
  const shade = new CircleGeometry(1, 16).rotateX(-pi / 2);
  // Fade from the centre of the fan to a fully transparent rim.
  const rgba = new Float32Array(shade.attributes.position.count * 4).fill(1);
  for (let i = 7; i < rgba.length; i += 4) rgba[i] = 0;
  shade.setAttribute("color", new Float32BufferAttribute(rgba, 4));
  return {
    shade,
    cast: treeShadow(),
    puff: new SphereGeometry(1, 12, 8),
    bud: new SphereGeometry(1, 7, 5),
    pebble: new DodecahedronGeometry(1),
    pine: profile([[0, -.5], [.68, -.48], [.97, -.36], [1, -.2], [.75, .08], [.66, .34], [.5, .45], [0, .5]]),
    fir: profile([[0, -.5], [.8, -.48], [1, -.4], [.96, -.26], [.24, .38], [.13, .47], [0, .5]]),
    envelope: profile([[0, -13], [3.7, -13], [4.2, -11], [7.8, -6], [9.3, -3], [10, 0], [9.7, 2.5],
      [8.6, 5.6], [6.4, 8.2], [3.3, 9.6], [0, 10]], 20),
    stripe: profile([[9.67, -2], [10.14, 0], [9.91, 2]], 20),
    trunk: new CylinderGeometry(.68, 1, 1, 8),
    disc: new CylinderGeometry(1, 1, 1, 18),
    block: new RoundedBoxGeometry(1, 1, 1, 1, .13),
  };
}
type Shape = keyof ReturnType<typeof shapes>;
type Stamp = (shape: Shape, color: number, x: number, y: number, z: number, sx: number, sy?: number, sz?: number, roll?: number) => void;
interface Part { transform: Matrix4; color: number; mesh?: InstancedMesh; slot: number }
interface Prop { x: number; z: number; radius: number; height: number; size: number; parts: Part[] }
const props = new WeakMap<Group, Prop[]>();
const shrink = new Matrix4(), scaled = new Matrix4();

/** A ball beside a trunk must stay visible as the camera turns. Lower only the
 * foreground props crossing that sightline, restoring their exact poses as it clears. */
export function clearSightline(scenery: Group, eye: Vector3, ball: Vector3) {
  const dx = eye.x - ball.x, dz = eye.z - ball.z, distance = Math.hypot(dx, dz) || .001;
  for (const prop of props.get(scenery) ?? []) {
    const x = prop.x - ball.x, z = prop.z - ball.z;
    const along = (x * dx + z * dz) / distance, across = Math.abs(x * dz - z * dx) / distance;
    let size = 1;
    if (along > 0 && along < distance + prop.radius && across < prop.radius + 4) {
      const near = Math.max(0, along - prop.radius);
      const y = ball.y + (eye.y - ball.y) * near / distance;
      const fit = Math.max(.04, (y - 1) / prop.height);
      size = Math.min(1, Math.max(fit, (across - prop.radius - 1) / 3));
    }
    if (size === prop.size) continue;
    prop.size = size;
    shrink.makeScale(size, size, size).setPosition(prop.x * (1 - size), 0, prop.z * (1 - size));
    for (const part of prop.parts) {
      const mesh = part.mesh!;
      mesh.setMatrixAt(part.slot, scaled.multiplyMatrices(shrink, part.transform));
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
}

/** Assemble in local coordinates, then instance by shape across the entire hole. */
function workshop() {
  const pieces = shapes(), scale = new Vector3();
  const batches = new Map<BufferGeometry, Part[]>(), obstacles: Prop[] = [];
  let current: Prop | undefined;
  function prop(x: number, z: number, radius: number, height: number, draw: () => void) {
    current = { x, z, radius, height, size: 1, parts: [] };
    obstacles.push(current);
    draw();
    current = undefined;
  }
  const frame = (cx = 0, cz = 0, turn = 0, unit = 1): Stamp => {
    const basis = new Matrix4().makeRotationY(turn).scale(scale.setScalar(unit)).setPosition(cx, 0, cz);
    return (shape, color, x, y, z, sx, sy = sx, sz = sx, roll = 0) => {
      const part = pieces[shape];
      let batch = batches.get(part);
      if (!batch) batches.set(part, batch = []);
      const transform = new Matrix4().makeRotationZ(roll);
      transform.scale(scale.set(sx, sy, sz)).setPosition(x, y, z).premultiply(basis);
      const partData = { transform, color, slot: batch.length };
      batch.push(partData);
      if (shape !== "shade") current?.parts.push(partData);
    };
  };
  function finish() {
    const group = new Group();
    const clay = new MeshStandardMaterial({ roughness: .87 });
    const shadow = new MeshBasicMaterial({ transparent: true, vertexColors: true, depthWrite: false, opacity: .38 });
    const tint = new Color();
    for (const [geometry, batch] of batches) {
      const mesh = new InstancedMesh(geometry, geometry === pieces.shade || geometry === pieces.cast ? shadow : clay, batch.length);
      batch.forEach(part => {
        part.mesh = mesh;
        mesh.setMatrixAt(part.slot, part.transform);
        mesh.setColorAt(part.slot, tint.setHex(part.color));
      });
      group.add(mesh);
    }
    props.set(group, obstacles);
    return group;
  }
  return { frame, prop, finish };
}

function landmark(put: Stamp, theme: GolfHole["theme"]) {
  const barn = theme === "autumn", cottage = theme === "blossom";
  put("shade", 0x23432d, 3, .06, 1, 23, 1, 15);
  put("puff", barn ? 0xc1b350 : 0x99c85f, 0, -1, 0, 21, 4, 14);
  if (barn || cottage) {
    const roof = barn ? slate : 0xcf524a, walls = barn ? 0xd34b3d : 0xffdc9e;
    put("block", walls, 0, 9, 0, 24, 14, 15);
    for (const s of [-1, 1]) {
      put("block", roof, s * 6.7, 18, 0, 18, 2.4, 19, -s * .58);
      put("block", cream, s * 8, 9, 7.6, 4.6, 4.8, .6);
      put("block", slate, s * 8, 9, 8, 3.6, 3.8, .4);
      put("block", cream, s * 8, 9, 8.3, .44, 3.9, .4);
    }
    put("block", walls, 0, 14, 0, 11, 11, 14.9, pi / 4);
    put("block", cream, 0, 7, 7.8, 9, 10, .7);
    put("block", barn ? 0x973632 : 0x43948d, 0, 6.5, 8.1, 7.5, 9, .6);
    put("puff", cream, 0, 16, 7.8, 2.5, 2.5, .5);
    put("puff", slate, 0, 16, 8.2, 1.7, 1.7, .4);
    if (barn) {
      for (const s of [-1, 1]) put("block", cream, 0, 7, 8.6, .75, 10, .4, s * .73);
      put("disc", 0xffdfa9, 14, 12, -5, 5, 24, 5);
      for (const y of [19, 23]) put("disc", wood, 14, y, -5, 5.2, .9, 5.2);
      put("puff", coral, 14, 24, -5, 5.4, 5.5, 5.4);
    } else {
      put("block", wood, -8, 20, -1, 3.8, 10, 4);
      put("block", coral, -8, 25, -1, 5, 2, 5);
      for (let i = 0; i < 3; i++) put("puff", 0xfff7eb, -8 + i * 1.7, 28 + 3.4 * i, -1, 1.5 + .45 * i);
      put("block", roof, 0, 12.7, 9.4, 11, 1.6, 5);
      for (const s of [-1, 1]) put("block", cream, s * 4.5, 7.2, 11, .7, 10.8, .7);
    }
  } else if (theme === "coast") {
    for (let i = 0; i < 5; i++) put("disc", i % 2 ? coral : cream, 0, 5 + i * 6, 0, 8 - i * .7, 6, 8 - i * .7);
    put("disc", slate, 0, 32, 0, 7.5, 1.8, 7.5);
    put("disc", 0xffda6b, 0, 36, 0, 4.7, 7, 4.7);
    for (let i = 0; i < 6; i++) put("disc", slate, 4.75 * Math.cos(i * pi / 3), 36, 4.75 * Math.sin(i * pi / 3), .45, 7, .45);
    put("puff", coral, 0, 39.5, 0, 6.4, 4.6, 6.4);
    put("puff", slate, 0, 44.4, 0, .95, 1.6, .95);
    put("block", slate, 0, 6, 7.8, 4, 7, 1);
    for (let i = 0; i < 3; i++) put("puff", slate, 0, 17 + i * 6, 6.75 - i * .7, 1.2, 1.6, .6);
  } else {
    put("trunk", cream, 0, 14, 0, 10, 24, 10);
    put("disc", wood, 0, 25, 0, 8, 2, 8);
    put("puff", coral, 0, 26, 0, 8.3, 7, 8.3);
    put("block", wood, 0, 6, 9.6, 4.5, 7, 1.4);
    for (let i = 0; i < 4; i++) {
      const a = .56 + i * pi / 2, x = -Math.sin(a), y = Math.cos(a);
      put("block", wood, 9 * x, 23 + 9 * y, 10, 1.2, 18, 1.2, a);
      put("block", 0xffedaf, 12 * x - y * 1.7, 23 + 12 * y + x * 1.7, 10, 3.2, 11.7, 1, a);
    }
    put("puff", coral, 0, 23, 10.7, 2.7);
    put("puff", gold, 0, 23, 12.6, 1.4);
  }
}

/** A padded strip along each dogleg, plus the green, bunkers, ponds and treetops. */
function openGround(hole: GolfHole, avoidTrees = true) {
  const obstacles = [hole.green, ...hole.water, ...hole.sand];
  return (x: number, z: number, pad: number) => {
    if (obstacles.some(o => Math.hypot((x - o.x) / (o.rx + pad), (z - o.y) / (o.ry + pad)) < 1)) return false;
    if (avoidTrees && hole.trees.some(t => Math.hypot(x - t.x, z - t.y) < t.r + pad)) return false;
    for (let i = 1; i < hole.path.length; i++) {
      const a = hole.path[i - 1], b = hole.path[i], dx = b.x - a.x, dz = b.y - a.y;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.y) * dz) / (dx * dx + dz * dz || 1)));
      if (Math.hypot(x - a.x - dx * t, z - a.y - dz * t) < hole.width / 2 + pad) return false;
    }
    return true;
  };
}

export function makeScenery(hole: GolfHole): Group {
  const { frame, prop, finish } = workshop(), put = frame();
  const palette = PALETTES[hole.theme], clear = openGround(hole);
  let seed = 47 + hole.id * 37;
  const random = () => (seed = seed * 16_807 % 2_147_483_647) / 2_147_483_647;
  const { tee, cup } = hole, length = Math.hypot(cup.x - tee.x, cup.y - tee.y);
  const dx = (cup.x - tee.x) / length, dz = (cup.y - tee.y) / length;
  const along = (d: number, side: number) => ({ x: tee.x + dx * d - dz * side, z: tee.y + dz * d + dx * side });
  const face = Math.atan2(-dx, -dz);

  // Place the landmark on the far bank for short holes or beside a bend for long ones.
  const bank = hole.id % 2 ? 1 : -1;
  function site() {
    for (let d = hole.par === 3 ? length + 58 : 186; d <= 378; d += 8) {
      for (const offset of [.19, .208, .225, .17]) for (const sign of [bank, -bank]) {
        const side = sign * (d + 54) * offset, p = along(d, side);
        if (clear(p.x, p.z, 18)) return { ...p, side };
      }
    }
    return { ...along(length + 76, 56 * bank), side: 56 * bank };
  }
  const hero = site();
  prop(hero.x, hero.z, 21, 46, () => landmark(frame(hero.x, hero.z, face - .31 * Math.sign(hero.side)), hole.theme));

  function tree(x: number, z: number, r: number, pine: boolean) {
    prop(x, z, r * 1.1, r * 3.6, () => drawTree(x, z, r, pine));
  }
  function drawTree(x: number, z: number, r: number, pine: boolean) {
    const h = r * (.98 + random() * .46), turn = random() * 2 * pi;
    const [dark, mid, light] = pine ? palette.fir : palette.leaf;
    put("shade", 0x18402d, x + .35 * r, .065, z + .13 * r, 1.72 * r, 1, 1.3 * r);
    put("shade", 0x3d332a, x, .07, z, .55 * r, 1, .46 * r);
    put("trunk", wood, x, .55 * h, z, .19 * r, 1.16 * h);
    if (pine) {
      for (let i = 0; i < 3; i++) {
        const w = r * (1 - .164 * i);
        put("fir", [dark, mid, light][i], x, h + r * (.15 + i * .6), z, w, 1.56 * r, w);
      }
    } else {
      put("puff", mid, x, h + .67 * r, z, .8 * r, .94 * r, .82 * r);
      for (let i = 0; i < 3; i++) {
        const a = turn + i * 2 * pi / 3, cx = x + .51 * r * Math.cos(a), cz = z + .51 * r * Math.sin(a);
        put("puff", i ? mid : dark, cx, h + .16 * r, cz, .54 * r, (.55 + random() * .21) * r, .54 * r);
        put("bud", light, cx, h + 1.14 * r, cz, .25 * r, .22 * r, .25 * r);
      }
    }
  }
  for (const t of hole.trees) tree(t.x, t.y, t.r, random() < (hole.theme === "coast" ? .64 : .27));

  // Small stands beyond the green and at the outer edges, away from playable lines.
  for (const side of [-1, 1]) {
    for (const d of [length + 58, length * .64, length * .3]) {
      const offset = side * (d > length ? 35 : 102 + random() * 33);
      for (let i = 0; i < 4; i++) {
        const { x, z } = along(d + random() * 15, offset + side * (i - 1) * 8);
        if (x < 8 || x > 352 || z < 8) continue;
        if (clear(x, z, 29) && Math.hypot(hero.x - x, hero.z - z) > 24) tree(x, z, 3.5 + random() * 2.8, i % 3 !== 1);
      }
    }
  }

  function patch(x: number, z: number, size: number) {
    put("shade", 0x415728, x, .05, z, size * 2.5, 1, size);
    put("bud", 0x67a144, x, .25 * size, z, 1.5 * size, .58 * size, .72 * size);
    for (let i = -1; i <= 1; i++) {
      const r = size * (.26 + random() * .18);
      put("bud", i ? palette.bloom : cream, x + i * size * .81, size * (i ? .69 : .93), z + .18 * size, r, .8 * r, r);
    }
    if (random() < .45) put("bud", 0xb4ae9b, x + size * 1.57, size * .22, z, .8 * size, .63 * size, .69 * size);
  }
  for (const sign of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const { x, z } = along(i * 1.6 - 5, (14.8 + random() * 2.5) * sign);
      patch(x, z, .52 + random() * .45);
    }
    for (let i = 0; i < 24; i++) {
      const { x, z } = along(random() * length, sign * (.5 * hole.width + random() * 36));
      if (clear(x, z, 3) && Math.hypot(hero.x - x, hero.z - z) > 23) patch(x, z, 1 + random() * 1.12);
    }
  }

  // Low, overlapping hills all around the course, including the reverse view.
  for (let i = 0; i < 24; i++) {
    const a = i * pi / 12, p = along(length * .5 + (length * .5 + 244) * Math.cos(a), 335 * Math.sin(a));
    put("puff", palette.hills[i % 3], p.x, -12, p.z, 60 + random() * 42, 31 + 34 * random(), 65 + random() * 26);
  }
  for (let i = -3; i <= 3; i++) {
    const { x, z } = along(315 + random() * 73, i * 120 - Math.sign(hero.side) * 14), h = 53 + random() * 12;
    put("puff", 0xfffcf5, x, h, z, 24, 5.2, 8);
    put("puff", 0xfffcf5, x - 4, h + 4, z, 10, 9, 9);
    put("puff", 0xfffcf5, x + 8, h + 1.8, z, 8, 7, 8);
  }
  const balloon = along(216, -Math.sign(hero.side) * 45);
  const air = frame(balloon.x, balloon.z, face);
  const silk = hole.theme === "autumn" ? 0x3cbcc4 : coral;
  air("envelope", silk, 0, 45, 0, 1);
  air("stripe", cream, 0, 45, 0, 1);
  for (const s of [-1, 1]) air("disc", wood, s * 1.9, 30, 0, .24, 4, .24, -.21 * s);
  air("block", gold, 0, 27, 0, 4.8, 3.8, 4.8);
  return finish();
}

const EVERGREENS = [
  [0x1d5540, 0x317746, 0x5fa853],
  [0x13473a, 0x267456, 0x54af73],
  [0x154843, 0x237362, 0x5bb894],
  [0x385d2e, 0x63903b, 0xa2bd4b],
] as const;

/** The island view uses large, readable crowns on the same collision centres.
 * Coordinates within a tree are in crown radii, with the fork facing the camera. */
function miniatureTree(put: Stamp, kind: number, colors: readonly number[]) {
  const [dark, green, tip] = colors, bark = 0x733929;
  put("trunk", bark, 0, .72, 0, .146, 1.53);
  if (kind === 0) {
    // Three flared skirts, the lower one extending beyond the one above.
    put("fir", dark, 0, 1.79, 0, 1, 1.35);
    put("fir", green, .04, 2.39, 0, .85, 1.28);
    put("fir", tip, -.03, 2.89, 0, .62, 1.18);
  } else if (kind === 1) {
    // Slender, lobed crown with two lower tufts on separate russet branches.
    put("trunk", bark, 0, 1.69, 0, .11, 1.37);
    for (const side of [-1, 1]) {
      const y = side < 0 ? 1.12 : .86;
      put("trunk", bark, side * .37, y, .04, .082, 1.11, .082, -side * .88);
      put("bud", dark, side * .8, y + .39, 0, .62, .38, .52);
      put("bud", green, side * .93, y + .55, .04, .46, .31, .44);
      put("bud", tip, side * .82 - .18, y + .63, .13, .27, .24, .32);
    }
    put("pine", dark, 0, 2.7, 0, .93, 2.16);
    put("pine", green, -.08, 2.94, .11, .8, 1.92, .8, -.13);
    put("bud", tip, -.4, 3.37, .29, .37, .45, .29, -.2);
  } else {
    put("puff", dark, .46, 1.62, -.12, .73, .78, .77);
    put("puff", green, -.48, 1.57, .06, .78, .79, .87);
    put("puff", tip, -.03, 2.07, 0, .82, .94, .87);
    put("bud", green, .44, 1.75, .53, .56, .52, .59);
  }
}

export function islandYaw(hole: GolfHole) {
  const diagonal = hole.par === 3 ? .54 : .31;
  const bearing = Math.atan2(hole.cup.x - hole.tee.x, hole.tee.y - hole.cup.y);
  return bearing - (hole.id % 2 ? diagonal : -diagonal);
}

export function makeDioramaScenery(hole: GolfHole, onLand: (x: number, z: number, inset: number) => boolean): Group {
  const { frame, prop, finish } = workshop();
  const random = randomOf(hole.id * 2713), clear = openGround(hole, false);
  const unit = 7.65 + 1.35 * (hole.par - 3);
  const trees: { x: number; z: number; radius: number }[] = [];
  const spaced = (x: number, z: number, gap: number) =>
    trees.every(t => Math.hypot(t.x - x, t.z - z) > gap + t.radius);
  // Check where each crown projects onto the ground, not just its roots.
  const yaw = islandYaw(hole), dx = Math.sin(yaw) / Math.tan(.88), dz = -Math.cos(yaw) / Math.tan(.88);
  const unobstructed = (x: number, z: number, r: number) =>
    clear(x, z, r * .8) && clear(x + dx * 2 * r, z + dz * 2 * r, r) && clear(x + dx * 3 * r, z + dz * 3 * r, .6 * r);

  function plant(x: number, z: number, r: number, fixed = false) {
    if (fixed) {
      if (!unobstructed(x, z, r)) r = Math.max(5.8, r * .75);
    } else if (!spaced(x, z, r * .72) || !unobstructed(x, z, r)) return false;
    // Cache accepted sites and bake shadow clearance into the instances.
    // The render loop never has to sample the island contour.
    if (!onLand(x, z, .58 * r)) return false;
    trees.push({ x, z, radius: r });
    const shade = frame(x, z, -.49), cast = onLand(x + r, z + .54 * r, 1.26 * r);
    shade("shade", 0x201d0e, 0, .073, 0, .55 * r, 1, .43 * r);
    const kind = Math.floor(random() * 3);
    const accent = hole.theme === "blossom" || hole.theme === "autumn";
    const colors = kind !== 0 && random() < (accent ? .59 : .21) ? PALETTES[hole.theme].leaf
      : EVERGREENS[Math.floor(random() * EVERGREENS.length)];
    const put = frame(x, z, -yaw + (random() - .5) * .56, r);
    prop(x, z, 1.36 * r, (kind === 1 ? 3.95 : 3.5) * r, () => {
      if (cast) shade("cast", 0x172514, 0, .067, 0, r, 1, r);
      miniatureTree(put, kind, colors);
    });
    return true;
  }
  for (const t of hole.trees) plant(t.x, t.y, unit * (.64 + .065 * t.r + random() * .12), true);

  // Sample each shoulder of each bend separately. Start with a gap, then
  // nest one or two smaller neighbours against the first tree of a stand.
  const margins: { x: number; z: number }[] = [];
  for (let i = 1; i < hole.path.length; i++) {
    const a = hole.path[i - 1], b = hole.path[i], dx = b.x - a.x, dz = b.y - a.y;
    const span = Math.hypot(dx, dz) || 1;
    for (const side of [-1, 1]) {
      let planted = false;
      for (let j = 0; j < 8; j++) {
        const f = random(), offset = side * (42 + 27 * random()) / span;
        const x = a.x + dx * f - dz * offset, z = a.y + dz * f + dx * offset;
        if (!planted && spaced(x, z, 1.84 * unit)) {
          if (!plant(x, z, unit * (.95 + .15 * random()))) continue;
          planted = true;
          const count = Math.floor(random() * 3);
          for (let n = 0; n < count; n++) {
            const angle = random() * 2 * pi, d = unit * (1.85 + .45 * random());
            plant(x + d * Math.cos(angle), z + d * Math.sin(angle), unit * (.76 + .16 * random()));
          }
        } else if (j % 2 === 0) margins.push({ x, z });
      }
    }
  }

  // Low leaves at the feet of a stand, then scattered outcrops and flowers
  // in the gaps. Neither casts a long shadow over the edge of the island.
  function patch(x: number, z: number, rocky: boolean) {
    const s = unit * (.31 + random() * .21);
    if (!clear(x, z, s * 1.35) || !onLand(x, z, s * 1.7)) return;
    const put = frame(x, z, .34 + random() * .65, s);
    put("shade", 0x162913, .21, .065 / s, 0, 1.5, 1, .9);
    if (rocky) {
      put("pebble", 0x827660, 0, .51, -.06, 1.03, 1.31, 1, -.3);
      put("pebble", 0xb3aa8e, -.82, .27, .23, .84, .86, .68, .2);
      put("pebble", 0x716657, .88, .22, .14, .69, .62, .75);
    } else {
      put("bud", 0x24613b, 0, .26, 0, 1.4, .67, .79);
      for (const side of [-1, 1]) {
        put("bud", 0x4a9045, .65 * side, .58, .08, .54, .85, .52, -.8 * side);
        put("bud", 0x8fb540, .26 * side, .6, .18, .41, .82, .45, -.33 * side);
      }
      if (random() < .58) {
        for (let i = -1; i <= 1; i++) put("bud", i ? 0xffc522 : 0xffef78, i * .65, i ? 1.2 : 1.48, .35, .31);
      }
    }
  }
  for (const t of trees) {
    const angle = pi * random();
    if (random() < .8) patch(t.x + Math.cos(angle) * t.radius, t.z + Math.sin(angle) * t.radius, random() < .12);
  }
  for (const { x, z } of margins) if (spaced(x, z, .6 * unit)) patch(x, z, random() < .29);
  return finish();
}
