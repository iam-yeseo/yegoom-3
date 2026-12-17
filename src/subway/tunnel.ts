import {
  AdditiveBlending, BackSide, FrontSide, CylinderGeometry, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial,
  PlaneGeometry, TorusGeometry,
} from "three";
import { painted, type Scenery } from "./scenery";

const PITCH = 12;
const RADIUS = 2.91;
const AXIS = 2.48;

/** Twelve metres of wall or a complete unfolded arch. The pools of light
 * repeat at the fixtures, without adding a point light for each one. */
function lining(world: Scenery, arch: boolean, brick: boolean, lamp: string) {
  const cols = arch ? 4 : brick ? 2 : 1, width = 512 * cols;
  return world.finish(arch ? "vault" : brick ? "brick" : "concrete", width, 1024, "#8a8986", (ctx, image) => {
    if (image) {
      const rows = brick ? 4 : 2;
      for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++)
        ctx.drawImage(image, i * 512, j * 1024 / rows, 512, 1024 / rows);
    }
    ctx.fillStyle = brick ? "#20100f64" : "#10151d9a";
    ctx.fillRect(0, 0, width, 1024);
    for (const center of arch ? [0.322, 0.678] : [0.73]) {
      ctx.save();
      ctx.translate(width * center, 512);
      ctx.scale(1, 1.35);
      const glow = ctx.createRadialGradient(0, 0, 3, 0, 0, 390);
      glow.addColorStop(0, lamp + "f7"); glow.addColorStop(0.18, lamp + "96");
      glow.addColorStop(0.44, lamp + "38"); glow.addColorStop(1, lamp + "00");
      ctx.globalCompositeOperation = "screen";
      ctx.fillStyle = glow;
      ctx.fillRect(-390, -390, 780, 780);
      ctx.restore();
    }
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = "#0a0b10a8";
      ctx.fillRect(0, 256 * i, width, 4);
      ctx.fillStyle = "#ffffff2b";
      ctx.fillRect(0, 256 * i + 4, width, 2);
    }
  });
}

