import {
  BoxGeometry, DodecahedronGeometry, DoubleSide, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial,
  PlaneGeometry, TextureLoader, SRGBColorSpace, type CanvasTexture,
} from "three";
import { painted, randomSequence, type Scenery } from "./scenery";

// Extend beyond the far clip in both directions. The stop camera looks back
// along the line, so padding only the approach would expose the far edge.
function ground(world: Scenery, level: number, tile: number, map: CanvasTexture, water = false) {
  // An odd number of tiles centres the avenue below the viaduct.
  const width = (2 * Math.ceil(800 / tile) + 1) * tile, length = world.length + width;
  map.repeat.set(width / tile, length / tile);
  const material = new MeshBasicMaterial({ map, transparent: water, fog: !water });
  const plane = new Mesh(new PlaneGeometry(width, length, 32, 48), material);
  if (water) plane.renderOrder = -1; // Behind glass, shadows and glow.
  plane.rotation.x = -Math.PI / 2;
  plane.position.set(0, level, world.center);
  world.root.add(plane);
  return material;
}

/** An immediate water surface below the bridge piers and shoreline rocks.
 * Once the panorama loads its reflections show through the moving ripples. */
function water(world: Scenery) {
  const river = world.course.route.id === "river";
  const next = randomSequence(327);
  const map = painted(512, 512, ctx => {
    ctx.fillStyle = river ? "#bb6b53" : "#167ba3";
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 3200; i++) {
      ctx.fillStyle = i % 2 ? "#09293938" : river ? "#ffd79370" : "#b1f7ff66";
      ctx.fillRect(next() * 512, next() * 512, 3 + next() * 26, 1 + next() * 2);
    }
  });
  return ground(world, river ? -6 : -3.6, 28, map, true);
}

function streets(world: Scenery) {
  const map = painted(512, 512, ctx => {
    const next = randomSequence(946);
    ctx.fillStyle = "#22283c";
    ctx.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += 32) for (let x = 0; x < 512; x += 32) {
      ctx.fillStyle = next() < 0.5 ? "#2d3349" : "#353b50";
      ctx.fillRect(x, y, 31, 31);
    }
    for (let i = 0; i < 2; i++) {
      ctx.fillStyle = "#3b4059";
      ctx.fillRect(0, 204, 512, 104);
      ctx.fillStyle = "#171d2e";
      ctx.fillRect(0, 212, 512, 88);
      for (let x = 0; x < 512; x += 16) {
        if (x >= 192 && x < 320) continue;
        ctx.fillStyle = "#8991aa";
        for (const y of [234, 278]) ctx.fillRect(x, y, 8, 2);
        ctx.fillStyle = "#d19756";
        ctx.fillRect(x, 255, 16, 2);
      }
      for (let x = 16; x < 512; x += 32) {
        if (x >= 192 && x < 320) continue;
        for (const y of [208, 304]) {
          const glow = ctx.createRadialGradient(x, y, 1, x, y, 26);
          glow.addColorStop(0, "#ffcf84");
          glow.addColorStop(1, "#ff9f4900");
          ctx.fillStyle = glow;
          ctx.fillRect(x - 26, y - 26, 52, 52);
        }
        const lane = next() < 0.5 ? 222 : 268;
        ctx.fillStyle = next() < 0.5 ? "#656b82" : "#a79991";
        ctx.fillRect(x, lane, 19, 9);
        ctx.fillStyle = lane === 222 ? "#ff7459" : "#fff2bf";
        for (const y of [lane, lane + 6]) ctx.fillRect(x, y, 3, 3);
      }
      ctx.translate(512, 0);
      ctx.rotate(Math.PI / 2);
    }
  });
  // The tower bases are at -26 m.
  ground(world, -25.8, 96, map);
}

/** Bridges and viaducts have an open sightline along the left-hand side.
 * Stop the right guard rail before the first platform door. */
