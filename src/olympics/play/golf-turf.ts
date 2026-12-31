import { GREENWAY, type GolfHole, type Spot } from "../../../shared/olympics/golf";
import { hazardPaths } from "../../../shared/olympics/golf-hazards";
import { randomOf } from "../../../shared/olympics/math";

const PALETTES = {
  meadow:  { rough: "#829a42", edge: "#465b28", grass: "#aed965", cut: "#83b548", fringe: "#628734", sky: "#76caff" },
  coast:   { rough: "#699952", edge: "#365e36", grass: "#a9dd6c", cut: "#76ba54", fringe: "#568b42", sky: "#69cfff" },
  blossom: { rough: "#87a451", edge: "#485e2d", grass: "#bade74", cut: "#8abe52", fringe: "#6c923f", sky: "#9dd3ff" },
  autumn:  { rough: "#a19f45", edge: "#655d28", grass: "#c8dc68", cut: "#9db346", fringe: "#838a35", sky: "#ffca99" },
};
export const colorsOf = (hole: GolfHole) => PALETTES[hole.theme];
export const TURF_PAD = 24;

/** Run the mower past both ends of the fairway. The controls follow the
 * doglegs, with a slight lateral sway even along the straight stretches. */
function mowingBands(hole: GolfHole) {
  const points: Spot[] = [];
  const path = hole.path;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!, b = path[i]!, dx = b.x - a.x, dy = b.y - a.y;
    const steps = Math.ceil(Math.hypot(dx, dy) / 40);
    const start = i === 1 ? -2 : 0, end = i === path.length - 1 ? steps + 3 : steps;
    for (let step = start; step < end; step++) {
      points.push({ x: a.x + dx * step / steps, y: a.y + dy * step / steps });
    }
  }
  const guides = points.map(({ x, y }, i) => {
    const before = points[i - 1] ?? points[i]!, after = points[i + 1] ?? points[i]!;
    const dx = after.x - before.x, dy = after.y - before.y;
    const scale = hole.width / 7 / Math.hypot(dx, dy);
    const sway = 2.8 * Math.sin(y / 23 + hole.id);
    return (lane: number) => ({ x: x + sway - dy * scale * lane, y: y + dx * scale * lane });
  });
  const bands = new Path2D();
  for (let lane = -4; lane <= 4; lane += 2) {
    const side = guides.map(at => at(lane - .44));
    const back = guides.map(at => at(lane + .44)).reverse();
    bands.moveTo(side[0]!.x, side[0]!.y);
    for (const edge of [side, back]) {
      bands.lineTo(edge[0]!.x, edge[0]!.y);
      for (let i = 1; i < edge.length; i++) {
        const a = edge[i - 1]!, b = edge[i]!;
        bands.quadraticCurveTo(a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2);
      }
      const end = edge[edge.length - 1]!;
      bands.lineTo(end.x, end.y);
    }
    bands.closePath();
  }
  return bands;
}

