import {
  CanvasTexture, DirectionalLight, EqualStencilFunc, Float32BufferAttribute, Group, HemisphereLight, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  NeutralToneMapping, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Quaternion, RepeatWrapping, ReplaceStencilOp, SRGBColorSpace, Scene, Shape,
  ShapeGeometry, Vector2, Vector3, WebGLRenderer, type BufferGeometry, type Texture,
} from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { LANE, type PinSpot } from "../../../shared/olympics/bowling";
import { PIN_MIDDLE, floorAt, type PinPose } from "./bowling-tumble";
import { STAGE, mix, type Dot } from "./stage";

/** The whole alley in one file, modelled in Blender. Its colours are painted on the corners; it has no pictures. */
const MODEL = "/olympics/bowling.glb";
/** A real lane is so long that the pins would be specks on a phone, so the
 * boards up to the pin deck are shown at half their length. The deck itself
 * keeps its true size. The model is built with the same two numbers. */
export const SQUEEZE = .5;
const NEAR = LANE.length - .35;
export const depthOf = (y: number) => -(y < NEAR ? y * SQUEEZE : y - NEAR * (1 - SQUEEZE));

const placeOf = (z: number) => -z < NEAR * SQUEEZE ? -z / SQUEEZE : -z + NEAR * (1 - SQUEEZE);

export interface Shot { eye: Vector3; aim: Vector3; fov: number }
export const shot = (eye: [number, number, number], aim: [number, number, number], fov: number): Shot => ({ eye: new Vector3(...eye), aim: new Vector3(...aim), fov });
export function blend(out: Shot, from: Shot, to: Shot, share: number): Shot {
  out.eye.lerpVectors(from.eye, to.eye, share); out.aim.lerpVectors(from.aim, to.aim, share); out.fov = mix(from.fov, to.fov, share);
  return out;
}

/** This lane's ten pins and the two beside it. */
const PINS = 30;
const DASHES = 14, GONE = new Matrix4().makeScale(0, 0, 0), ONE = new Vector3(1, 1, 1), UP = new Vector3(0, 1, 0);
/** How far to the side the two lanes beside this one lie. */
const NEXT_LANE = 1.72;

function painted(width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  paint(canvas.getContext("2d")!);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}
/** Long, faint grain: it also shows how fast the boards go by under the camera. */
const grain = () => {
  const map = painted(256, 512, ctx => {
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, 256, 512);
    let seed = 7;
    const next = () => (seed = seed * 16_807 % 2_147_483_647) / 2_147_483_647;
    for (let i = 0; i < 420; i++) {
      const x = next() * 256, y = next() * 512, long = 60 + next() * 240;
      ctx.fillStyle = next() > .45 ? `rgba(176, 112, 48, ${.03 + next() * .07})` : `rgba(255, 255, 255, ${.1 + next() * .2})`;
      for (const wrap of [0, -512]) ctx.fillRect(x, y + wrap, .8 + next() * 1.8, long);
    }
  });
  map.wrapS = map.wrapT = RepeatWrapping; map.anisotropy = 8;
  return map;
};

/** The same shape in paler colours, nearer to those of the boards. */
function faded(shape: BufferGeometry) {
  const pale = shape.clone(), color = shape.getAttribute("color"), values = new Float32Array(color.count * 3), boards = [.93, .76, .5];
  for (let i = 0; i < color.count; i++) for (let k = 0; k < 3; k++) values[i * 3 + k] = mix(color.getComponent(i, k), boards[k]!, .5);
  return pale.setAttribute("color", new Float32BufferAttribute(values, 3));
}