function viaduct(world: Scenery) {
  const city = world.course.route.id === "city";
  const signal = new MeshBasicMaterial({ color: 0x38ffd5 });
  const steel = city ? 0x5b646d : 0x868b8b;
  // Leave depth clearance under the ballast even on mobile depth buffers.
  world.box(0x6a6565, 0, -0.95, world.center, 5.5, 1, world.length);
  for (const side of [-1, 1]) {
    for (const [from, to] of side === 1 ? [[world.end, world.exit], [world.entry, world.start]] : [[world.end, world.start]]) {
      for (const y of [0.3, 0.92, 1.39]) world.box(steel, side * 2.57, y, (from + to) / 2, 0.063, 0.061, to - from);
      for (let z = from; z < to; z += 2) world.box(steel, side * 2.57, 0.8, z, 0.072, 1.28, 0.076);
    }
  }
  world.box(0x312e31, 0, 5.24, world.center, 0.025, 0.03, world.length);
  for (let z = world.end; z < world.start; z += 32) {
    const x = -3.03;
    world.box(0x6a6565, -2.95, -0.34, z, 0.9, 0.68, 0.95);
    world.box(steel, x, 3.44, z, 0.21, 7.25, 0.22);
    world.box(0x343338, x, 0.66, z, 0.34, 1.61, 0.34);
    world.box(steel, -1.17, 5.72, z, 3.75, 0.095, 0.097);
    world.beam(steel, [x, 4.25, z], [-1.32, 5.72, z], 0.09);
    world.beam(steel, [x, 6.89, z], [0, 5.74, z], 0.051);
    world.box(0x424044, 0, 5.49, z, 0.06, 0.52, 0.059);
    for (let y = 5.38; y <= 5.6; y += 0.06) world.box(0x968379, 0, y, z, 0.186, 0.034, 0.19);
    for (const side of [-1, 1]) {
      world.beam(0x343338, [0, 6.07, z], [0, 5.6, z + side * 16], 0.019);
      world.box(0x343338, 0, 5.54, z + side * 8, 0.018, 0.6, 0.018);
    }
    if (z < world.exit || z > world.entry + 3) {
      world.box(0x283138, -2.86, 2.84, z, 0.43, 0.95, 0.48);
      world.box(signal, -2.86, 3.08, z + 0.25, 0.21, 0.21, 0.04);
    }
  }
}

function riverTruss(world: Scenery) {
  const red = 0xbd4831, trim = 0x812e26;
  const from = world.entry + 1, span = 16;
  const bays = Math.ceil((world.start - from) / span);
  // The iron lattice casts successive angled shadows across the ties.
  const shadows = painted(256, 768, ctx => {
    ctx.strokeStyle = "#170f2759";
    ctx.lineWidth = 19;
    for (const offset of [-768, 0, 768]) {
      for (const [a, b] of [[0, 203], [383, 335], [383, 614]]) {
        ctx.beginPath(); ctx.moveTo(0, a + offset); ctx.lineTo(256, b + offset); ctx.stroke();
      }
    }
  });
  shadows.repeat.y = bays;
  world.panel(new MeshBasicMaterial({ map: shadows, transparent: true, depthWrite: false }),
    0, 0.23, from + bays * span / 2, 5.4, bays * span, 0, -Math.PI / 2);
  for (const side of [-1, 1]) {
    const x = side * 3.68;
    for (const y of [0.24, 8.01]) {
      world.box(red, x, y, from + bays * span / 2, 0.48, 0.55, bays * span);
      world.box(trim, x, y - 0.25, from + bays * span / 2, 0.58, 0.072, bays * span);
    }
    for (let i = 0; i <= bays; i++) {
      const z = from + i * span;
      world.box(red, x, 4.04, z, 0.39, 8.1, 0.48);
      for (const dx of [-0.2, 0.2]) world.box(trim, x + dx, 4.04, z, 0.06, 7.95, 0.57);
      world.box(red, x, 7.8, z, 0.58, 0.86, 0.96);
      world.beam(red, [x, 6.23, z], [side * 1.81, 7.97, z], 0.19, 0.32);
      if (side === 1) {
        world.box(red, 0, 8.01, z, 7.51, 0.43, 0.39);
        world.box(trim, 0, 7.8, z, 7.51, 0.07, 0.45);
        world.box(0x77645b, 0, -3.5, z, 8.2, 6.44, 1.58);
      }
      if (i === bays) continue;
      for (const dz of [0, span]) {
        world.beam(red, [x, 7.9, z + dz], [x, 0.3, z + 8], 0.35, 0.42);
        world.beam(trim, [x - side * 0.16, 7.9, z + dz], [x - side * 0.16, 0.3, z + 8], 0.08, 0.48);
      }
      world.box(red, x, 0.66, z + 8, 0.56, 1.18, 1.99);
      world.beam(trim, [x, 8, z], [-x, 8, z + span], 0.14, 0.19);
    }
  }
}

