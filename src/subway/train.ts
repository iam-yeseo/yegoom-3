import {
  AdditiveBlending, BoxGeometry, BufferGeometry, CylinderGeometry, Float32BufferAttribute,
  Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, type Material,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { SubwayCourse } from "../../shared/subway-engine";
import { LINE_COLORS } from "./art";
import { painted } from "./scenery";

const FLOOR = 1.2, ROOF = 3.95, CAR = 19.5, GAP = 0.5;
const RAKE = 0.12; // setback in metres per metre of height on the cab face

// Use the same height coordinates around the curved nose and across every door.
function steel() {
  return painted(16, 512, ctx => {
    const reflection = ctx.createLinearGradient(0, 0, 0, 512);
    for (const [at, color] of [
      [0, "#85939e"], [0.055, "#faffff"], [0.13, "#b7c3cb"], [0.46, "#f4fafb"],
      [0.66, "#cedbe0"], [0.79, "#f6fdff"], [0.92, "#a3b5c0"], [1, "#59646d"],
    ] as const) reflection.addColorStop(at, color);
    ctx.fillStyle = reflection;
    ctx.fillRect(0, 0, 16, 512);
    ctx.fillStyle = "#006277";
    ctx.fillRect(0, 361, 16, 29);
    ctx.fillStyle = "#00cab9";
    ctx.fillRect(0, 361, 16, 9);
    ctx.fillRect(0, 395, 16, 4);
    for (let y = 0; y < 512; y += 2) {
      ctx.fillStyle = `rgba(25, 40, 52, ${0.045 + 0.035 * Math.sin(y * 7)})`;
      ctx.fillRect(0, y, 16, 1);
    }
  });
}

function windshield(day: boolean) {
  return painted(512, 256, ctx => {
    const tint = ctx.createLinearGradient(0, 0, 0, 256);
    tint.addColorStop(0, day ? "#234360" : "#07101e");
    tint.addColorStop(0.47, day ? "#5b8097" : "#293c55");
    tint.addColorStop(0.72, day ? "#2e4b5d" : "#152432");
    tint.addColorStop(1, "#121921");
    ctx.fillStyle = tint;
    ctx.fillRect(0, 0, 512, 256);
    // The dark cab and instrument binnacle behind the glass.
    ctx.fillStyle = "rgba(9, 18, 27, 0.46)";
    ctx.beginPath();
    ctx.roundRect(319, 142, 97, 116, 19);
    ctx.roundRect(30, 201, 450, 80, 12);
    ctx.fill();
    ctx.fillRect(215, 176, 220, 30);
    ctx.fillRect(15, 9, 482, 6);
    // Foreshortened rows of overhead strip lights reflected in smoked glass.
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(256, 152);
      ctx.scale(side, 1);
      ctx.transform(1, -0.48, 0.17, 1, 0, 0);
      for (let x = 68; x < 280; x *= 1.57) {
        ctx.fillStyle = "rgba(217,246,255,0.34)";
        ctx.fillRect(x, 0, x * 0.46, x * 0.039);
        ctx.fillStyle = "rgba(173,212,237,0.09)";
        ctx.fillRect(x, -2, x * 0.46, x * 0.12);
        ctx.fillRect(x, x * 0.24, x * 0.058, 200);
      }
      ctx.restore();
    }
  });
}

function passengerWindow(day: boolean) {
  return painted(256, 128, ctx => {
    const sheen = ctx.createLinearGradient(0, 0, 0, 128);
    sheen.addColorStop(0, "#14232a");
    sheen.addColorStop(0.12, "#acb5af");
    sheen.addColorStop(0.35, day ? "#708da1" : "#44525d");
    sheen.addColorStop(1, "#101827");
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = "#fffbe2";
    ctx.fillRect(4, 11, 248, 7);
    for (const x of [25, 133, 213]) {
      ctx.fillStyle = "#abb4bd";
      ctx.fillRect(x, 0, 4, 128);
      ctx.fillStyle = "#1a2a38";
      ctx.fillRect(x + 4, 0, 3, 128);
    }
  });
}

function display({ line, station }: SubwayCourse) {
  return painted(512, 96, ctx => {
    ctx.fillStyle = "#070d11";
    ctx.fillRect(0, 0, 512, 96);
    ctx.fillStyle = LINE_COLORS[line % LINE_COLORS.length]!;
    ctx.beginPath();
    ctx.arc(52, 48, 39, 0, Math.PI * 2);
    ctx.fill();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = 'bold 65px "Pretendard Variable", sans-serif';
    ctx.fillStyle = "white";
    ctx.fillText(String(line + 1), 52, 51);
    ctx.shadowBlur = 6;
    ctx.shadowColor = "#ff9020";
    ctx.fillStyle = "#ffdb81";
    ctx.fillText(`${station}행`, 300, 50, 385);
  });
}