/** The alley, the pins, the ball and the camera. It only shows what it is told. */
export class BowlingScene {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(30, STAGE.width / STAGE.height, .1, 60);
  private pins: InstancedMesh | null = null;
  /** The ball, and its picture in the polished boards. */
  private balls: Mesh[] = [];
  private sweeper: Mesh | null = null;
  private dashes: InstancedMesh<BufferGeometry, MeshBasicMaterial>;
  /** Soft shade where the ball and the pins touch the floor, also out of the sun. */
  private shades: InstancedMesh<BufferGeometry, MeshBasicMaterial>;
  private arrows: Mesh<BufferGeometry, MeshBasicMaterial>[] = [];
  private owned: { dispose(): void }[] = [];
  private disposed = false;
  private matrix = new Matrix4();
  private point = new Vector3();
  private size = new Vector3();
  private yaw = new Quaternion();
  /** Resolves when the models stand; rejects when they did not arrive. */
  readonly ready: Promise<void>;

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, stencil: true, powerPreference: "high-performance" });
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.light();
    const dash = new Shape().absarc(0, .1, .016, 0, Math.PI, false).absarc(0, -.1, .016, Math.PI, Math.PI * 2, false);
    this.dashes = new InstancedMesh<BufferGeometry, MeshBasicMaterial>(new ShapeGeometry(dash, 5).rotateX(-Math.PI / 2), new MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false }), DASHES);
    this.dashes.frustumCulled = false; this.dashes.renderOrder = 2;
    const spot = painted(64, 64, ctx => {
      const fade = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      fade.addColorStop(0, "rgba(255, 255, 255, 1)"); fade.addColorStop(.45, "rgba(255, 255, 255, .72)"); fade.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = fade; ctx.fillRect(0, 0, 64, 64);
    });
    this.shades = new InstancedMesh<BufferGeometry, MeshBasicMaterial>(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map: spot, color: 0x4a2f3c, transparent: true, opacity: .42, depthWrite: false }), PINS + 1);
    this.shades.frustumCulled = false; this.shades.renderOrder = 1;
    for (let i = 0; i <= PINS; i++) this.shades.setMatrixAt(i, GONE);
    this.scene.add(this.shades);
    const head = new Shape([[0, .1], [.1, 0], [.045, 0], [.045, -.09], [-.045, -.09], [-.045, 0], [-.1, 0]].map(([x, y]) => new Vector2(x, y)));
    const arrow = new ShapeGeometry(head).rotateX(-Math.PI / 2);
    for (const side of [-1, 1]) {
      const mesh = new Mesh(arrow, new MeshBasicMaterial({ color: 0x8d83a0, transparent: true, opacity: .85, depthWrite: false, toneMapped: false }));
      mesh.rotation.y = -side * Math.PI / 2; mesh.renderOrder = 2; this.arrows.push(mesh); this.scene.add(mesh);
    }
    this.scene.add(this.dashes);
    this.ready = this.build();
  }
  private light() {
    const sky = painted(4, 256, ctx => {
      const fade = ctx.createLinearGradient(0, 0, 0, 256);
      fade.addColorStop(0, "#a9d6f7"); fade.addColorStop(.45, "#d9edfb"); fade.addColorStop(1, "#eaf4fc");
      ctx.fillStyle = fade; ctx.fillRect(0, 0, 4, 256);
    });
    this.scene.background = sky;
    const maker = new PMREMGenerator(this.renderer), room = new RoomEnvironment(), shine = maker.fromScene(room, .05);
    this.scene.environment = shine.texture; this.scene.environmentIntensity = .3;
    room.dispose(); maker.dispose();
    this.owned.push(sky, shine);
    this.scene.add(new HemisphereLight(0xf6f8ff, 0xf3dcc4, 1.25));
    // From the upper left, over the player's shoulder, as in the pictures.
    const sun = new DirectionalLight(0xfff0dc, 2.75);
    sun.position.set(-4.2, 10, 1.6); sun.target.position.set(0, 0, -4.6);
    sun.castShadow = true; sun.shadow.mapSize.set(1024, 2048);
    Object.assign(sun.shadow.camera, { left: -4.2, right: 4.2, top: 9.5, bottom: -8.5, near: 1, far: 24 });
    sun.shadow.bias = -.0004; sun.shadow.normalBias = .012; sun.shadow.radius = 3; sun.shadow.intensity = .8;
    this.scene.add(sun, sun.target);
  }
  private async build() {
    const { scene: model } = await new GLTFLoader().loadAsync(MODEL);
    if (this.disposed) return;
    model.updateMatrixWorld(true);
    const part = (name: string) => model.getObjectByName(name) as Mesh<BufferGeometry, MeshStandardMaterial>;
    const below = new Group();
    // What stands over the boards is seen again under them, upside down; the boards are a little see-through.
    below.scale.y = -1;
    // Only where the boards are seen: not in the gutters, nor in the pit.
    const plain = new MeshBasicMaterial({ vertexColors: true, stencilWrite: true, stencilRef: 1, stencilFunc: EqualStencilFunc });
    for (const name of ["House", "Arena", "Gloss"]) { const mesh = part(name); mesh.castShadow = mesh.receiveShadow = true; }
    // Fainter than the pins, so that the sign does not write across the lane.
    const house = new Mesh(faded(part("House").geometry), plain);
    house.applyMatrix4(part("House").matrixWorld); below.add(house);
    const boards = part("Lane"), opening = new Mesh(boards.geometry, new MeshBasicMaterial({ colorWrite: false, depthWrite: false, stencilWrite: true, stencilRef: 1, stencilZPass: ReplaceStencilOp }));
    opening.applyMatrix4(boards.matrixWorld); opening.renderOrder = 1;
    this.lay(boards);
    this.sweeper = part("Sweeper"); this.sweeper.castShadow = true; this.sweeper.visible = false;
    const pin = part("Pin"), pins = new InstancedMesh(pin.geometry.translate(0, -PIN_MIDDLE, 0), pin.material, PINS), pinsBelow = new InstancedMesh(pin.geometry, plain, PINS);
    pins.castShadow = pins.receiveShadow = true; pins.frustumCulled = pinsBelow.frustumCulled = false;
    pinsBelow.instanceMatrix = pins.instanceMatrix;
    for (let i = 0; i < PINS; i++) pins.setMatrixAt(i, GONE);
    pin.removeFromParent(); this.pins = pins; below.add(pinsBelow);
    const ball = part("Ball"), ballBelow = new Mesh(ball.geometry, plain);
    ball.castShadow = true; ball.visible = ballBelow.visible = false;
    below.add(ballBelow); this.balls = [ball, ballBelow];
    for (const mesh of below.children) mesh.renderOrder = 2;
    this.scene.add(model, pins, opening, below);
    // Everything is on the graphics chip before the first ball rolls.
    await this.renderer.compileAsync(this.scene, this.camera);
  }
  private lay(boards: Mesh<BufferGeometry, MeshStandardMaterial>) {
    const at = boards.geometry.getAttribute("position"), uv: number[] = [];
    for (let i = 0; i < at.count; i++) { this.point.fromBufferAttribute(at, i).applyMatrix4(boards.matrixWorld); uv.push(this.point.x / 1.05, this.point.z / 2.4); }
    boards.geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
    Object.assign(boards.material, { map: grain(), transparent: true, opacity: .86, roughness: .34 });
    boards.receiveShadow = true;
  }

  resize(): void {
    const box = this.canvas.getBoundingClientRect(), width = Math.max(1, Math.round(box.width)), height = Math.max(1, Math.round(box.height));
    // Bound the cost of a large buffer on high-density displays.
    const ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(1_600_000 / (width * height))), size = this.renderer.getSize(new Vector2());
    if (size.x === width && size.y === height && this.renderer.getPixelRatio() === ratio) return;
    this.renderer.setPixelRatio(ratio); this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height; this.camera.updateProjectionMatrix();
  }

  look({ eye, aim, fov }: Shot) {
    this.camera.position.copy(eye); this.camera.lookAt(aim);
    if (this.camera.fov !== fov) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
    this.camera.updateMatrixWorld();
  }
  /** Where a place in the alley is on the stage, in its logical pixels. */
  onStage(x: number, h: number, z: number): Dot {
    this.point.set(x, h, z).project(this.camera);
    return { x: (this.point.x + 1) / 2 * STAGE.width, y: (1 - this.point.y) / 2 * STAGE.height };
  }
  /** How far across the lane a finger points, at the ball's distance. */
  across(at: Dot, h: number, z: number): number {
    const middle = this.onStage(0, h, z), side = this.onStage(1, h, z);
    return (at.x - middle.x) / (side.x - middle.x);
  }

  /** `null` hides the ball. */
  setBall(at: { x: number; h: number; z: number; turn: Quaternion } | null) {
    for (const ball of this.balls) {
      ball.visible = !!at;
      if (at) { ball.position.set(at.x, at.h, at.z); ball.quaternion.copy(at.turn); }
    }
    const floor = at ? floorAt(at.x, placeOf(at.z)) : 0;
    this.shade(PINS, at && { x: at.x, z: at.z, floor, gap: at.h - LANE.ballRadius - floor, long: .27, wide: .27, turn: 0 });
  }
  private shade(index: number, at: { x: number; z: number; floor: number; gap: number; long: number; wide: number; turn: number } | null) {
    const near = at ? 1 - at.gap / .45 : 0;
    this.shades.setMatrixAt(index, at && near > 0 ? this.matrix.compose(this.point.set(at.x, at.floor + .004, at.z), this.yaw.setFromAxisAngle(UP, at.turn), this.size.set(at.long * near, 1, at.wide * near)) : GONE);
    this.shades.instanceMatrix.needsUpdate = true;
  }
  setPin(index: number, pose: PinPose | null, z = pose ? depthOf(pose.y) : 0) {
    this.pins?.setMatrixAt(index, pose ? this.matrix.compose(this.point.set(pose.x, pose.h, z), pose.turn, ONE) : GONE);
    if (this.pins) this.pins.instanceMatrix.needsUpdate = true;
    if (!pose) { this.shade(index, null); return; }
    // A standing pin shades a small round spot; a lying one, its whole length.
    const { x, y: up, z: along } = this.point.set(0, 1, 0).applyQuaternion(pose.turn), lying = Math.hypot(x, along), floor = floorAt(pose.x, pose.y);
    this.shade(index, { x: pose.x, z, floor, gap: Math.max(0, pose.h - floor - mix(.071, PIN_MIDDLE, Math.abs(up))), long: .15 + .33 * lying, wide: .15 + .04 * lying, turn: lying > .01 ? Math.atan2(-along, x) : 0 });
  }
  /** The lanes beside this one keep their pins. */
  setNeighbours(rack: readonly PinSpot[]) {
    const upright = new Quaternion();
    [-NEXT_LANE, NEXT_LANE].forEach((side, lane) => rack.forEach((spot, i) => this.setPin(10 + lane * 10 + i, { x: side + spot.x, h: PIN_MIDDLE, y: spot.y, turn: upright })));
  }
  setSweeper(z: number | null, h = 0) {
    if (!this.sweeper) return;
    this.sweeper.visible = z !== null;
    if (z !== null) this.sweeper.position.set(0, h, z);
  }
  /** A dashed line on the boards from one place to another. */
  setLine(line: { from: [number, number]; to: [number, number]; color: number; opacity: number } | null) {
    this.dashes.visible = !!line && line.opacity > 0;
    if (!line) return;
    const [x0, z0] = line.from, [x1, z1] = line.to, turn = new Quaternion().setFromAxisAngle(UP, Math.atan2(x0 - x1, z0 - z1));
    this.dashes.material.color.set(line.color); this.dashes.material.opacity = line.opacity;
    for (let i = 0; i < DASHES; i++) {
      const share = (i + .5) / DASHES;
      this.dashes.setMatrixAt(i, this.matrix.compose(this.point.set(mix(x0, x1, share), .008, mix(z0, z1, share)), turn, ONE));
    }
    this.dashes.instanceMatrix.needsUpdate = true;
  }
  /** The two arrows beside a ball that can be moved. */
  setArrows(at: { x: number; z: number; gap: number } | null) {
    this.arrows.forEach((arrow, i) => { arrow.visible = !!at; if (at) arrow.position.set(at.x + (i ? 1 : -1) * at.gap, .006, at.z); });
  }
  render(moved: boolean) { if (moved) this.renderer.shadowMap.needsUpdate = true; this.renderer.render(this.scene, this.camera); }

  dispose() {
    this.disposed = true;
    const used = new Set<{ dispose(): void }>(this.owned);
    this.scene.traverse(node => {
      if (node instanceof DirectionalLight) used.add(node);
      if (!(node instanceof Mesh)) return;
      if (node instanceof InstancedMesh) used.add(node);
      used.add(node.geometry);
      for (const material of [node.material].flat() as (MeshBasicMaterial & { map: Texture | null })[]) { used.add(material); if (material.map) used.add(material.map); }
    });
    for (const item of used) item.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
