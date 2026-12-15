import {
  AdditiveBlending, BoxGeometry, Color, Group, InstancedMesh, Matrix4, MeshBasicMaterial,
  MeshPhongMaterial, PlaneGeometry, Vector3, type Material,
} from "three";
import { SUBWAY_WORLD, type SubwayCourse } from "../../shared/subway-engine";
import { LINE_COLORS } from "./art";
import { painted, randomSequence } from "./scenery";

const PALETTE = {
  // Powder-coated steel, ceiling lamps and stone under the canopy.
  river: { steel: "#944135", light: "#fff4dc", paving: "#bfac9e" },
  coast: { steel: "#318e93", light: "#e3fffd", paving: "#c3c9c4" },
  city:  { steel: "#3e566b", light: "#b3ebff", paving: "#71879d" },
  metro: { steel: "#7691ad", light: "#e1f6ff", paving: "#c1c7ca" },
  vault: { steel: "#af8053", light: "#ffe0a4", paving: "#b19b84" },
  depot: { steel: "#386658", light: "#ffedba", paving: "#8c8473" },
};
const HALF_PI = Math.PI / 2;
const FRAME = "#28343e", ALLOY = "#bcc6c9";
const FONT = '"Pretendard Variable", Pretendard, system-ui, sans-serif';

type Paint = (ctx: CanvasRenderingContext2D) => void;

/** The regularly spaced ceiling lights and their falloff are baked into the
 * finishes. No station lights need to be evaluated per pixel on the train. */
function surface(width: number, height: number, paint: Paint, u = 1, v = 1, transparent = false) {
  const map = painted(width, height, paint);
  map.repeat.set(u, v);
  map.anisotropy = 8;
  return new MeshBasicMaterial({ map, transparent, depthWrite: !transparent });
}

/** A ten metre section of glazed tile or brick showing grout, highlights
 * and a little accumulated dirt along the base. */
function masonry(ctx: CanvasRenderingContext2D, base: string, brick: boolean) {
  const { width, height } = ctx.canvas;
  const next = randomSequence(73);
  ctx.fillStyle = brick ? "#534842" : "#768087";
  ctx.fillRect(0, 0, width, height);
  const cols = brick ? 40 : 16, rows = brick ? 40 : 12;
  const w = width / cols, h = height / rows;
  for (let y = 0; y < rows; y++) {
    const offset = brick && y % 2 ? w / 2 : 0;
    for (let x = 0; x <= cols; x++) {
      const left = x * w - offset;
      ctx.fillStyle = base; ctx.fillRect(left, y * h, w - 1, h - 1);
      ctx.fillStyle = `rgba(31,21,16,${next() * (brick ? 0.38 : 0.08)})`;
      ctx.fillRect(left, y * h, w - 1, h - 1);
      ctx.fillStyle = "#fff6df40"; ctx.fillRect(left, y * h, w - 1, 1);
    }
  }
  for (let i = 0; i < 5600; i++) {
    ctx.fillStyle = i % 2 ? "#1e23301e" : "#fffae61e";
    ctx.fillRect(next() * width, next() * height, 1 + next() * 2, 1 + next() * 2);
  }
}

function stationName(course: SubwayCourse, line: string) {
  return surface(512, 144, ctx => {
    const white = ctx.createLinearGradient(0, 0, 0, 144);
    white.addColorStop(0, "#c7d8db"); white.addColorStop(0.5, "#ffffff"); white.addColorStop(1, "#deebea");
    ctx.fillStyle = white; ctx.fillRect(0, 0, 512, 144);
    ctx.fillStyle = line; ctx.fillRect(0, 125, 512, 19);
    ctx.beginPath(); ctx.arc(64, 63, 46, 0, Math.PI * 2); ctx.fill();
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillStyle = "#ffffff"; ctx.font = `800 60px ${FONT}`;
    ctx.fillText(String(course.line + 1), 64, 66);
    ctx.fillStyle = "#132331"; ctx.font = `800 82px ${FONT}`;
    ctx.fillText(`${course.station}역`, 310, 67, 350);
  });
}