/** Loft rounded cross sections from the cab towards +Z. Each section's z is
 * measured at floor level. Front UVs read left to right looking towards +Z. */
type Ring = [z: number, width: number, low: number, high: number, radius: number, rake?: number];
function shell(...rings: Ring[]) {
  const positions: number[] = [], uv: number[] = [], indices: number[] = [];
  const segments = 5, count = 4 * (segments + 1);
  for (const [z, width, low, high, radius, rake = 0] of rings) {
    const start = positions.length / 3;
    for (let i = 0; i < count; i++) {
      const corner = Math.floor(i / (segments + 1));
      const a = (corner + i % (segments + 1) / segments) * Math.PI / 2;
      const x = (corner === 0 || corner === 3 ? 1 : -1) * (width / 2 - radius) + radius * Math.cos(a);
      const y = (corner < 2 ? high - radius : low + radius) + radius * Math.sin(a);
      positions.push(x, y, z + (y - FLOOR) * rake);
      uv.push(0.5 - x / width, (y - low) / (high - low));
      const next = (i + 1) % count;
      if (start) {
        const prev = start - count;
        indices.push(prev + i, prev + next, start + next, prev + i, start + next, start + i);
      } else if (i > 0 && next) indices.push(0, next, i);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** The front of the coupler is the train's stopping reference at z = 0.
 * Only the nose and the trackside (-X) flank are seen on the stop shot. */
export function buildTrain(course: SubwayCourse): Group {
  const train = new Group();
  const parts = new Map<Material, BufferGeometry[]>();
  const body = new MeshStandardMaterial({ map: steel(), metalness: 0.19, roughness: 0.34 });
  const trim = new MeshStandardMaterial({ color: 0xb6c3ca, metalness: 0.36, roughness: 0.27 });
  const rubber = new MeshStandardMaterial({ color: 0x101820 });
  const graphite = new MeshStandardMaterial({ color: 0x394854, metalness: 0.2 });
  const day = !course.route.underground && course.route.id !== "city";
  const glass = new MeshBasicMaterial({ map: passengerWindow(day) });
  const light = new MeshBasicMaterial({ color: 0xf5feff });
  const halo = new MeshBasicMaterial({
    transparent: true, blending: AdditiveBlending, depthWrite: false,
    map: painted(128, 128, ctx => {
      const glow = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      glow.addColorStop(0, "#e5ffff");
      glow.addColorStop(0.24, "#9fe5ff88");
      glow.addColorStop(1, "#72bcff00");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, 128, 128);
    }),
  });

  function add(material: Material, shape: BufferGeometry, x = 0, y = 0, z = 0) {
    shape.translate(x, y, z);
    if (material === body) {
      const p = shape.getAttribute("position"), uv = shape.getAttribute("uv");
      for (let i = 0; i < p.count; i++) uv.setY(i, (p.getY(i) - FLOOR) / (ROOF - FLOOR));
    }
    if (!parts.has(material)) parts.set(material, []);
    parts.get(material)!.push(shape);
  }
  function box(mat: Material, x: number, y: number, z: number, w: number, h: number, d: number) {
    add(mat, new BoxGeometry(w, h, d), x, y, z);
  }

  for (let car = 0; car < 3; car++) {
    const start = car * (CAR + GAP), middle = start + CAR / 2;
    const end: Ring = [start + CAR, 2.9, FLOOR, ROOF, 0.29];
    add(body, car === 0 ? shell(
      [0.12, 2.41, 1.31, 3.8, 0.4, RAKE], [0.16, 2.66, 1.23, 3.9, 0.37, 0.1],
      [0.34, 2.85, FLOOR, ROOF, 0.33, 0.065], [0.77, 2.9, FLOOR, ROOF, 0.29], end,
    ) : shell([start, 2.9, FLOOR, ROOF, 0.29], end));
    if (car) box(rubber, 0, 2.5, start - GAP / 2, 2.44, 2.49, GAP + 0.1);
    box(graphite, 0, 3.99, middle, 2.2, 0.16, CAR - 2.1);
    box(trim, 0, 4.08, middle, 2.24, 0.035, CAR - 2.15);
    box(rubber, 0, 0.86, middle, 2.5, 0.68, CAR - 0.9);
    // Wheel contact matches the two rail heads in track.ts.
    for (const dz of [1.8, 4, CAR - 4, CAR - 1.8]) {
      for (const x of [-0.75, 0.75]) {
        add(graphite, new CylinderGeometry(0.43, 0.43, 0.13, 12).rotateZ(Math.PI / 2), x, 0.166 + 0.43, start + dz);
      }
    }

    // Recessed door seams, window gaskets and lights above each seating bay.
    for (let bay = 0; bay < 4; bay++) {
      const z = start + 2.5 + bay * 5; // same centres as the platform's screen doors
      box(rubber, -1.447, 2.36, z, 0.035, 2.22, 1.53);
      for (const side of [-1, 1]) {
        box(body, -1.456, 2.37, z + side * 0.37, 0.03, 2.15, 0.71);
        const pane = z + side * 0.37;
        add(rubber, shell([-1.476, 0.56, 2.27, 3.31, 0.08]).rotateY(Math.PI / 2), 0, 0, pane);
        add(glass, shell([-1.48, 0.48, 2.31, 3.27, 0.05]).rotateY(Math.PI / 2), 0, 0, pane);
      }
      const width = bay === 3 ? 0.78 : 2.68, pane = z + (bay === 3 ? 1.42 : 2.5);
      add(rubber, shell([-1.455, width, 2.23, 3.35, 0.1]).rotateY(Math.PI / 2), 0, 0, pane);
      add(glass, shell([-1.46, width - 0.09, 2.28, 3.3, 0.07]).rotateY(Math.PI / 2), 0, 0, pane);
      box(trim, -1.455, 3.55, z, 0.025, 0.08, 1.76);
    }
    add(rubber, shell([-1.456, 0.93, 2.18, 3.36, 0.12]).rotateY(Math.PI / 2), 0, 0, start + 1.25);
    add(glass, shell([-1.46, 0.85, 2.23, 3.31, 0.09]).rotateY(Math.PI / 2), 0, 0, start + 1.25);
  }

  // Raked glass, inset destination display and two wipers.
  add(trim, shell([0.108, 2.38, 2.015, 3.765, 0.32, RAKE]));
  add(rubber, shell([0.098, 2.34, 2.04, 3.74, 0.31, RAKE]));
  add(new MeshBasicMaterial({ map: windshield(day) }), shell([0.089, 2.22, 2.16, 3.36, 0.16, RAKE]));
  add(new MeshBasicMaterial({ map: display(course) }), shell([0.08, 1.74, 3.38, 3.71, 0.06, RAKE]));
  add(graphite, shell([0.112, 1.09, 1.39, 1.78, 0.08, RAKE]));
  add(body, shell([0.106, 1.065, 1.4, 1.77, 0.075, RAKE]));
  for (const dir of [-1, 1]) {
    for (const [x, y, length, angle] of [[0.54, 2.26, 0.91, 0.15], [0.68, 2.19, 0.56, 0.37]]) {
      const arm = new BoxGeometry(length, 0.028, 0.024).rotateZ(-dir * angle).rotateX(Math.atan(RAKE));
      add(rubber, arm, dir * x, y, 0.052 + (y - FLOOR) * RAKE);
    }
    // Twin-projector lamp housings and low-intensity optical bloom.
    const x = dir * 0.91;
    add(trim, shell([0.103, 0.58, 1.48, 1.82, 0.13, RAKE]), x);
    add(rubber, shell([0.093, 0.54, 1.5, 1.8, 0.12, RAKE]), x);
    for (const dx of [-0.115, 0.115]) {
      add(trim, new CylinderGeometry(0.105, 0.105, 0.05, 16).rotateX(Math.PI / 2), x + dx, 1.65, 0.134);
      add(light, new CylinderGeometry(0.077, 0.077, 0.03, 16).rotateX(Math.PI / 2), x + dx, 1.65, 0.099);
    }
    add(halo, new PlaneGeometry(1.08, 0.86).rotateY(Math.PI), x, 1.65, 0.04);
    add(graphite, shell([0.092, 0.13, 1.61, 1.65, 0.017, RAKE]), 0.38 * dir);
    add(graphite, shell([0.18, 0.84, 0.52, 1.19, 0.12], [0.27, 0.96, 0.47, 1.21, 0.14],
      [0.78, 0.96, 0.47, 1.21, 0.14]), dir * 0.82);
    box(trim, dir * 0.82, 1.1, 0.16, 0.8, 0.042, 0.06);
    for (let i = 0; i < 4; i++) box(rubber, dir * 0.82, 0.68 + i * 0.09, 0.174, 0.72, 0.045, 0.05);
    add(trim, new CylinderGeometry(0.043, 0.043, 0.065, 12).rotateX(Math.PI / 2), dir * 0.12, 0.9, 0.035);
  }
  box(rubber, 0, 1.24, 0.32, 2.53, 0.14, 0.41);
  box(graphite, 0, 0.89, 0.25, 0.33, 0.27, 0.42);
  box(trim, 0, 0.89, 0.075, 0.49, 0.35, 0.08);
  box(rubber, 0, 0.89, 0.03, 0.43, 0.29, 0.04);
  box(graphite, 0, 0.89, 0.015625, 0.08, 0.22, 0.03125);

  // All geometry is static relative to the stopping point. One draw per finish.
  for (const [material, shapes] of parts) {
    train.add(new Mesh(shapes.length === 1 ? shapes[0] : mergeGeometries(shapes), material));
  }
  return train;
}
