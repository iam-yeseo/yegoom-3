import {
  BoxGeometry, CanvasTexture, Color, Group, InstancedMesh, Matrix4, Mesh, MeshLambertMaterial,
  PlaneGeometry, RepeatWrapping, SRGBColorSpace, Vector3, type Material, type BufferGeometry,
} from "three";
import { SUBWAY_WORLD, type SubwayCourse } from "../../shared/subway-engine";

export type Point = [number, number, number];
// Canvas textures don't inherit the typeface of the play screen.
export const signFont = (size: number) => `800 ${size}px ${getComputedStyle(document.documentElement).fontFamily}`;
export type Surface = number | Material;
type Instance = { transform: Matrix4; color?: number };

export function randomSequence(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function painted(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (ctx) draw(ctx);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  map.wrapS = map.wrapT = RepeatWrapping;
  return map;
}

/** All positions in metres. The front travels along -Z, with the platform on
 * its right. Batch the static structures by shape and finish, including beams
 * with different lengths, angles and paint colours. */
export class Scenery {
  readonly root = new Group();
  readonly start = 100;
  readonly mark: number;
  readonly end: number;
  readonly entry: number;
  readonly exit: number;
  readonly length: number;
  readonly center: number;
  private boxShape = new BoxGeometry();
  private paint = new MeshLambertMaterial();
  private batches = new Map<Material, Map<BufferGeometry, Instance[]>>();

  constructor(readonly course: SubwayCourse, readonly redraw: () => void) {
    this.mark = -course.distance;
    this.end = this.mark - 345;
    this.entry = this.mark + SUBWAY_WORLD.platformBefore;
    this.exit = this.mark - SUBWAY_WORLD.platformPast;
    this.length = this.start - this.end;
    this.center = (this.start + this.end) / 2;
  }

  /** Paint a usable base immediately. Blend in the downloaded material only
   * when decoded. A missing image never interrupts the simulation. */
  finish(name: string, width: number, height: number, base: string,
         paint: (ctx: CanvasRenderingContext2D, image?: HTMLImageElement) => void) {
    const render = (ctx: CanvasRenderingContext2D, image?: HTMLImageElement) => {
      ctx.save();
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, width, height);
      paint(ctx, image);
      ctx.restore();
    };
    const map = painted(width, height, render);
    const image = new Image();
    image.onload = () => {
      const ctx = (map.image as HTMLCanvasElement).getContext("2d");
      if (ctx) render(ctx, image);
      map.needsUpdate = true;
      this.redraw();
    };
    image.src = `/subway/world/${name}.webp`;
    map.addEventListener("dispose", () => { image.onload = null; });
    return map;
  }

  panel(surface: Material, x: number, y: number, z: number, w: number, h: number, yaw = 0, pitch = 0) {
    const mesh = new Mesh(new PlaneGeometry(w, h, Math.ceil(w / 16), Math.ceil(h / 16)), surface);
    mesh.position.set(x, y, z);
    mesh.rotation.set(pitch, yaw, 0, "YXZ");
    this.root.add(mesh);
    return mesh;
  }

  instance(shape: BufferGeometry, surface: Surface, transform: Matrix4) {
    const mat = typeof surface === "number" ? this.paint : surface;
    if (!this.batches.has(mat)) this.batches.set(mat, new Map());
    const group = this.batches.get(mat)!;
    if (!group.has(shape)) group.set(shape, []);
    group.get(shape)!.push({ transform, color: typeof surface === "number" ? surface : undefined });
  }

  box(surface: Surface, x: number, y: number, z: number, w: number, h: number, d: number) {
    // Long, almost edge-on triangles can bleed through the front of the
    // train on low precision depth buffers. Subdivide without extra draws.
    const count = Math.ceil(d / 16), depth = d / count;
    for (let i = 0; i < count; i++) {
      const center = z + (i + 0.5) * depth - d / 2;
      this.instance(this.boxShape, surface, new Matrix4().makeScale(w, h, depth).setPosition(x, y, center));
    }
  }

  beam(surface: Surface, from: Point, to: Point, width: number, height = width) {
    const a = new Vector3(...from), b = new Vector3(...to);
    const up = a.x === b.x && a.z === b.z ? new Vector3(0, 0, 1) : new Vector3(0, 1, 0);
    const rotation = new Matrix4().lookAt(a, b, up);
    rotation.scale(new Vector3(width, height, a.distanceTo(b)));
    this.instance(this.boxShape, surface, rotation.setPosition(a.lerp(b, 0.5)));
  }

  flush() {
    const color = new Color();
    for (const [material, group] of this.batches) {
      for (const [shape, items] of group) {
        // Keep dense batches local. The camera can then cull whole sections
        // behind the driver or beyond the fog instead of drawing a kilometre
        // of tunnel ribs and cable clamps on every frame.
        const sections = new Map<number, Instance[]>();
        for (const item of items) {
          const section = items.length > 128 ? Math.floor(item.transform.elements[14] / 96) : 0;
          if (!sections.has(section)) sections.set(section, []);
          sections.get(section)!.push(item);
        }
        for (const batch of sections.values()) {
          const mesh = new InstancedMesh(shape, material, batch.length);
          batch.forEach(({ transform, color: tint }, i) => {
            mesh.setMatrixAt(i, transform);
            if (tint !== undefined) mesh.setColorAt(i, color.set(tint));
          });
          this.root.add(mesh);
        }
      }
    }
    this.batches.clear();
  }
}
