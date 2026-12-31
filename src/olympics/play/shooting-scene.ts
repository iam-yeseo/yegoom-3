import {
  CanvasTexture, DirectionalLight, Group, HemisphereLight, MathUtils, Mesh, MeshBasicMaterial, MeshStandardMaterial, NeutralToneMapping, PCFShadowMap, PerspectiveCamera,
  PlaneGeometry, PMREMGenerator, RingGeometry, SRGBColorSpace, Scene, Vector2, Vector3, Texture, WebGLRenderer, type BufferGeometry, type Material,
} from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { SHOOTING, ringRadius } from "../../../shared/olympics/shooting";
import { FONT, STAGE, type Dot } from "./stage";

/** The range, the pistol and the hand in one file, modelled in Blender. The sheets are drawn here. */
const MODEL = "/olympics/shooting.glb";
/** Metres. The sheet hangs at its real distance and size; the eye is as high as its middle. */
const EYE = 1.4, FAR = SHOOTING.distance / 1000, SHEET = SHOOTING.sheet / 1000;
/** Where the middle of the sheet is on the stage, and how many of its pixels a millimetre takes while aiming. */
const MIDDLE = 226;
export const PX = 1.25;
const degrees = (tangent: number) => MathUtils.radToDeg(Math.atan(tangent)) * 2;
/** Aiming looks down a long lens. A full sheet comes up to the face, and the lens
 * opens at the same rate: the sheet hardly changes size while the hall grows behind it. */
const LENS = { aim: degrees(STAGE.height / 2 / PX / SHOOTING.distance), sheet: 30, hall: 46 }, FACE = .62;
const HALL = { eye: new Vector3(0, 1.72, 1.05), aim: new Vector3(0, 1.42, -6) };
/** The pistol has a lens of its own, or it would fill the picture. `tip`: from the eye to the front sight. */
const GUN = { lens: 20, tip: .86 };
/** The grip, seen from the front sight: the kick turns the pistol about it. */
const GRIP = new Vector3(0, -.1, .31);
const LANES = [-2, -1, 1, 2].map(lane => lane * 1.25);
/** Between two numbers whose ratio matters. */
const scale = (from: number, to: number, share: number) => from * (to / from) ** share;

export interface GunPose {
  /** Where the front sight points, in millimetres on the sheet. */
  x: number; y: number;
  /** How far the rear sight strays from the front one (radians). */
  yaw: number; pitch: number;
  /** 0: out of the picture, 1: at the eye. */
  up: number;
  /** 0–1: how hard the last shot still pushes. */
  kick: number;
}
/** Where the player stands: `sheet` 0 aims, 1 looks at the sheet in front of the face; `hall` 1 sees the whole range. */
export interface View { sheet: number; hall: number; /** The body's lean, millimetres on the sheet. */ x: number; y: number }