function coast(world: Scenery) {
  const next = randomSequence(489);
  const rock = world.finish("rock", 768, 768, "#a09882", (ctx, image) => {
    if (image) ctx.drawImage(image, 0, 0, 768, 768);
  });
  const stone = new MeshLambertMaterial({ map: rock, flatShading: true });
  const crag = new DodecahedronGeometry(1, 0);
  // A continuous folded rock face beyond the platform, with irregular
  // outcrops on both sides. Terrain is stationary as the train passes.
  // Continue the same mesh under the tracks and slope it into the sea.
  // Separate, scattered boulders used to leave open gaps on both sides.
  const spans = 200, rows = 7;
  const face = new PlaneGeometry(world.length, 1, spans, rows + 2);
  const pos = face.getAttribute("position");
  const shore = randomSequence(621);
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getX(i) + world.center, row = Math.floor(i / (spans + 1));
    if (row > rows) {
      const edge = row === rows + 1;
      pos.setXYZ(i, (edge ? -3.6 : -8) - shore(), edge ? -0.7 : -5, z);
      face.getAttribute("uv").setXY(i, z / 9, edge ? -1.4 : -2.1);
      continue;
    }
    const rise = 1 - row / rows;
    const height = 18 + Math.sin(z * 0.067) * 6 + Math.cos(z * 0.19) * 3;
    pos.setXYZ(i, 8 + rise * 10 + next() * 2, Math.max(-0.7, rise * height - 2), z);
    face.getAttribute("uv").setXY(i, z / 9, height * rise / 9);
  }
  face.computeVertexNormals();
  world.root.add(new Mesh(face, stone));
  const pine = new PlaneGeometry(1, 1).translate(0.155, 0, 0);
  const leaves = new MeshLambertMaterial({ alphaTest: 0.45, side: DoubleSide, visible: false });
  leaves.map = new TextureLoader().load("/subway/world/pine.webp", map => {
    map.colorSpace = SRGBColorSpace;
    leaves.visible = true;
    world.redraw();
  });
  for (let z = world.end; z < world.start; z += 3) {
    const h = 2 + next() * 5;
    world.instance(crag, stone, new Matrix4().makeScale(3.5, h, 3.8).setPosition(9.7, 0.1, z));
    world.instance(crag, stone, new Matrix4().makeScale(3, next() * 4, 4).setPosition(-6 - next() * 7, -3.6, z));
    const x = 10.5 + next() * 4, height = 5 + next() * 7;
    const yaw = next() * Math.PI;
    for (const angle of [yaw, yaw + Math.PI / 2]) {
      const m = new Matrix4().makeRotationY(angle).multiply(new Matrix4().makeScale(height * 0.73, height, 1));
      world.instance(pine, leaves, m.setPosition(x, height / 2 + h - 1.5, z));
    }
  }
}

/** Individual lit rooms, blind slats, mullions and dim reflections in
 * curtain walls. Four reusable facades give the office blocks different
 * occupancy and colour temperatures. */
function skyline(world: Scenery) {
  const next = randomSequence(837);
  const facades = ["#ffd792", "#b3e2ff", "#fff1bd", "#c0beff"].map((light, block) => {
    const map = painted(512, 1024, ctx => {
      const sky = ctx.createLinearGradient(0, 0, 0, 1024);
      sky.addColorStop(0, "#535c90"); sky.addColorStop(0.46, "#2d4262"); sky.addColorStop(1, "#0e1326");
      ctx.fillStyle = sky; ctx.fillRect(0, 0, 512, 1024);
      for (let y = 0; y < 1024; y += 32) {
        const full = next() > 0.7;
        for (let x = 0; x < 512; x += 32) {
          ctx.globalAlpha = 0.4 + next() * 0.6;
          ctx.fillStyle = (full || next() < 0.39) ? light : "#0e1a2b";
          ctx.fillRect(x + 2, y + 2, 28, 22);
          ctx.fillStyle = "#141b29ac";
          ctx.fillRect(x + 2, y + 2, 28, next() * 16);
          ctx.fillRect(x + 15, y, 2, 26);
          ctx.fillStyle = "#161d29";
          ctx.fillRect(x, y + 26, 32, 5);
        }
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#131b2a";
      for (let x = 0; x < 512; x += 64 + block * 32) ctx.fillRect(x, 0, 5, 1024);
    });
    return new MeshBasicMaterial({ map });
  });
  const tower = new BoxGeometry();
  const beacon = new MeshBasicMaterial({ color: 0xff583c });
  for (const side of [-1, 1]) {
    for (let z = world.end; z < world.start; z += 48 + next() * 30) {
      const x = side * (33 + next() * 49), h = 28 + next() * 72;
      const facade = facades[Math.floor(next() * 4)], width = 27 + next() * 13;
      world.instance(tower, facade, new Matrix4().makeScale(width, h, 32).setPosition(x, h / 2 - 26, z));
      world.box(0x40465c, x, -25.6, z, width + 2, 0.8, 34);
      world.box(0x3b3e57, x, h - 25, z, 11, 2, 11);
      world.box(beacon, x, h - 23.9, z, 0.5, 0.32, 0.5);
    }
  }
}

export function buildLandscape(world: Scenery) {
  viaduct(world);
  switch (world.course.route.id) {
    case "city": skyline(world); streets(world); return null;
    case "coast": coast(world); return water(world);
    case "river": riverTruss(world); return water(world);
    default: return null;
  }
}
