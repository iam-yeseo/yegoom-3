import {
  BoxGeometry, CanvasTexture, ClampToEdgeWrapping, Color, DoubleSide, FogExp2, Group, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh,
  MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, RepeatWrapping, Scene, SRGBColorSpace, SphereGeometry, Texture, TextureLoader, Vector2, Vector3,
  WebGLRenderer, type Material,
} from "three";
import { SUBWAY_WORLD, type SubwayCourse } from "../../shared/subway-engine";
import { SUBWAY_ART } from "./art";

// The world in metres. The train runs toward −Z: its front at position x (m
// from the start) is at z = −x, and the stop mark at z = −course.distance.
// Everything is unlit (plain colours and drawn textures); the fog alone makes
// the tunnel dark ahead and lets the lit station appear out of it.

/** Logical stage size; the canvas keeps this shape. */
export const STAGE = { width: 360, height: 540 } as const;
export const LINE_COLORS = ["#4f8fd6", "#3aa76d", "#f08a3c", "#8b6fd1", "#e0644e", "#c9a227"] as const;
const FONT = '"TmoneyRoundWind", "Pretendard Variable", Pretendard, system-ui, sans-serif';
const TUNNEL = { half: 2.7, height: 5, behind: 140, beyond: 260 } as const;
const PLATFORM = { edge: 1.72, top: 1.15, width: 5, ceiling: 4.4 } as const;
const TRAIN = { half: 1.45, floor: 1.2, roof: 3.95, car: 19.5, gap: 0.5, cars: 3 } as const;
/** Driver's eye: left of centre, this far behind the front of the train. */
const EYE = { x: -0.45, y: 2.75, back: 1.2 } as const;
const FOG = 0x05060a;

/** True when this device can draw the scene at all (checked before a run starts). */
export function webglAvailable(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return !!(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
  } catch { return false; }
}

/** A fixed sequence for speckles, so every device draws the same textures. */
function speckle(seed: number) {
  let state = seed >>> 0;
  return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
}
function drawn(width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (ctx) paint(ctx);
  return canvas;
}

export class SubwayScene {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(66, STAGE.width / STAGE.height, 0.1, 700);
  private train = new Group();
  private disposables: { dispose(): void }[] = [];
  private disposed = false;
  /** A drawing arrived after a frame was painted: paint again (a standing train does not animate). */
  onPicture: (() => void) | null = null;
  private mark: number;
  private line: Color;
  private look = new Vector3();

