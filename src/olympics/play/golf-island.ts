import {
  CanvasTexture, Color, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry,
  Shape, ShapeGeometry, SRGBColorSpace, Vector2, Float32BufferAttribute, BufferGeometry,
} from "three";
import { GREENWAY, landMargin, type GolfHole } from "../../../shared/olympics/golf";
import { contours } from "../../../shared/olympics/golf-contours";
import { makeDioramaScenery } from "./golf-scenery";
import { GREEN_SEGMENTS, greenBoundary, makeGreen } from "./golf-green";
import { colorsOf, paintCourse, TURF_PAD } from "./golf-turf";

function outline(hole: GolfHole) {
  const step = 4, border = 48;
  const cols = 1 + (GREENWAY.width + 2 * border) / step, rows = 1 + (GREENWAY.height + 2 * border) / step;
  const margins = Float32Array.from({ length: cols * rows }, (_, i) =>
    landMargin(hole, i % cols * step - border, Math.floor(i / cols) * step - border));
  return contours(margins, cols, -border, -border, step).map(path => path.map(p => new Vector2(p.x, p.y)));
}

/** Bevelled lip, a layer of cream sand, and two bands of earth underneath. */
function edgeMesh(path: Vector2[], turf: string, size: number) {
  const positions: number[] = [], indices: number[] = [], colors: number[] = [];
  const vertex = new Vector2(), color = new Color();
  const n = path.length;
  const levels: [number, number, string][] = [
    [0, 0, turf], [.9, -.8, "#6f9438"], [1, -2.6, "#567735"],
    [1.4, -3.3, "#fff1bf"], [1.4, -6.5, "#ffdc94"], [.9, -7.1, "#d29754"],
    [.9, -8, "#b57948"], [.3, -17, "#aa6a41"], [-1, -18.4, "#875234"],
  ];
  for (let i = 0; i < n; i++) {
    const a = path[(i + n - 1) % n]!, p = path[i]!, b = path[(i + 1) % n]!;
    vertex.subVectors(b, a).normalize();
    for (let j = 0; j < levels.length; j++) {
      const [radius, y, hex] = levels[j]!;
      positions.push(p.x + vertex.y * radius * size, y * size, p.y - vertex.x * radius * size);
      color.set(hex); colors.push(color.r, color.g, color.b);
      if (j === 0) continue;
      const k = i * levels.length + j, l = (i + 1) % n * levels.length + j;
      indices.push(k - 1, l - 1, k, k, l - 1, l);
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geo.setIndex(indices); geo.computeVertexNormals();
  return new Mesh(geo, new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness: 1 }));
}

function castShadow(paths: Vector2[][], size: number) {
  const canvas = document.createElement("canvas");
  const w = GREENWAY.width + 256, h = GREENWAY.height + 256;
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.translate(128, 128);
  ctx.fillStyle = ctx.shadowColor = "#152d16"; ctx.shadowBlur = 14 * size;
  for (const path of paths) {
    ctx.beginPath();
    for (const p of path) ctx.lineTo(p.x, p.y);
    ctx.closePath(); ctx.fill();
  }
  const map = new CanvasTexture(canvas); map.colorSpace = SRGBColorSpace;
  const mesh = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ transparent: true, map, opacity: .56, depthWrite: false }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(GREENWAY.width / 2 + 7 * size, -22 * size, GREENWAY.height / 2 + 4 * size);
  return mesh;
}

export function makeIsland(hole: GolfHole) {
  const group = new Group(), paths = outline(hole);
  const map = new CanvasTexture(paintCourse(hole));
  map.colorSpace = SRGBColorSpace; map.anisotropy = 4;
  const top = new MeshBasicMaterial({ map, side: DoubleSide }), size = .95 + (hole.par - 3) * .25;
  for (const path of paths) {
    const shape = new Shape(path);
    if (path === paths[0]) shape.holes.push(greenBoundary(hole));
    const geo = new ShapeGeometry(shape, GREEN_SEGMENTS), { position, uv } = geo.attributes;
    for (let i = 0; i < position!.count; i++) {
      uv!.setXY(i, (position!.getX(i) + TURF_PAD) / (GREENWAY.width + 2 * TURF_PAD),
        1 - (position!.getY(i) + TURF_PAD) / (GREENWAY.height + 2 * TURF_PAD));
    }
    geo.rotateX(Math.PI / 2);
    group.add(new Mesh(geo, top));
    group.add(edgeMesh(path, colorsOf(hole).rough, size));
  }
  group.add(makeGreen(hole), castShadow(paths, size));
  const scenery = makeDioramaScenery(hole, (x, z, inset) => landMargin(hole, x, z) >= inset);
  group.add(scenery);
  return { group, scenery, boundary: paths.flat() };
}
