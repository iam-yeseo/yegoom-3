import {
  CanvasTexture, CircleGeometry, CylinderGeometry, DirectionalLight, DoubleSide, Fog, Group, HemisphereLight, InstancedMesh,
  Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, OrthographicCamera, PerspectiveCamera, Plane, PlaneGeometry,
  Raycaster, RingGeometry, Scene, Shape, ShapeGeometry, SphereGeometry, SRGBColorSpace, Vector2, Vector3, WebGLRenderer,
  type Material, type Object3D, type Texture,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { GREENWAY, type Club, type GolfHole, type Spot } from "../../../shared/olympics/golf";
import { clamp } from "../../../shared/olympics/math";
import { greenHeight } from "../../../shared/olympics/golf-slope";
import { slopeGrid } from "./golf-grid";
import { clearSightline, islandYaw, makeScenery } from "./golf-scenery";
import { colorsOf } from "./golf-turf";
import { makeIsland } from "./golf-island";
import { makeGolfBall } from "./golf-ball";
import { ballShadow } from "./golf-green";
import { STAGE } from "./stage";

const PI = Math.PI;
const basic = (color: string) => new MeshBasicMaterial({ color });
const clay = (color: string) => new MeshStandardMaterial({ color, roughness: .62 });
const round = (w: number, h: number, d: number, radius: number) => new RoundedBoxGeometry(w, h, d, 3, radius);

function add<T extends Object3D>(parent: Object3D, obj: T, x = 0, y = 0, z = 0) {
  parent.add(obj); obj.position.set(x, y, z); return obj;
}
function flat(parent: Object3D, geo: CircleGeometry | RingGeometry | PlaneGeometry, mat: Material, x = 0, h = 0, z = 0) {
  const face = add(parent, new Mesh(geo, mat), x, h, z);
  face.rotation.x = -PI / 2;
  return face;
}
function free(group: Object3D) {
  const materials = new Set<Material>();
  const geometry = new Set<Mesh["geometry"]>();
  group.traverse(obj => {
    if (obj instanceof InstancedMesh) obj.dispose();
    if (!(obj instanceof Mesh)) return;
    geometry.add(obj.geometry);
    if (Array.isArray(obj.material)) obj.material.forEach(mat => materials.add(mat));
    else materials.add(obj.material);
  });
  for (const geo of geometry) geo.dispose();
  for (const mat of materials) {
    if ("map" in mat) (mat.map as Texture | null)?.dispose();
    mat.dispose();
  }
  group.clear();
}

function sky(hole: GolfHole) {
  const canvas = document.createElement("canvas");
  canvas.width = 4; canvas.height = 256;
  const ctx = canvas.getContext("2d")!, gradient = ctx.createLinearGradient(0, 0, 0, 55);
  gradient.addColorStop(0, colorsOf(hole).sky); gradient.addColorStop(1, "#fffbe9");
  ctx.fillStyle = gradient; ctx.fillRect(0, 0, 4, 256);
  const map = new CanvasTexture(canvas); map.colorSpace = SRGBColorSpace;
  return map;
}

function buildCourse(hole: GolfHole) {
  const { group, scenery, boundary } = makeIsland(hole);
  const { width, height } = GREENWAY;
  const panorama = add(group, makeScenery(hole));
  flat(panorama, new CircleGeometry(1150, 56), basic(hole.theme === "coast" ? "#51cbe4" : colorsOf(hole).rough), width / 2, -36, height / 2);
  const { x, y } = hole.cup;
  const flag = add(group, new Group(), x, greenHeight(hole, x, y), y);
  const grid = add(group, slopeGrid(hole));
  const red = clay("#ff494d"), chalk = clay("#fff9e6");
  add(flag, new Mesh(new CylinderGeometry(.12, .15, 10.55, 12), chalk), 0, 4.725);
  add(flag, new Mesh(new CylinderGeometry(.15, .15, 1.15, 12), red), 0, .63);
  add(flag, new Mesh(new SphereGeometry(.32, 14, 10), chalk), 0, 10.1);
  const pennant = new Shape();
  pennant.moveTo(.14, 9.9); pennant.quadraticCurveTo(2.2, 10.4, 5.15, 8);
  pennant.quadraticCurveTo(2, 8.2, .14, 6.4); pennant.closePath();
  add(flag, new Mesh(new ShapeGeometry(pennant), new MeshBasicMaterial({ color: "#ff373b", side: DoubleSide })));
  for (const side of [-1, 1]) {
    const marker = add(group, new Group(), hole.tee.x + side * 10, 0, hole.tee.y);
    flat(marker, new CircleGeometry(1.6, 20), basic("#65b25b"), .28, .05, .3);
    add(marker, new Mesh(new CylinderGeometry(1.1, 1.25, .6, 20), chalk), 0, .38);
    add(marker, new Mesh(new SphereGeometry(1.14, 24, 12), red), 0, .83).scale.y = .86;
  }
  return { group, hole, flag, grid, scenery, panorama, boundary };
}

/** Fit the whole island into the portrait stage, reserving the top and bottom
 * for the wind and controls. Orient the diagonal along the course, not north. */
function frameIsland(camera: OrthographicCamera, hole: GolfHole, points: Vector2[]) {
  const tilt = .88, yaw = islandYaw(hole);
  const c = Math.cos(yaw), s = Math.sin(yaw), pitch = Math.sin(tilt);
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  for (const p of points) {
    const x = p.x * c + p.y * s, z = -p.x * s + p.y * c;
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
  }
  const w = Math.max((maxX - minX) / .91, ((maxZ - minZ) * pitch + 24) / 1.14);
  const h = w * STAGE.height / STAGE.width;
  const midX = (maxX + minX) / 2, midZ = (maxZ + minZ) / 2 + Math.cos(tilt) * 850;
  camera.left = -w / 2; camera.right = w / 2;
  camera.top = h / 2; camera.bottom = -h / 2;
  camera.position.set(c * midX - s * midZ, pitch * 850, s * midX + c * midZ);
  camera.rotation.set(-tilt, -yaw, 0, "YXZ");
  camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  return { yaw, unit: w / STAGE.width };
}

/** The putter has a milled face, a dark back flange and a centre sight line. */
function equipment() {
  const rig = new Group(), pivot = add(rig, new Group(), 0, 10, 4);
  const metal = clay("#99b2c9"), navy = clay("#273852");
  const shaft = add(pivot, new Mesh(new CylinderGeometry(.22, .16, 19, 14), metal), -6.3, -.94);
  shaft.rotation.z = .57;
  add(shaft, new Mesh(new CylinderGeometry(.38, .33, 4.5, 16), navy), 0, 7.35);
  add(shaft, new Mesh(new CylinderGeometry(.4, .4, .5, 16), clay("#ff7469")), 0, 5);
  const band = new CylinderGeometry(.38, .38, .12, 14);
  for (const h of [5.56, 7.86, 8.38, 8.9]) add(shaft, new Mesh(band, metal), 0, h);
  const head = add(pivot, new Group(), 0, -8.7);
  const body = add(head, new Mesh(round(4.8, 2.3, 3.2, 1.04), navy));
  add(body, new Mesh(round(3.3, .15, .58, .07), clay("#f4d166")), 0, 1.12);
  const blade = add(head, new Mesh(round(4.4, 1.95, .95, .26), metal));
  blade.rotation.x = -.44;
  const putter = add(head, new Group(), 0, -.45);
  const satin = clay("#d4e1e7");
  add(putter, new Mesh(round(4.45, 1.28, .78, .16), satin));
  add(putter, new Mesh(round(4.32, 1, 1.35, .25), navy), 0, -.09, .68);
  for (const side of [-1, 1]) {
    add(putter, new Mesh(round(.72, 1.08, 1.3, .16), metal), side * 1.83, -.04, .76);
    add(putter, new Mesh(new CylinderGeometry(.16, .16, .06, 12), navy), side * 1.83, .51, .92);
  }
  add(putter, new Mesh(round(.14, .05, 1.08, .02), basic("#fff7d7")), 0, .43, .8);
  add(putter, new Mesh(new CylinderGeometry(.23, .26, .94, 12), metal), -1.48, .85);
  const shade = add(rig, ballShadow());
  shade.scale.set(3.15, 1.68, 1);
  shade.material.opacity = .48;
  function set(club: Club) {
    putter.visible = club === "putter";
    blade.visible = club === "iron";
    body.visible = club === "wood" || club === "driver";
    body.scale.setScalar(club === "wood" ? .85 : 1);
  }
  return { rig, pivot, shade, set };
}

const DOTS = 38;
const stamp = new Matrix4(), projected = new Vector3();
export interface CameraPose { yaw: number; scale: number }
export interface GolfFrame extends CameraPose {
  point: Spot; from: Spot; height: number; yawAim: number; club: Club; range: number;
  power: number; swing: number; ready: boolean; sunk: boolean;
  roll: number; drop: number; left: number; seconds: number; tracking: boolean;
}

export class GolfScene {
  overview = true;
  private board = new OrthographicCamera(-1, 1, 1, -1, 1, 1500);
  private frame = { yaw: 0, unit: 1 };
  private horizon: CanvasTexture | null = null;
  private fog = new Fog("#fffbe9", 230, 558);
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(50, STAGE.width / STAGE.height, .2, 1450);
  private course: ReturnType<typeof buildCourse> | null = null;
  private club = equipment();
  private ball = add(this.scene, makeGolfBall());
  private shadow = add(this.scene, ballShadow());
  private aim = add(this.scene, new Group());
  private dots = add(this.aim, new InstancedMesh(new SphereGeometry(1, 10, 6), basic("#fffef8"), DOTS));
  private ring = flat(this.aim, new RingGeometry(2.5, 3.25, 36), basic("#fff4d9"));
  private center = flat(this.aim, new CircleGeometry(2.4, 36), basic("#ff7058"));
  private puttMark = flat(this.aim, new RingGeometry(.84, 1, 40), basic("#ff6048"));

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
    add(this.scene, new HemisphereLight(0xfffefa, 0xd6e4f7, 1.86));
    add(this.scene, new DirectionalLight(0xfff3dc, 2.08), -95, 125, -50);
    this.camera.rotation.order = "YXZ";
    this.dots.frustumCulled = false;
    // Keep the projected landing marker legible through a tree crown.
    for (const marker of [this.center, this.ring]) {
      marker.material.depthTest = false; marker.material.depthWrite = false;
      marker.renderOrder = 3;
    }
    this.scene.add(this.club.rig);
  }
  resize(width: number) {
    const w = Math.round(Math.min(864, Math.max(360, width * Math.min(2, window.devicePixelRatio || 1))));
    this.renderer.setSize(w, Math.round(w * STAGE.height / STAGE.width), false);
  }
  load(hole: GolfHole) {
    if (this.course) { this.scene.remove(this.course.group); free(this.course.group); }
    this.horizon?.dispose();
    this.horizon = sky(hole);
    this.course = buildCourse(hole);
    this.frame = frameIsland(this.board, hole, this.course.boundary);
    this.scene.add(this.course.group);
  }
  ground(at: Spot) {
    const ray = new Raycaster();
    ray.setFromCamera(new Vector2(2 * at.x / STAGE.width - 1, 1 - 2 * at.y / STAGE.height), this.board);
    const point = ray.ray.intersectPlane(new Plane(new Vector3(0, 1, 0)), new Vector3());
    return point && { x: point.x, y: point.z };
  }
  draw({ point, from, height, yaw, yawAim, scale, club, power, range, ready, swing, sunk, roll, drop, left, seconds, tracking }: GolfFrame) {
    const { x, y } = point;
    const { flag, grid, hole, scenery, panorama } = this.course!;
    const ground = greenHeight(hole, x, y);
    const wide = this.overview, angle = wide ? this.frame.yaw : yaw;
    const putting = !wide && club === "putter" && left <= 36;
    grid.visible = putting && ready;
    grid.material.uniforms.seconds.value = seconds;
    const camera = wide ? this.board : this.camera;
    this.scene.background = wide ? null : this.horizon;
    this.scene.fog = wide ? null : this.fog;
    scenery.visible = wide; panorama.visible = !wide;
    if (wide) scale = this.frame.unit * 3.6;
    else {
      // Pitch down on short putts. Let the ball roll away from the player
      // instead of locking it at one point on the screen during the stroke.
      const tilt = .575 + (putting ? .44 * clamp(1 - left / 7, 0, 1) : 0);
      const followHeight = tracking ? 0 : height;
      const lag = followHeight * .66 + (putting || tracking ? Math.min(roll * .68, 3.8) : 0);
      const back = 64.35 * Math.cos(tilt) * scale + lag;
      // Keep the camera on its original line so the player sees the break.
      const sin = Math.sin(angle), cos = Math.cos(angle);
      const side = putting ? clamp((x - from.x) * cos + (y - from.y) * sin, -3, 3) : 0;
      this.camera.position.set(x - sin * back - cos * side, ground + 64.35 * Math.sin(tilt) * scale + followHeight * .69, y + cos * back - sin * side);
      this.camera.rotation.set(.245 - tilt, -angle, 0);
    }
    flag.visible = wide || (!putting && !drop && left > 3);
    flag.rotation.y = -angle;
    flag.scale.setScalar(wide ? this.frame.unit * 4.8 : Math.min(1, 1.9 * scale));
    // Distant, non-putting shots need a visible marker on a phone. On the
    // green the actual ball and cup keep the same proportions at every zoom.
    // Fade the extra size out near the rim so even a long chip fits inside.
    const fromCup = Math.hypot(height, x - flag.position.x, y - flag.position.z);
    const extra = Math.max(0, .88 * scale - GREENWAY.ball) * clamp((fromCup - 1) / 4, 0, 1);
    const radius = wide ? this.frame.unit * 4.5 : GREENWAY.ball + (putting ? 0 : extra);
    this.ball.visible = !sunk;
    this.ball.position.set(x, ground + radius + height - drop * (radius + .7), y);
    this.ball.scale.setScalar(radius * (wide ? 1 - drop : 1));
    this.ball.rotation.set(-roll / radius, -yawAim, 0, "YXZ");
    this.shadow.visible = !sunk && !drop;
    this.shadow.position.set(x + .21 * radius, ground + .018, y + .22 * radius);
    this.shadow.scale.setScalar(1.65 * radius * (1 + height / 42));
    this.shadow.material.opacity = .68 / (1 + height * .34);
    this.aim.visible = ready;
    if (ready) {
      this.aim.position.set(x, putting ? .014 : .16, y);
      this.aim.rotation.y = -yawAim;
      const n = Math.min(DOTS, Math.ceil(range / ((wide ? 2.45 : 5.2) * scale)));
      this.dots.count = n;
      for (let i = 0; i < n; i++) {
        // Space the dots evenly in perspective as they recede.
        const t = (i + 1) / n;
        const dist = wide ? range * t : range * t / (1 + (1 - t) * range / (85 * scale));
        const nearCup = Math.hypot(x + Math.sin(yawAim) * dist - flag.position.x, y - Math.cos(yawAim) * dist - flag.position.z) < GREENWAY.cup + .19;
        const r = wide ? scale * .42 : (putting ? .145 : .23) * scale + .0028 * dist;
        if (!wide && (nearCup || dist < radius * 2.2)) {
          this.dots.setMatrixAt(i, stamp.makeScale(0, 0, 0));
          continue;
        }
        const h = greenHeight(hole, x + Math.sin(yawAim) * dist, y - Math.cos(yawAim) * dist);
        this.dots.setMatrixAt(i, stamp.makeScale(r, r, r).setPosition(0, h + r * .45, -dist));
      }
      this.dots.instanceMatrix.needsUpdate = true;
      const distance = range * power / 100;
      this.puttMark.visible = putting && distance > .45;
      this.puttMark.position.set(0, greenHeight(hole, x + Math.sin(yawAim) * distance, y - Math.cos(yawAim) * distance) + .016, -distance);
      this.puttMark.scale.setScalar(.31 + distance * .015);
      this.center.visible = this.ring.visible = !putting && distance > (wide ? 3.4 : 5) * scale;
      this.ring.position.z = this.center.position.z = -distance;
      this.ring.scale.setScalar(wide ? scale * .71 : scale + distance * .007);
      this.center.scale.copy(this.ring.scale);
    }
    const { rig, pivot, shade } = this.club;
    rig.visible = !wide && (ready || swing < 1);
    if (rig.visible) {
      rig.position.set(x, ground, y);
      rig.rotation.y = -yawAim;
      rig.scale.setScalar(putting ? .235 : scale);
      this.club.set(club);
      // The head briefly rises behind the ball, then sweeps through the point of impact.
      const rest = putting ? .086 : -.32;
      const pull = putting ? .18 + power * .003 : .55;
      pivot.rotation.x = ready ? rest : swing < .55
        ? rest - Math.sin(swing * PI / 1.1) * pull
        : rest - pull + (swing - .55) / .45 * (pull + .30 - rest);
      shade.position.set(.27, .04, 4.6 - 8.7 * Math.sin(pivot.rotation.x));
    }
    const eye = wide ? camera.getWorldDirection(projected).multiplyScalar(-750).add(this.ball.position) : camera.position;
    clearSightline(wide ? scenery : panorama, eye, this.ball.position);
    this.renderer.render(this.scene, camera);
    projected.copy(flag.position); projected.y += flag.visible ? flag.scale.y * 10.5 : .65; projected.project(camera);
    return {
      yaw: angle,
      x: projected.z > 1 ? (Math.sin(yawAim - yaw) > 0 ? 7 : 93) : clamp((projected.x + 1) * 50, 9, 91),
      y: clamp((1 - projected.y) * 50, wide ? 16.5 : 25, 66),
    };
  }
  dispose() {
    free(this.scene);
    this.horizon?.dispose();
    this.renderer.dispose();
  }
}