/** Paint once per hole in world metres, in the same priority order as lieAt. */
export function paintCourse(hole: GolfHole) {
  const { width, height } = GREENWAY;
  const surface = document.createElement("canvas");
  const density = 4;
  surface.width = (width + TURF_PAD * 2) * density; surface.height = (height + TURF_PAD * 2) * density;
  const ctx = surface.getContext("2d")!;
  ctx.scale(density, density);
  ctx.translate(TURF_PAD, TURF_PAD);
  ctx.lineCap = ctx.lineJoin = "round";
  const random = randomOf(hole.id * 917);
  const palette = colorsOf(hole);
  function spot(x: number, y: number, rx: number, ry: number, color: string, angle = 0) {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2); ctx.fill();
  }

  ctx.fillStyle = palette.rough;
  ctx.fillRect(-TURF_PAD, -TURF_PAD, width + TURF_PAD * 2, height + TURF_PAD * 2);
  // Broken groups of leaves and sunlit spots in the longer grass.
  for (let i = 0; i < 60; i++) {
    spot(random() * width, random() * height, 15 + random() * 48, 8 + random() * 26,
      random() < .5 ? "#405a2417" : "#dfea6918", random() * Math.PI);
  }
  for (let i = 0; i < 520; i++) {
    const x = random() * width, y = random() * height, r = 1.4 + random() * 3.6;
    if (random() < .65) {
      const color = random() < .5 ? "#3a582658" : "#dce86675";
      spot(x, y, r, .56 * r, color);
      spot(x - 1.2 * r, y + .72 * r, .48 * r, .28 * r, color);
    } else {
      spot(x + .6, y + .5, r, r * .6, "#293f1d59");
      for (let j = 0; j < 5; j++) {
        const a = j * Math.PI * .4 + x, len = (.4 + random() * .38) * r;
        spot(x + Math.cos(a) * len, y + Math.sin(a) * len, len, len * .36,
          j % 2 ? "#38622b" : "#548038", a);
      }
    }
  }

  const ribbon = new Path2D();
  hole.path.forEach(({ x, y }, i) => i ? ribbon.lineTo(x, y) : ribbon.moveTo(x, y));
  function strip(extra: number, color: string) {
    ctx.lineWidth = hole.width + extra;
    ctx.strokeStyle = color; ctx.stroke(ribbon);
  }
  strip(13, "#38522526"); strip(9, palette.fringe); strip(4, palette.edge);
  strip(0, palette.grass);
  // Clip only the pattern. The actual lie boundary stays on the rounded polyline.
  ctx.save(); ctx.clip(mowingBands(hole)); strip(0, palette.cut); ctx.restore();
  strip(-9, "#fff9b51c");

  function pool(kind: "sand" | "water") {
    const water = kind === "water", paths = hazardPaths(hole, kind);
    const bank = new Path2D();
    for (const loop of paths) {
      bank.moveTo(loop[0]!.x, loop[0]!.y);
      for (const point of loop) bank.lineTo(point.x, point.y);
      bank.closePath();
    }
    ctx.save(); ctx.clip(bank, "evenodd");
    const silt = ctx.createLinearGradient(0, hole.cup.y - 30, 0, hole.tee.y);
    silt.addColorStop(0, water ? "#158fce" : "#ffdea0");
    silt.addColorStop(1, water ? "#27bee8" : "#ffeabb");
    ctx.fillStyle = silt; ctx.fill(bank, "evenodd");
    // Successive inset strokes give the inlet a shallow shelf and the trap
    // a steep shaded face. The outside contour is the actual scoring edge.
    function shore(thickness: number, color: string, drop = 0) {
      ctx.save(); ctx.translate(0, drop); ctx.strokeStyle = color;
      ctx.lineWidth = thickness * 2; ctx.stroke(bank); ctx.restore();
    }
    if (water) {
      shore(10, "#33d8ed40", 3); shore(6.6, "#3fdded66", 2.1);
      shore(3.5, "#62e1e7", 1.6); shore(2.1, "#278c9c", 1.2);
      shore(1.35, "#567236", .5); shore(.58, "#486532");
    } else {
      shore(4, "#eabe75a8", 1.8); shore(2.9, "#ffeeb4", 1.3);
      shore(1.45, "#bc8741", 1.2); shore(.6, "#795832", .48);
    }
    for (const { x, y, rx, ry } of hole[kind]) {
      const count = water ? rx * ry / 146 : rx * ry / 38;
      for (let i = 0; i < count; i++) {
        const px = x + rx * (random() * 2 - 1), py = y + ry * (random() * 2 - 1);
        if (water) {
          const size = 1.2 + random() * 3.1;
          spot(px, py, size, .38, "#e2ffff93");
          spot(px - size * .7, py + 1.5, size * .45, .3, "#bafeffb3");
        } else {
          spot(px, py, .58, .36, "#a2662560");
          spot(px + 1.4, py - .65, .5, .32, "#c0823660");
        }
      }
    }
    ctx.restore();
    if (!water) return;
    // Occasional grass tufts and flat stones break up long banks.
    for (const loop of paths) {
      for (let i = 8; i < loop.length; i += 31 + Math.floor(random() * 33)) {
        const { x, y } = loop[i]!;
        spot(x + 1, y + 1, 3.7, 1.7, "#274b34a6", .15);
        spot(x - .65, y, 1.65, 1.15, "#9a956c", -.3);
        spot(x - .98, y - .43, 1.16, .62, "#e3dba8", -.3);
        for (let k = -1; k <= 1; k++) {
          const h = 1.7 + random() * 1.1;
          spot(x + 1.6 + k * 1.15, y - h * .55, .84, h, k ? "#457830" : "#83ad45", k * .58);
        }
      }
    }
  }
  pool("sand");
  pool("water");

  const { x, y } = hole.tee;
  ctx.fillStyle = "#62923b"; ctx.beginPath(); ctx.roundRect(x - 14, y - 7, 28, 14, 4); ctx.fill();
  ctx.fillStyle = "#c8e77f"; ctx.beginPath(); ctx.roundRect(x - 13, y - 6, 26, 11.5, 3.2); ctx.fill();
  return surface;
}