function painted(size: number, paint: (ctx: CanvasRenderingContext2D) => void, onto?: HTMLCanvasElement) {
  const canvas = onto ?? document.createElement("canvas");
  canvas.width = canvas.height = size;
  paint(canvas.getContext("2d")!);
  return canvas;
}
function textured(canvas: HTMLCanvasElement) {
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace; texture.anisotropy = 8;
  return texture;
}
const PAPER = "#f8f2e6", INK = "#2a2530", SHEET_PX = 1024;
/** The air pistol sheet to scale: ten rings, black from the seven inward, numbers up to eight. */
function paintSheet(ctx: CanvasRenderingContext2D, sheet: number) {
  const unit = SHEET_PX / SHOOTING.sheet;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = PAPER; ctx.fillRect(0, 0, SHEET_PX, SHEET_PX);
  let seed = 11 + sheet;
  const next = () => (seed = seed * 16_807 % 2_147_483_647) / 2_147_483_647;
  for (let i = 0; i < 5_200; i++) { ctx.fillStyle = next() > .5 ? "rgba(150, 128, 100, .07)" : "rgba(255, 255, 255, .28)"; ctx.fillRect(next() * SHEET_PX, next() * SHEET_PX, 1 + next() * 3, 1 + next() * 2); }
  ctx.setTransform(unit, 0, 0, unit, SHEET_PX / 2, SHEET_PX / 2);
  const ring = (radius: number) => { ctx.beginPath(); ctx.arc(0, 0, radius, 0, Math.PI * 2); };
  ctx.fillStyle = INK; ring(SHOOTING.black / 2); ctx.fill();
  ctx.lineWidth = .8;
  for (let points = 1; points <= 10; points++) { ctx.strokeStyle = points > 7 ? PAPER : INK; ring(ringRadius(points)); ctx.stroke(); }
  ctx.strokeStyle = PAPER; ring(SHOOTING.inner / 2); ctx.stroke();
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.font = `800 6.2px ${FONT}`;
  for (let points = 1; points <= 8; points++) {
    const far = ringRadius(points) - SHOOTING.ring / 4;
    ctx.fillStyle = points >= 7 ? PAPER : INK;
    for (const [x, y] of [[0, -far], [far, 0], [0, far], [-far, 0]] as const) ctx.fillText(String(points), x, y + .3);
  }
  ctx.save(); ctx.translate(66, -78.6); ctx.rotate(-.05); ctx.font = `700 5.4px ${FONT}`; ctx.fillStyle = "#55495f"; ctx.fillText(`Nº 27010${sheet + 1}`, 0, 0); ctx.restore();
}
/** A pellet's hole: dark, with fibres torn out of the paper around it and hanging over one side. */
function paintHole(ctx: CanvasRenderingContext2D, seed: number) {
  const next = () => (seed = seed * 16_807 % 2_147_483_647) / 2_147_483_647, unit = 128 / HOLE_MM, radius = SHOOTING.pellet / 2;
  const ragged = (size: number, rough: number, fill: string, x = 0, y = 0, points = 22) => {
    ctx.fillStyle = fill; ctx.beginPath();
    for (let i = 0; i < points; i++) { const angle = i / points * Math.PI * 2, far = size * (1 + (next() - .5) * rough); ctx.lineTo(x + Math.cos(angle) * far, y + Math.sin(angle) * far); }
    ctx.closePath(); ctx.fill();
  };
  ctx.setTransform(unit, 0, 0, unit, 64, 64);
  const dent = ctx.createRadialGradient(0, 0, radius * .8, 0, 0, radius * 1.75);
  dent.addColorStop(0, "rgba(40, 30, 46, .55)"); dent.addColorStop(1, "rgba(40, 30, 46, 0)");
  ctx.fillStyle = dent; ctx.fillRect(-HOLE_MM / 2, -HOLE_MM / 2, HOLE_MM, HOLE_MM);
  ragged(radius * 1.2, .34, "#fffaf0", 0, 0, 26);
  ragged(radius * 1.08, .3, "#cfc4b8", .06, .1, 24);
  ragged(radius * .94, .2, "#17121c", 0, -.05);
  // Two or three flaps still hang from the rim.
  const side = next() * Math.PI * 2;
  for (let i = 0; i < 3; i++) {
    const angle = side + (i - 1) * .75, x = Math.cos(angle) * radius * .82, y = Math.sin(angle) * radius * .82, size = radius * (.3 + next() * .2);
    ragged(size * 1.12, .5, "#a3988f", x * .96, y * .96, 9); ragged(size, .5, i % 2 ? "#e6dccf" : "#f6eee2", x, y, 9);
  }
}
const HOLE_MM = 9, HOLE_KINDS = 5;

/** The hall, the sheet and the pistol. It only shows what it is told. */
export class ShootingScene {
  private renderer: WebGLRenderer;
  private hall = new Scene();
  private near = new Scene();
  private camera = new PerspectiveCamera(LENS.hall, STAGE.width / STAGE.height, .05, 40);
  private gunCamera = new PerspectiveCamera(GUN.lens, STAGE.width / STAGE.height, .05, 4);
  private sun = new DirectionalLight(0xfff4e2, 1.9);
  /** The sheet on its carrier; the origin is the middle of the sheet. */
  private carrier = new Group();
  private sheet = new Group();
  private drawing = painted(SHEET_PX, ctx => paintSheet(ctx, 0));
  private face = textured(this.drawing);
  private holes: Mesh<BufferGeometry, MeshStandardMaterial>[] = [];
  private holeShape = new PlaneGeometry(HOLE_MM / 1000, HOLE_MM / 1000);
  private holeSkins: MeshStandardMaterial[] = [];
  private mark = new Mesh(new RingGeometry(.0042, .0056, 28), new MeshBasicMaterial({ color: 0xff5a3c, transparent: true, depthWrite: false, toneMapped: false }));
  private gun = new Group();
  private puff: Mesh<BufferGeometry, MeshBasicMaterial>;
  private owned: { dispose(): void }[] = [];
  private disposed = false;
  private point = new Vector3();
  private aim = new Vector3();
  private shaded = NaN;
  /** Resolves when the models stand; rejects when they did not arrive. */
  readonly ready: Promise<void>;