/** One sliding pair per five metres. Keep clear areas between the reflections
 * so the benches, columns and scenery remain visible through the doors. */
function screenGlass(repeats: number, light: string) {
  return surface(512, 256, ctx => {
    const tint = ctx.createLinearGradient(0, 0, 0, 256);
    tint.addColorStop(0, "#061a2abb"); tint.addColorStop(0.24, "#4d778846");
    tint.addColorStop(0.6, "#8ebad43d"); tint.addColorStop(1, "#0a2133b8");
    ctx.fillStyle = tint; ctx.fillRect(0, 0, 512, 256);
    ctx.save(); ctx.transform(1, 0, -0.14, 1, 0, 0);
    for (const x of [38, 179, 341, 490]) {
      ctx.fillStyle = light + "1e"; ctx.fillRect(x, 0, 28, 256);
      ctx.fillStyle = light + "42"; ctx.fillRect(x + 32, 0, 3, 256);
    }
    ctx.restore();
    ctx.fillStyle = "#effaff81";
    ctx.fillRect(0, 106, 512, 5); ctx.fillRect(0, 113, 512, 2);
    for (const x of [0, 165, 255, 343, 508]) {
      ctx.fillStyle = "#051723ae"; ctx.fillRect(x, 0, 6, 256);
      ctx.fillStyle = "#d8edf68c"; ctx.fillRect(x + 6, 0, 2, 256);
    }
    for (const x of [228, 268]) {
      ctx.fillStyle = "#ffbf2e"; ctx.fillRect(x, 126, 16, 16);
      ctx.fillStyle = "#383228"; ctx.font = `900 14px ${FONT}`; ctx.fillText("!", x + 6, 139);
    }
  }, repeats, 1, true);
}

/** Batch both the structure and the fixtures by material. A batch is either
 * a set of painted planes or a set of solid parts, never one draw per bay. */
function assembly() {
  const batches = new Map<Material, { solid: boolean; parts: { matrix: Matrix4; color: string }[] }>();
  const metal = new MeshPhongMaterial({ shininess: 32, specular: 0x393f44 });
  const lit = new MeshBasicMaterial();
  function add(material: Material, solid: boolean, color: string, matrix: Matrix4) {
    if (!batches.has(material)) batches.set(material, { solid, parts: [] });
    batches.get(material)!.parts.push({ matrix, color });
  }
  function box(color: string, x: number, y: number, z: number, w: number, h: number, d: number, roll = 0, lamp = false) {
    add(lamp ? lit : metal, true, color, new Matrix4().makeRotationZ(roll).scale(new Vector3(w, h, d)).setPosition(x, y, z));
  }
  function panel(material: Material, x: number, y: number, z: number, w: number, h: number, yaw = 0, pitch = 0) {
    const matrix = new Matrix4().makeRotationY(yaw).multiply(new Matrix4().makeRotationX(pitch));
    add(material, false, "#ffffff", matrix.scale(new Vector3(w, h, 1)).setPosition(x, y, z));
  }
  function finish() {
    const group = new Group(), tint = new Color();
    for (const [material, { solid, parts }] of batches) {
      const mesh = new InstancedMesh(solid ? new BoxGeometry() : new PlaneGeometry(), material, parts.length);
      parts.forEach(({ matrix, color }, i) => {
        mesh.setMatrixAt(i, matrix); mesh.setColorAt(i, tint.set(color));
      });
      group.add(mesh);
    }
    return group;
  }
  return { box, panel, finish };
}