export function buildTunnel(world: Scenery) {
  const { id } = world.course.route;
  const arch = id === "vault", brick = id === "depot";
  const lamp = arch ? "#ffbd61" : brick ? "#ffdb9e" : "#d0edff";
  const frame = brick ? 0x286355 : arch ? 0x746153 : 0x526675;
  const shell = new MeshLambertMaterial({ map: lining(world, arch, brick, lamp), side: arch ? BackSide : FrontSide });
  const light = new MeshBasicMaterial({ color: lamp });
  const signal = new MeshBasicMaterial({ color: 0x40ffca });
  const halo = new MeshBasicMaterial({
    map: painted(128, 128, ctx => {
      const glow = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      glow.addColorStop(0, lamp + "99"); glow.addColorStop(0.22, lamp + "35"); glow.addColorStop(1, lamp + "00");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, 128, 128);
    }),
    transparent: true, blending: AdditiveBlending, depthWrite: false,
  });
  const glowPlane = new PlaneGeometry(2.4, 2.4);
  const rib = arch ? new TorusGeometry(RADIUS - 0.043, 0.055, 4, 24) : null;
  const ceilingMap = painted(256, 512, ctx => {
    const tone = ctx.createLinearGradient(0, 0, 256, 0);
    tone.addColorStop(0, "#48505a"); tone.addColorStop(0.5, "#24252c"); tone.addColorStop(1, "#48505a");
    ctx.fillStyle = tone;
    ctx.fillRect(0, 0, 256, 512);
    for (let i = 0; i < 512; i += 32) {
      ctx.fillStyle = "#11151a"; ctx.fillRect(0, i, 256, 2);
      ctx.fillStyle = "#ffffff24"; ctx.fillRect(0, i + 2, 256, 1);
    }
    for (let i = 20; i < 256; i += 54) {
      ctx.fillStyle = "#12161c"; ctx.fillRect(i, 0, 4, 512);
      ctx.fillStyle = "#8e9096"; ctx.fillRect(i + 2, 0, 1, 512);
    }
  });
  ceilingMap.repeat.y = 25;
  const ceiling = new MeshLambertMaterial({ map: ceilingMap });
  world.panel(ceiling, 0, 5, (world.entry + world.exit) / 2, 5.4, world.entry - world.exit, 0, Math.PI / 2);
  // Keep the full tunnel and station in separate spans, with no wall
  // obscuring the right-hand screen doors.
  for (const [from, to] of [[world.end, world.exit], [world.entry, world.start]]) {
    const mid = (from + to) / 2, length = to - from;
    if (arch) {
      const tube = new CylinderGeometry(RADIUS, RADIUS, length, 40, Math.ceil(length / 16), true);
      const uv = tube.getAttribute("uv");
      for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * length / PITCH);
      const mesh = new Mesh(tube, shell);
      mesh.rotation.x = Math.PI / 2;
      mesh.position.set(0, AXIS, mid);
      world.root.add(mesh);
      // A short square collar seats the round bore against the platform.
      const seam = to === world.exit ? to : from;
      for (const side of [-1, 1]) world.box(frame, side * 2.68, 2.5, seam, 0.47, 5.5, 0.32);
      world.box(frame, 0, 5.14, seam, 5.6, 0.45, 0.32);
    } else {
      world.panel(ceiling, 0, 5, mid, 5.4, length, 0, Math.PI / 2);
      for (const side of [-1, 1]) {
        const wall = world.panel(shell, side * 2.7, 2.5, mid, length, 5, -side * Math.PI / 2);
        const uv = wall.geometry.getAttribute("uv");
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), (side === 1 ? uv.getX(i) : 1 - uv.getX(i)) * length / PITCH);
      }
    }
    for (const side of [-1, 1]) {
      world.box(frame, side * 2.5, 0.37, mid, 0.4, 0.74, length);
      world.box(0x8e8982, side * 2.48, 0.76, mid, 0.42, 0.04, length);
      for (const y of [0.81, 0.96, 1.14, 1.22, 1.32, 1.4, 3.06]) {
        world.box(y === 1.4 ? brick ? 0xb35433 : 0xa5884d : 0x222632, side * 2.44, y, mid, 0.084, 0.066, length);
      }
      world.box(frame, side * 2.38, 1.72, mid, 0.085, 0.085, length);
      if (!arch) for (const x of [1.1, 1.28, 1.45, 2.2]) world.box(0x20252b, side * x, 4.79, mid, 0.12, 0.14, length);
    }
    for (let z = from, i = 0; z < to; z += 3, i++) {
      if (rib) world.instance(rib, frame, new Matrix4().makeTranslation(0, AXIS, z));
      if (!arch && i % 2 === 0) world.box(frame, 0, 4.8, z, 5.4, 0.23, brick ? 0.34 : 0.15);
      for (const side of [-1, 1]) {
        const x = side * 2.48;
        world.box(0x404248, x, 1.14, z, 0.25, 0.08, 0.072);
        world.box(0x585e63, x, 1.23, z, 0.062, 1.04, 0.055);
        if (!arch && i % 2 === 0) {
          world.box(frame, side * 2.6, 2.5, z, 0.19, 5, brick ? 0.27 : 0.1);
          world.beam(frame, [x, 3.94, z], [side * 1.66, 4.8, z], 0.16);
          if (brick) {
            world.box(0x37423c, side * 2.48, 2.66, z, 0.055, 4.12, 0.35);
            for (const y of [1.94, 2.1, 2.94, 3.1]) world.box(0x7a8473, side * 2.44, y, z, 0.065, 0.059, 0.06);
          }
        }
        if (i % 4 === 2) {
          const len = brick ? 0.68 : arch ? 1.24 : 3.75;
          world.box(0x20202a, x, 3.69, z, 0.3, 0.32, len + 0.19);
          world.box(light, side * 2.31, 3.63, z, 0.11, 0.159, len);
          world.instance(glowPlane, halo, new Matrix4().makeTranslation(side * 2.29, 3.63, z + len * 0.5));
        }
        if (i % 12 === 3 && side === 1) {
          world.box(0x242833, x, 2.51, z, 0.42, 0.72, 0.46);
          world.box(signal, side * 2.32, 2.68, z + 0.24, 0.105, 0.105, 0.05);
          world.box(0x9a9b9c, side * 2.25, 2.37, z, 0.06, 0.23, 0.36);
        }
      }
    }
  }
  for (const x of [-0.14, 0.14]) world.box(0x25242b, x, 4.51, world.center, 0.045, 0.05, world.length);
  for (let z = world.end; z < world.start; z += 6) {
    world.box(0x303039, 0, 4.6, z, 1.79, 0.066, 0.118);
    for (const x of [-0.72, 0.72]) world.box(0x77716c, x, 4.83, z, 0.082, 0.56, 0.11);
  }
}