  constructor(readonly canvas: HTMLCanvasElement, signal: AbortSignal) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.autoClear = false;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.light();
    for (let kind = 0; kind < HOLE_KINDS; kind++) this.holeSkins.push(new MeshStandardMaterial({ map: textured(painted(128, ctx => paintHole(ctx, 97 + kind * 31))), transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 }));
    const paper = new MeshStandardMaterial({ map: this.face, roughness: .96 }), shape = new PlaneGeometry(SHEET, SHEET), main = new Mesh(shape, paper);
    main.castShadow = true; main.receiveShadow = true;
    this.mark.visible = false; this.mark.renderOrder = 3; this.mark.position.z = .001;
    this.sheet.add(main, this.mark); this.carrier.add(this.sheet); this.hall.add(this.carrier);
    for (const x of LANES) { const other = new Mesh(shape, paper); other.position.set(x, EYE, -FAR); this.hall.add(other); }
    const smoke = textured(painted(64, ctx => {
      const fade = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      fade.addColorStop(0, "rgba(255, 255, 255, .9)"); fade.addColorStop(.5, "rgba(255, 255, 255, .4)"); fade.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = fade; ctx.fillRect(0, 0, 64, 64);
    }));
    this.puff = new Mesh<BufferGeometry, MeshBasicMaterial>(new PlaneGeometry(.05, .05), new MeshBasicMaterial({ map: smoke, transparent: true, depthWrite: false, toneMapped: false }));
    this.puff.position.set(0, -.012, -.05); this.puff.visible = false;
    this.gun.add(this.puff); this.near.add(this.gun);
    this.ready = this.build(signal);
  }
  private light() {
    const maker = new PMREMGenerator(this.renderer), room = new RoomEnvironment(), shine = maker.fromScene(room, .05);
    room.dispose(); maker.dispose(); this.owned.push(shine);
    this.hall.environment = this.near.environment = shine.texture;
    this.hall.environmentIntensity = .28; this.near.environmentIntensity = .5;
    // Only the sheet and its box take part in shadows: what stands still has its shade painted on.
    const { sun } = this;
    sun.position.set(-.62, EYE + .8, -FAR + 2.4); sun.target.position.set(0, EYE, -FAR);
    sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -.45, right: .45, top: .45, bottom: -.45, near: .5, far: 4 });
    sun.shadow.bias = -.0006; sun.shadow.normalBias = .002; sun.shadow.radius = 5; sun.shadow.intensity = .62;
    this.hall.add(new HemisphereLight(0xfaf7ff, 0xf1e2cf, 1.75), sun, sun.target);
    const lamp = new DirectionalLight(0xfff1de, 2.9); lamp.position.set(-1.1, 1.5, .35);
    this.near.add(new HemisphereLight(0xffffff, 0xb9a6cf, .95), lamp);
  }
  private async build(signal: AbortSignal) {
    // The range is a self-contained GLB. Cancel even a slow download when the lobby closes.
    const response = await fetch(MODEL, { signal });
    if (!response.ok) throw new Error("사격장을 불러오지 못했어요.");
    const { scene: model } = await new GLTFLoader().parseAsync(await response.arrayBuffer(), "");
    signal.throwIfAborted();
    const room = model.getObjectByName("Room"), rod = model.getObjectByName("Carrier"), pistol = model.getObjectByName("Gun");
    if (!room || !rod || !pistol) throw new Error("사격장에 필요한 모델이 없어요.");
    room.receiveShadow = true; rod.castShadow = true;
    this.hall.add(room); this.carrier.add(rod); this.gun.add(pistol);
    // Everything is on the graphics chip before the clock starts.
    await Promise.all([this.renderer.compileAsync(this.hall, this.camera), this.renderer.compileAsync(this.near, this.gunCamera)]);
    signal.throwIfAborted();
    this.look({ sheet: 0, hall: 1, x: 0, y: 0 });
    this.setSheet(0, 0, 0);
    this.render();
    if (!this.available) throw new Error("사격장을 표시하지 못했어요.");
  }

  get available() { return !this.disposed && !this.renderer.getContext().isContextLost(); }

  resize(): void {
    const box = this.canvas.getBoundingClientRect(), width = Math.max(1, Math.round(box.width)), height = Math.max(1, Math.round(box.height));
    // Bound the cost of a large buffer on high-density displays.
    const ratio = Math.min(window.devicePixelRatio || 1, 2.5, Math.sqrt(1_900_000 / (width * height))), size = this.renderer.getSize(new Vector2());
    if (size.x === width && size.y === height && this.renderer.getPixelRatio() === ratio) return;
    this.renderer.setPixelRatio(ratio); this.renderer.setSize(width, height, false);
    for (const camera of [this.camera, this.gunCamera]) { camera.aspect = width / height; camera.updateProjectionMatrix(); }
  }

  look({ sheet, hall, x, y }: View) {
    const lens = scale(scale(LENS.aim, LENS.sheet, sheet), LENS.hall, hall), { camera, aim } = this;
    camera.position.set(0, EYE, 0).lerp(HALL.eye, hall);
    // The middle of the sheet stays at the same height on the stage whatever the lens.
    const drop = (STAGE.height / 2 - MIDDLE) / (STAGE.height / 2) * Math.tan(MathUtils.degToRad(lens / 2)) * FAR;
    camera.lookAt(aim.set(x / 1000, EYE - drop + y / 1000, -FAR).lerp(HALL.aim, hall));
    camera.fov = lens; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  }
  /** The sheet on its way between the target line (0) and the face (1). `aside`: −1 and 1 are out of the picture. */
  setSheet(near: number, aside: number, swing: number) {
    this.carrier.position.set(0, EYE, -scale(FAR, FACE, near));
    this.sheet.position.set(aside * .3, -.02 * aside * aside, 0);
    this.sheet.rotation.set(swing, 0, -aside * .35);
    const key = near * 10 + aside + swing;
    if (key !== this.shaded) { this.shaded = key; this.renderer.shadowMap.needsUpdate = true; }
  }
  /** A clean sheet, with its number. */
  newSheet(index: number) {
    for (const hole of this.holes) hole.removeFromParent();
    this.holes = []; this.mark.visible = false;
    paintSheet(this.drawing.getContext("2d")!, index); this.face.needsUpdate = true;
  }
  punch(x: number, y: number) {
    const count = this.holes.length, hole = new Mesh(this.holeShape, this.holeSkins[count * 2 % HOLE_KINDS]);
    hole.position.set(x / 1000, y / 1000, .0004 + count * .00002); hole.rotation.z = count * 2.4 + x; hole.renderOrder = 1 + count / 100;
    this.holes.push(hole); this.sheet.add(hole);
  }
  /** A ring around the newest hole; `share` runs from 0 to 1 as it opens and fades. */
  setMark(at: Dot | null, share = 0) {
    this.mark.visible = !!at;
    if (!at) return;
    this.mark.position.x = at.x / 1000; this.mark.position.y = at.y / 1000;
    this.mark.scale.setScalar(1 + share * .9); this.mark.material.opacity = 1 - share * share;
  }
  /** Holds the pistol so that the dot on its front sight lies on this place of the sheet. */
  setGun(pose: GunPose | null) {
    this.gun.visible = !!pose && pose.up > 0;
    if (!pose || !this.gun.visible) return;
    const { gun, point, gunCamera } = this, open = Math.tan(MathUtils.degToRad(GUN.lens / 2)), down = 1 - pose.up;
    point.set(pose.x / 1000, EYE + pose.y / 1000, -FAR).project(this.camera);
    const x = point.x * open * gunCamera.aspect, y = point.y * open;
    // Both sights lie on the line from the eye, so the pistol points where the dot is seen.
    gun.rotation.set(Math.atan(y) + pose.pitch - down * .5, -Math.atan(x) + pose.yaw + down * .12, 0, "YXZ");
    gun.position.set(x * GUN.tip + down * .04, y * GUN.tip - down * .3, -GUN.tip + pose.kick * .016);
    if (pose.kick > 0) {
      // Turned about the grip: the muzzle jumps, the hand hardly does.
      point.copy(GRIP).applyQuaternion(gun.quaternion); gun.position.add(point);
      gun.rotation.x += pose.kick * .055; gun.rotation.z = pose.kick * .02;
      gun.position.sub(point.copy(GRIP).applyQuaternion(gun.quaternion));
    }
  }
  /** The breath of air at the muzzle: 0 as it leaves, 1 when it is gone. */
  setPuff(share: number) {
    this.puff.visible = share < 1;
    if (share >= 1) return;
    this.puff.scale.setScalar(.5 + share * 1.5); this.puff.position.y = -.012 + share * .014; this.puff.material.opacity = .75 * (1 - share) ** 1.5;
  }
  render() {
    const { renderer } = this;
    renderer.clear(); renderer.render(this.hall, this.camera);
    if (!this.gun.visible) return;
    renderer.clearDepth(); renderer.render(this.near, this.gunCamera);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    const used = new Set<{ dispose(): void }>([...this.owned, ...this.holeSkins, ...this.holeSkins.map(skin => skin.map!), this.holeShape, this.sun, this.face]);
    for (const scene of [this.hall, this.near]) scene.traverse(node => {
      if (!(node instanceof Mesh)) return;
      used.add(node.geometry);
      for (const material of [node.material].flat() as Material[]) {
        used.add(material);
        // The pistol carries roughness and relief pictures besides its colours.
        for (const value of Object.values(material)) if (value instanceof Texture) used.add(value);
      }
    });
    for (const item of used) item.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