  constructor(private canvas: HTMLCanvasElement, private course: SubwayCourse) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.setClearColor(FOG);
    this.scene.fog = new FogExp2(FOG, 0.0075);
    this.mark = -course.distance;
    this.line = new Color(LINE_COLORS[course.line % LINE_COLORS.length]!);
    this.buildTunnel();
    this.buildStation();
    this.buildMarkers();
    this.buildTrain();
    this.resize();
  }

  /** Matches the drawing buffer to the canvas' size on screen; true when it changed. */
  resize(): boolean {
    const width = Math.max(1, this.canvas.clientWidth), height = Math.max(1, this.canvas.clientHeight);
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const size = this.renderer.getSize(new Vector2());
    if (size.x === width && size.y === height && this.renderer.getPixelRatio() === ratio) return false;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    return true;
  }

  /** The driver's view with the train's front at `x`. `brake` (m/s²) dips the
   * nose a little and `sway` (0–1) adds a slow, slight rocking: enough to feel
   * the train move, never enough to make the stop mark hard to read. */
  drawCab(x: number, brake: number, sway: number) {
    this.train.visible = false;
    const rock = Math.sin(x * 0.22) * 0.004 * sway, bob = Math.sin(x * 0.5) * 0.0025 * sway;
    this.camera.fov = 66;
    this.camera.position.set(EYE.x + rock, EYE.y + bob, -x + EYE.back);
    this.camera.rotation.set(-0.05 - brake * 0.006, 0, rock * 0.25);
    this.camera.updateProjectionMatrix();
    this.renderer.render(this.scene, this.camera);
  }

  /** The stopped train from the track side, swinging in over `progress` 0–1,
   * so the front and the stop line are seen together. */
  drawStop(x: number, progress: number) {
    const ease = 1 - (1 - progress) * (1 - progress) * (1 - progress);
    this.train.visible = true;
    this.train.position.z = -x;
    this.camera.fov = 52;
    // From up by the wall ahead of the train, looking back at its front. The
    // view leans toward the mark while it is near enough to share the frame.
    const error = Math.max(-7, Math.min(3, x - this.course.distance));
    const aim = -x + error / 2, back = 9 + Math.max(0, -error) * 0.7;
    this.camera.position.set(-2.3 + ease * 0.15, 5.2 - ease * 1.9, aim - back - (1 - ease) * 6);
    this.look.set(0.25, 1.7, aim + 1.5);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.look);
    this.camera.updateProjectionMatrix();
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.disposed = true;
    for (const item of this.disposables) item.dispose();
    this.renderer.dispose();
  }

  // ── Building blocks ─────────────────────────────────────────────────────
  private keep<T extends { dispose(): void }>(item: T): T { this.disposables.push(item); return item; }
  private flat(color: number | Color, options: { map?: Texture; opacity?: number; fog?: boolean; side?: typeof DoubleSide; cutout?: boolean } = {}): MeshBasicMaterial {
    const material = this.keep(new MeshBasicMaterial({ color, map: options.map ?? null, fog: options.fog ?? true }));
    if (options.side !== undefined) material.side = options.side;
    if (options.opacity !== undefined) { material.transparent = true; material.opacity = options.opacity; material.depthWrite = false; }
    // A drawn shape on a clear background (a diamond sign).
    if (options.cutout) material.alphaTest = 0.5;
    return material;
  }
  private texture(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1): CanvasTexture {
    const texture = this.keep(new CanvasTexture(canvas));
    texture.colorSpace = SRGBColorSpace;
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.repeat.set(repeatX, repeatY);
    texture.minFilter = LinearMipmapLinearFilter; texture.magFilter = LinearFilter;
    texture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    return texture;
  }
  /** A surface showing a drawing from public/subway. Until it has loaded, and
   * if it never does, the surface is plainly `fallback`. */
  private pictured(path: string, fallback: number | Color): MeshBasicMaterial {
    const material = this.flat(fallback);
    const texture = this.keep(new TextureLoader().load(path, loaded => {
      if (this.disposed) return;
      loaded.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
      material.map = loaded; material.color.set(0xffffff); material.needsUpdate = true;
      this.onPicture?.();
    }));
    texture.colorSpace = SRGBColorSpace;
    return material;
  }
  private box(width: number, height: number, depth: number, material: Material, x: number, y: number, z: number, parent: Group | Scene = this.scene): Mesh {
    const mesh = new Mesh(this.keep(new BoxGeometry(width, height, depth)), material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }
  /** A flat panel `width` × `height` centred at (x, y, z), turned by `turn` about Y (0 faces +Z). */
  private panel(width: number, height: number, material: Material, x: number, y: number, z: number, turn = 0, parent: Group | Scene = this.scene): Mesh {
    const mesh = new Mesh(this.keep(new PlaneGeometry(width, height)), material);
    mesh.position.set(x, y, z);
    mesh.rotation.y = turn;
    parent.add(mesh);
    return mesh;
  }
  /** A horizontal slab `width` (X) × `length` (Z) at height y; `up` picks which way it faces. */
  private slab(width: number, length: number, material: Material, x: number, y: number, z: number, up = true): Mesh {
    const mesh = new Mesh(this.keep(new PlaneGeometry(width, length)), material);
    mesh.position.set(x, y, z);
    mesh.rotation.x = up ? -Math.PI / 2 : Math.PI / 2;
    this.scene.add(mesh);
    return mesh;
  }
  /** Many copies of one small box. */
  private copies(width: number, height: number, depth: number, material: Material, places: [number, number, number][], parent: Group | Scene = this.scene) {
    if (!places.length) return;
    const mesh = new InstancedMesh(this.keep(new BoxGeometry(width, height, depth)), material, places.length);
    const matrix = new Matrix4();
    places.forEach(([x, y, z], index) => mesh.setMatrixAt(index, matrix.makeTranslation(x, y, z)));
    mesh.frustumCulled = false;
    parent.add(mesh);
  }

  private get stationNear() { return this.mark + SUBWAY_WORLD.platformBefore; }
  private get stationFar() { return this.mark - SUBWAY_WORLD.platformPast; }

  private buildTunnel() {
    const start = TUNNEL.behind, end = this.mark - TUNNEL.beyond, length = start - end, middle = (start + end) / 2;
    const random = speckle(7);
    const floor = this.texture(drawn(256, 256, ctx => {
      ctx.fillStyle = "#24262b"; ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 900; i++) { ctx.fillStyle = `rgba(${150 + random() * 80}, ${150 + random() * 70}, ${150 + random() * 60}, ${0.05 + random() * 0.12})`; ctx.fillRect(random() * 256, random() * 256, 2 + random() * 3, 2 + random() * 3); }
      // Two sleepers per tile, wider than the rails.
      ctx.fillStyle = "#5d5a56";
      for (const y of [28, 156]) ctx.fillRect(58, y, 140, 44);
      ctx.fillStyle = "rgba(0, 0, 0, 0.25)";
      for (const y of [28, 156]) ctx.fillRect(58, y + 38, 140, 6);
    }), 1, length / 1.25);
    this.slab(TUNNEL.half * 2, length, this.flat(0xffffff, { map: floor }), 0, 0, middle);
    const wall = (flip: boolean) => this.texture(drawn(256, 256, ctx => {
      ctx.fillStyle = "#2a2d33"; ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 500; i++) { ctx.fillStyle = `rgba(255, 255, 255, ${random() * 0.05})`; ctx.fillRect(random() * 256, random() * 256, 3 + random() * 8, 2 + random() * 3); }
      // Panel seam, a cable tray and two cables.
      ctx.fillStyle = "#1a1c20"; ctx.fillRect(flip ? 250 : 0, 0, 6, 256);
      ctx.fillStyle = "#3b4048"; ctx.fillRect(0, 96, 256, 10);
      ctx.fillStyle = "#15171a"; ctx.fillRect(0, 150, 256, 4); ctx.fillRect(0, 164, 256, 3);
      ctx.fillStyle = "#4a4338"; ctx.fillRect(0, 232, 256, 24);
    }), length / 5, 1);
    this.panel(length, TUNNEL.height, this.flat(0xffffff, { map: wall(false) }), -TUNNEL.half, TUNNEL.height / 2, middle, Math.PI / 2);
    // The right wall opens for the platform.
    const rightMap = wall(true);
    for (const [from, to] of [[start, this.stationNear], [this.stationFar, end]] as const) {
      const map = this.keep(rightMap.clone()); map.repeat.set((from - to) / 5, 1); map.needsUpdate = true;
      this.panel(from - to, TUNNEL.height, this.flat(0xffffff, { map }), TUNNEL.half, TUNNEL.height / 2, (from + to) / 2, -Math.PI / 2);
    }
    const ceiling = this.texture(drawn(64, 256, ctx => {
      ctx.fillStyle = "#1c1e22"; ctx.fillRect(0, 0, 64, 256);
      ctx.fillStyle = "#2a2d33"; ctx.fillRect(0, 0, 64, 12);
    }), 1, length / 5);
    this.slab(TUNNEL.half * 2, length, this.flat(0xffffff, { map: ceiling }), 0, TUNNEL.height, middle, false);
    // The overhead conductor rail and its hangers.
    this.box(0.06, 0.1, length, this.flat(0x3d4148), 0, TUNNEL.height - 0.55, middle);
    const hangers: [number, number, number][] = [];
    for (let z = start; z > end; z -= 10) hangers.push([0, TUNNEL.height - 0.25, z]);
    this.copies(0.06, 0.5, 0.06, this.flat(0x4a4e55), hangers);
    const rail = this.flat(0x9aa3ad);
    for (const x of [-0.72, 0.72]) this.box(0.07, 0.17, length, rail, x, 0.085, middle);
    // Wall lamps rush past and give the speed away.
    const lamps: [number, number, number][] = [];
    for (let z = start - 5; z > end; z -= 12.5) {
      lamps.push([-TUNNEL.half + 0.06, 3.5, z]);
      if (z > this.stationNear || z < this.stationFar) lamps.push([TUNNEL.half - 0.06, 3.5, z - 6.25]);
    }
    this.copies(0.08, 0.14, 0.9, this.flat(0xfff1c9), lamps);
    // A red signal waits beyond the station.
    const signal = new Mesh(this.keep(new SphereGeometry(0.16, 12, 8)), this.flat(0xff4a3d, { fog: false }));
    signal.position.set(-TUNNEL.half + 0.4, 3.1, this.mark - 80);
    this.scene.add(signal);
    this.box(0.5, 1.3, 0.3, this.flat(0x111215), -TUNNEL.half + 0.4, 3.3, this.mark - 80.2);
  }

  private buildStation() {
    const near = this.stationNear, far = this.stationFar, length = near - far, middle = (near + far) / 2;
    const { edge, top, width, ceiling } = PLATFORM;
    const back = edge + width, centre = edge + width / 2;
    const line = `#${this.line.getHexString()}`;
    const tiles = (base: string, band: boolean) => drawn(256, 256, ctx => {
      ctx.fillStyle = base; ctx.fillRect(0, 0, 256, 256);
      ctx.strokeStyle = "rgba(90, 80, 70, 0.16)"; ctx.lineWidth = 2;
      for (let i = 0; i <= 256; i += 32) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke(); }
      if (band) { ctx.fillStyle = line; ctx.fillRect(0, 150, 256, 20); }
    });
    // The platform: its body, a tiled top and the yellow strip along the edge.
    this.box(width, top, length, this.flat(0xb9b2aa), centre, top / 2, middle);
    this.slab(width, length, this.flat(0xffffff, { map: this.texture(tiles("#e9e3db", false), width / 2, length / 2) }), centre, top + 0.005, middle);
    this.box(0.4, 0.02, length, this.flat(0xf2c744), edge + 0.75, top + 0.015, middle);
    // Back wall, end walls and the ceiling with its light strips.
    this.panel(length, ceiling - top, this.flat(0xffffff, { map: this.texture(tiles("#f3eee7", true), length / 4, 1) }), back, (ceiling + top) / 2, middle, -Math.PI / 2);
    const endWall = this.flat(0xd9d2c8, { side: DoubleSide });
    for (const z of [near, far]) this.panel(back - TUNNEL.half, TUNNEL.height, endWall, (back + TUNNEL.half) / 2, TUNNEL.height / 2, z);
    this.slab(back - TUNNEL.half, length, this.flat(0xe6e0d8), (back + TUNNEL.half) / 2, ceiling, middle, false);
    // The step between the platform's ceiling and the higher one over the track.
    this.panel(length, TUNNEL.height - ceiling, this.flat(0xd9d2c8), TUNNEL.half, (TUNNEL.height + ceiling) / 2, middle, -Math.PI / 2);
    const strip = this.flat(0xffffff, { fog: false });
    for (const x of [edge + 1.2, edge + 3.6]) this.box(0.22, 0.05, length - 2, strip, x, ceiling - 0.04, middle);
    const pillars: [number, number, number][] = [];
    for (let z = near - 10; z > far; z -= 20) pillars.push([edge + 2.9, (ceiling + top) / 2, z]);
    this.copies(0.5, ceiling - top, 0.5, this.flat(0xcbc3b8), pillars);
    // Screen doors: posts, glass and a header in the line's colour.
    const posts: [number, number, number][] = [];
    for (let z = near - 0.1; z > far; z -= 2.5) posts.push([edge + 0.06, top + 1.15, z]);
    this.copies(0.12, 2.3, 0.16, this.flat(0xd8dde2), posts);
    this.panel(length, 2.3, this.flat(0xbfe6f2, { opacity: 0.16, side: DoubleSide }), edge + 0.06, top + 1.15, middle, -Math.PI / 2);
    this.box(0.3, 0.42, length, this.flat(this.line), edge + 0.08, top + 2.51, middle);
    // The wall across the track: light tiles, lit panels for adverts and the station's name.
    this.panel(length, TUNNEL.height, this.flat(0xffffff, { map: this.texture(tiles("#ece6dd", true), length / 4, 1) }), -TUNNEL.half + 0.02, TUNNEL.height / 2, middle, Math.PI / 2);
    const name = this.flat(0xffffff, { map: this.sign() });
    const blank = this.flat(0xfbf8f2);
    let slot = 0;
    for (let z = near - 12; z > far + 6; z -= 16, slot++) {
      if (slot % 2) { this.panel(3.6, 0.9, name, -TUNNEL.half + 0.05, 2.9, z, Math.PI / 2); continue; }
      const art = SUBWAY_ART.ads[(slot / 2) % SUBWAY_ART.ads.length];
      this.box(0.06, 2.1, 4.1, this.flat(0x3a3d44), -TUNNEL.half + 0.04, 2.5, z);
      this.panel(3.9, 1.9, art ? this.pictured(art, 0xfbf8f2) : blank, -TUNNEL.half + 0.08, 2.5, z, Math.PI / 2);
    }
    for (let z = near - 20; z > far + 6; z -= 40) this.panel(3.6, 0.9, name, back - 0.03, 3.1, z, -Math.PI / 2);
  }

  /** The station's name board: a white plate with the line's colour and the name. */
  private sign(): CanvasTexture {
    const line = `#${this.line.getHexString()}`, station = `${this.course.station}역`;
    const texture = this.texture(drawn(512, 128, ctx => {
      ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, 512, 128);
      ctx.fillStyle = line; ctx.fillRect(0, 0, 512, 16); ctx.fillRect(0, 112, 512, 16);
      ctx.beginPath(); ctx.arc(60, 64, 30, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#ffffff"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.font = `800 34px ${FONT}`; ctx.fillText(String(this.course.line + 1), 60, 66);
      ctx.fillStyle = "#2c2730";
      let size = 56;
      do { ctx.font = `800 ${size}px ${FONT}`; size -= 4; } while (ctx.measureText(station).width > 380 && size > 20);
      ctx.fillText(station, 300, 66);
    }));
    texture.wrapS = texture.wrapT = ClampToEdgeWrapping;
    return texture;
  }

  private buildMarkers() {
    const mark = this.mark;
    // The stop line across the track and a striped post on each side of it.
    this.box(2.4, 0.03, 0.14, this.flat(0xffe14d, { fog: false }), 0, 0.02, mark);
    const stripes = this.texture(drawn(32, 128, ctx => {
      for (let i = 0; i < 8; i++) { ctx.fillStyle = i % 2 ? "#1c1c1f" : "#ffd23d"; ctx.fillRect(0, i * 16, 32, 16); }
    }));
    for (const x of [-1.55, 1.5]) this.box(0.1, 1.1, 0.1, this.flat(0xffffff, { map: stripes, fog: false }), x, 0.55, mark);
    // A sign facing the driver, with a plain back for the view from beyond it.
    const board = (text: string, fill: string, ink: string) => this.texture(drawn(128, 128, ctx => {
      ctx.clearRect(0, 0, 128, 128);
      ctx.translate(64, 64); ctx.rotate(Math.PI / 4);
      ctx.fillStyle = ink; ctx.fillRect(-44, -44, 88, 88);
      ctx.fillStyle = fill; ctx.fillRect(-37, -37, 74, 74);
      ctx.rotate(-Math.PI / 4);
      ctx.fillStyle = ink; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.font = `800 ${text.length > 2 ? 30 : 36}px ${FONT}`; ctx.fillText(text, 0, 3);
    }));
    this.panel(1.1, 1.1, this.flat(0xffffff, { map: board("정지", "#ffd23d", "#1c1c1f"), cutout: true, fog: false }), -TUNNEL.half + 0.7, 2.2, mark);
    this.panel(1.1, 1.1, this.flat(0xffffff, { map: board("", "#7d8087", "#55585e"), cutout: true }), -TUNNEL.half + 0.7, 2.2, mark - 0.01, Math.PI);
    this.box(0.06, 0.06, 0.7, this.flat(0x55585e), -TUNNEL.half + 0.35, 2.2, mark - 0.02).rotation.y = Math.PI / 2;
    // Distance boards on the way in.
    for (const distance of [300, 200, 100, 50]) {
      if (distance >= this.course.distance) continue;
      this.panel(0.8, 0.8, this.flat(0xffffff, { map: board(String(distance), "#ffffff", "#2c2730"), cutout: true }), -TUNNEL.half + 0.55, 1.5, mark + distance);
    }
  }

  /** The train as seen from outside. Its front face is at the group's origin and
   * the cars stretch back toward +Z. */
  private buildTrain() {
    const { half, floor, roof, car, gap, cars } = TRAIN;
    const height = roof - floor, middle = (roof + floor) / 2;
    // The drawn train is cream; the plain one is white with the line's colour.
    const drawnBody = 0xf5d9bf;
    const body = this.flat(SUBWAY_ART.trainSide ? drawnBody : 0xf1eee8), dark = this.flat(0x3b343c), band = this.flat(this.line), glass = this.flat(0x2b3440), door = this.flat(0xdcd8d0);
    const side = SUBWAY_ART.trainSide ? this.pictured(SUBWAY_ART.trainSide, drawnBody) : null;
    for (let index = 0; index < cars; index++) {
      const z = index * (car + gap) + car / 2;
      this.box(half * 2, height, car, body, 0, middle, z, this.train);
      this.box(half * 2 - 0.3, floor - 0.25, car - 1.2, dark, 0, (floor + 0.25) / 2, z, this.train);
      this.box(half * 2 - 0.5, 0.25, car - 0.6, this.flat(0xa9a1a6), 0, roof + 0.12, z, this.train);
      for (const sign of [-1, 1]) {
        const x = sign * (half + 0.012);
        if (side) { this.panel(car, height, side, x, middle, z, sign * Math.PI / 2, this.train); continue; }
        this.box(0.02, 0.28, car, band, x, floor + 0.75, z, this.train);
        this.box(0.02, 0.95, car - 1.4, glass, x, floor + 1.75, z, this.train);
        for (let d = 0; d < 4; d++) this.box(0.03, height - 0.5, 1.3, door, x, middle - 0.1, z - car / 2 + 2.6 + d * 4.77, this.train);
      }
    }
    if (SUBWAY_ART.trainFront) this.panel(half * 2, height, this.pictured(SUBWAY_ART.trainFront, drawnBody), 0, middle, -0.012, Math.PI, this.train);
    else {
      const face = this.texture(drawn(256, 256, ctx => {
        ctx.fillStyle = "#f1eee8"; ctx.fillRect(0, 0, 256, 256);
        ctx.fillStyle = "#2b3440"; ctx.beginPath(); ctx.roundRect(24, 26, 208, 104, 16); ctx.fill();
        ctx.fillStyle = "#11151a"; ctx.fillRect(84, 34, 88, 20);
        ctx.fillStyle = `#${this.line.getHexString()}`; ctx.fillRect(0, 150, 256, 28);
        ctx.fillStyle = "#fff6cf";
        for (const x of [40, 216]) { ctx.beginPath(); ctx.arc(x, 208, 13, 0, Math.PI * 2); ctx.fill(); }
        ctx.fillStyle = "#e0644e";
        for (const x of [72, 184]) { ctx.beginPath(); ctx.arc(x, 208, 8, 0, Math.PI * 2); ctx.fill(); }
      }));
      face.wrapS = face.wrapT = ClampToEdgeWrapping;
      this.panel(half * 2, height, this.flat(0xffffff, { map: face, fog: false }), 0, middle, -0.012, Math.PI, this.train);
    }
    this.box(half * 2 - 0.3, floor - 0.3, 0.6, dark, 0, (floor + 0.3) / 2 - 0.05, 0.4, this.train);
    this.train.visible = false;
    this.scene.add(this.train);
  }
}