export function buildPlatform(course: SubwayCourse): Group {
  const { box, panel, finish } = assembly();
  const { id, underground } = course.route;
  const { steel, light, paving } = PALETTE[id];
  const line = LINE_COLORS[course.line]!;
  const sign = stationName(course, line);
  const glow = surface(128, 128, ctx => {
    const halo = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    halo.addColorStop(0, light + "75"); halo.addColorStop(0.23, light + "24"); halo.addColorStop(1, light + "00");
    ctx.fillStyle = halo; ctx.fillRect(0, 0, 128, 128);
  }, 1, 1, true);
  glow.blending = AdditiveBlending;
  const near = -course.distance + SUBWAY_WORLD.platformBefore, far = -course.distance - SUBWAY_WORLD.platformPast;
  const length = near - far, mid = (near + far) / 2;
  const edge = 1.72, top = 1.15, center = edge + 2.5, back = edge + 5;

  // Recessed service channel, cable runs, coping and ribbed tactile paving.
  box("#50575b", center + 0.1, 0.51, mid, 4.8, 1.02, length);
  box("#adb3af", center, 1.08, mid, 5, 0.14, length);
  const channel = surface(512, 96, ctx => {
    const shade = ctx.createLinearGradient(0, 0, 0, 96);
    shade.addColorStop(0, "#101318"); shade.addColorStop(0.41, "#545554"); shade.addColorStop(1, "#171e22");
    ctx.fillStyle = shade; ctx.fillRect(0, 0, 512, 96);
    const next = randomSequence(87);
    for (let i = 0; i < 1200; i++) {
      ctx.fillStyle = i % 2 ? "#e9ded510" : "#0409101a";
      ctx.fillRect(next() * 512, next() * 96, 1 + next() * 2, 1 + next() ** 5 * 33);
    }
    ctx.fillStyle = "#00000059";
    for (const y of [25, 51, 64]) ctx.fillRect(0, y, 512, 9);
    for (let x = 0; x < 512; x += 128) ctx.fillRect(x, 0, 3, 96);
  }, length / 5);
  panel(channel, 1.91, 0.51, mid, length, 1.02, -HALF_PI);
  for (const y of [0.34, 0.47, 0.74]) box("#242b30", 1.84, y, mid, 0.08, 0.08, length);
  box("#dbb55c", 1.717, 1.105, mid, 0.02, 0.042, length);
  const floor = surface(512, 512, ctx => {
    masonry(ctx, paving, false);
    const shade = ctx.createLinearGradient(0, 0, 512, 0);
    shade.addColorStop(0, "#14212ddc"); shade.addColorStop(0.28, light + "38");
    shade.addColorStop(0.61, "#14212d45"); shade.addColorStop(0.8, light + "28");
    shade.addColorStop(1, "#14212d9e");
    ctx.fillStyle = shade; ctx.fillRect(0, 0, 512, 512);
    const foot = ctx.createRadialGradient(299, 256, 9, 299, 256, 64);
    foot.addColorStop(0, "#101622be"); foot.addColorStop(1, "#10162200");
    ctx.fillStyle = foot; ctx.fillRect(230, 192, 138, 128);
  }, 1, length / 10);
  panel(floor, center, top + 0.004, mid, 5, length, 0, -HALF_PI);
  box("#d49a29", 2.43, 1.162, mid, 0.34, 0.014, length);
  for (let i = 0; i < 5; i++) box("#ffcb40", 2.29 + i * 0.07, 1.175, mid, 0.034, 0.014, length);

  // Screen door header, glass, sill and the individual sliding panels.
  panel(screenGlass(length / 5, light), 1.8, 2.32, mid, length, 2.16, -HALF_PI);
  box(FRAME, 1.84, 1.24, mid, 0.22, 0.18, length);
  box(ALLOY, 1.74, 1.31, mid, 0.05, 0.05, length);
  box(FRAME, 1.865, 3.56, mid, 0.29, 0.38, length);
  box(line, 1.71, 3.62, mid, 0.04, 0.14, length);
  box(ALLOY, 1.715, 3.735, mid, 0.04, 0.038, length);
  for (let z = far + 2.5; z < near; z += 5) {
    box("#6d7982", 1.84, 0.58, z, 0.2, 0.83, 0.15);
    box("#15212a", 1.8, 2.35, z, 0.07, 2.06, 0.04);
    for (const side of [-1, 1]) {
      box(ALLOY, 1.8, 2.35, z + side * 0.88, 0.13, 2.09, 0.08);
      box("#82929b", 1.82, 2.35, z + side * 1.68, 0.16, 2.09, 0.07);
    }
    box("#9eabb0", 1.81, 2.35, z - 2.42, 0.21, 2.08, 0.16);
    box(light, 1.71, 3.45, z, 0.045, 0.043, 1.78, 0, true);
    panel(glow, 1.68, 3.45, z, 3.3, 0.45, -HALF_PI);
    box("#ffc475", 1.707, 3.45, z + 2.14, 0.042, 0.055, 0.19, 0, true);
  }
  box("#9eabb0", 1.81, 2.35, near - 0.08, 0.21, 2.08, 0.16);

  if (underground) {
    const brick = id === "depot";
    const wall = surface(1024, 512, ctx => {
      masonry(ctx, brick ? "#ab7058" : id === "vault" ? "#e6c39a" : "#c4d4df", brick);
      const dim = ctx.createLinearGradient(0, 0, 0, 512);
      dim.addColorStop(0, "#131b22df"); dim.addColorStop(0.28, "#171e2620");
      dim.addColorStop(0.6, "#171e263c"); dim.addColorStop(1, "#0c1016ef");
      ctx.fillStyle = dim; ctx.fillRect(0, 0, 1024, 512);
      ctx.fillStyle = steel; ctx.fillRect(0, 211, 1024, 38);
      ctx.fillStyle = line; ctx.fillRect(0, 216, 1024, 24);
      const pool = ctx.createRadialGradient(512, 110, 20, 512, 110, 480);
      pool.addColorStop(0, light + "b5"); pool.addColorStop(1, light + "00");
      ctx.fillStyle = pool; ctx.fillRect(0, 0, 1024, 512);
    }, length / 10);
    panel(wall, -2.675, 2.5, mid, length, 5, HALF_PI);
    panel(wall, back, 2.825, mid, length, 3.35, -HALF_PI);
    for (const z of [near, far]) box("#505860", 4.71, 2.5, z, 4.02, 5, 0.12);
    box("#919ea5", 4.71, 4.75, mid, 4.02, 0.5, length);
    box(steel, 2.7, 4.52, mid, 0.15, 0.13, length);
    for (const y of [0.52, 0.66, 1.04, 1.19, 4.63]) box(FRAME, -2.62, y, mid, 0.1, 0.092, length);
    box(steel, -2.56, 1.34, mid, 0.09, 0.055, length);
    for (const x of [-1.65, -1.46, 1.46, 1.65]) box(FRAME, x, 4.93, mid, 0.09, 0.14, length);
    // The columns flank the lit sections on the opposite wall. Leave the
    // track and the camera sweep clear, including at the end of the platform.
    for (let z = far + 5; z < near; z += 10) {
      box(steel, -2.59, 2.5, z - 4.8, 0.17, 4.99, brick ? 0.32 : 0.19);
      box(steel, 0, 4.87, z - 4.8, 5.4, 0.22, brick ? 0.32 : 0.19);
      box(steel, -2.24, 4.52, z - 4.8, 0.99, 0.15, 0.14, 0.77);
      for (const offset of [-3.7, -1.24, 1.24, 3.7]) box("#596064", -2.58, 0.84, z + offset, 0.16, 1.14, 0.075);
      box(FRAME, -2.58, 3.99, z, 0.19, 0.23, 3.4);
      box(light, -2.47, 3.97, z, 0.055, 0.115, 3.25, 0, true);
      panel(glow, -2.43, 3.97, z, 5.88, 1.2, HALF_PI);
      if (id === "vault") {
        box(steel, -2.55, 4.35, z - 4.26, 0.2, 0.22, 1.32);
        box(steel, 4.71, 4.35, z, 4.05, 0.3, 0.21);
      }
    }
  } else {
    // Glazed canopy with open sight lines across the back railing.
    const glass = new MeshBasicMaterial({ color: "#8cbbc8", transparent: true, opacity: 0.39, depthWrite: false });
    panel(glass, center, 5.13, mid, 5.45, length, 0, HALF_PI);
    for (const x of [1.51, 2.68, 4.64, 5.85, 6.92]) box(steel, x, 5.08, mid, 0.105, 0.18, length);
    box(steel, 1.51, 4.83, mid, 0.135, 0.44, length);
    box(ALLOY, 1.49, 4.62, mid, 0.16, 0.048, length);
    for (const y of [1.32, 1.81, 2.32]) box(ALLOY, 6.55, y, mid, 0.068, 0.068, length);
    for (let z = far + 1.25; z < near; z += 2.5) {
      box(steel, 6.55, 1.73, z, 0.08, 1.16, 0.08);
      box(FRAME, center, 5.09, z, 5.44, 0.072, 0.072);
    }
  }

  for (let z = far + 5, i = 0; z < near; z += 10, i++) {
    // Main supports and flared feet. The outdoor truss sits on a single
    // cantilever to keep the passenger side of the screen doors unobstructed.
    box(steel, 4.64, 2.82, z, 0.32, 3.36, 0.32);
    box(FRAME, 4.64, 1.31, z, 0.42, 0.32, 0.42);
    box(line, 4.64, 2.74, z, 0.34, 0.14, 0.34);
    if (!underground) {
      box(steel, center, 4.51, z, 5.45, 0.17, 0.15);
      for (let j = 0; j < 8; j++) {
        box(steel, 1.84 + j * 0.68, 4.81, z, 0.85, 0.07, 0.095, j % 2 ? -0.65 : 0.65);
      }
      for (const side of [-1, 1]) box(steel, 4.64 + side * 0.56, 4.05, z, 1.43, 0.105, 0.12, side * 0.63);
    }
    for (const x of [2.9, 5.87]) {
      box(FRAME, x, 4.39, z, 0.24, 0.15, 8.7);
      for (const side of [-1, 1]) box(FRAME, x, 4.76, z + side * 3.75, 0.05, 0.69, 0.05);
      box(light, x, 4.29, z, 0.17, 0.07, 8.51, 0, true);
    }
    if (i % 2 === 0) {
      // Slatted waiting benches and the platform-side station board.
      for (const side of [-1, 1]) box(FRAME, 5.87, 1.39, z + side * 1.1, 0.37, 0.48, 0.085);
      for (let j = 0; j < 4; j++) {
        box("#b5916c", 5.65 + j * 0.13, 1.63, z, 0.11, 0.064, 2.98);
        box("#a37d56", 6.11 + j * 0.023, 1.73 + j * 0.13, z, 0.062, 0.113, 2.98, -0.17);
      }
      if (!underground) for (const side of [-1, 1]) box(steel, 6.55, 2.2, z + side * 1.32, 0.12, 2.1, 0.11);
      box(FRAME, 6.51, 2.95, z, 0.14, 1.02, 3.55);
      panel(sign, 6.427, 2.95, z, 3.42, 0.95, -HALF_PI);
    } else if (underground) {
      // Keep the station board clear of the final yellow stop diamond.
      box(FRAME, -2.59, 2.76, z - 1.7, 0.17, 1.05, 3.7);
      panel(sign, -2.49, 2.76, z - 1.7, 3.58, 0.98, HALF_PI);
    }
    // Back-to-back light boxes face the driver and the outside stop camera.
    if (i % 3 === 0) {
      const at = z - 4.23;
      if (!underground) box(steel, 2.16, 5.06, at, 1.36, 0.1, 0.082);
      box(FRAME, 2.19, 4.37, at, 1.22, 0.44, 0.135);
      for (const side of [-1, 1]) {
        box(FRAME, 2.19 + 0.46 * side, 4.79, at, 0.055, 0.53, 0.055);
        panel(sign, 2.19, 4.37, at + side * 0.08, 1.15, 0.38, side === 1 ? 0 : Math.PI);
      }
    }
  }
  return finish();
}
