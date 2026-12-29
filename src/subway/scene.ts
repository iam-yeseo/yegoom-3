import {
  Color, DirectionalLight, FogExp2, Group, HemisphereLight, InstancedMesh, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene,
  SpotLight, Texture, TextureLoader, SRGBColorSpace, Vector2, Vector3, WebGLRenderer,
} from "three";
import type { SubwayCourse } from "../../shared/subway-engine";
import { STAGE } from "./art";
import { buildLandscape } from "./landscape";
import { buildPlatform } from "./platform";
import { painted, Scenery } from "./scenery";
import { buildTrack } from "./track";
import { buildTrain } from "./train";
import { buildTunnel } from "./tunnel";

const LIGHTING = {
  river: { sky: 0xffecd5, ground: 0x96869b, sun: 0xffc580, haze: 0xffcd9b, density: 0.0042 },
  coast: { sky: 0xddf4ff, ground: 0x949687, sun: 0xfff9dc, haze: 0xd2eef6, density: 0.0033 },
  city:  { sky: 0x9faee8, ground: 0x736384, sun: 0xffac95, haze: 0x606292, density: 0.0043 },
  metro: { sky: 0xc3e2ff, ground: 0x738195, sun: 0xc6e6ff, haze: 0x0b1929, density: 0.012 },
  vault: { sky: 0xffd996, ground: 0x98614a, sun: 0xffc382, haze: 0x1a1210, density: 0.014 },
  depot: { sky: 0xffe6bd, ground: 0x708679, sun: 0xffca91, haze: 0x081719, density: 0.013 },
};

export class SubwayScene {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(66, STAGE.width / STAGE.height, 0.12, 730);
  private train = new Group();
  private headlight: SpotLight | null = null;
  private sky: Texture<HTMLImageElement> | null = null;
  private disposed = false;
  private look = new Vector3();
  onPicture: (() => void) | null = null;

  constructor(private canvas: HTMLCanvasElement, private view: HTMLElement, private course: SubwayCourse) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    try {
      const world = new Scenery(course, () => this.onPicture?.());
      this.scene.add(world.root);
      buildTrack(world);
      if (course.route.underground) {
        buildTunnel(world);
        this.lightScene(null);
      } else {
        this.lightScene(buildLandscape(world));
      }
      world.flush();
      this.train = buildTrain(course);
      const shade = painted(128, 512, ctx => {
        const gradient = ctx.createLinearGradient(0, 0, 128, 0);
        gradient.addColorStop(0, "#05081100"); gradient.addColorStop(0.23, "#050811cf");
        gradient.addColorStop(0.77, "#050811cf"); gradient.addColorStop(1, "#05081100");
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, 128, 512);
        ctx.globalCompositeOperation = "destination-in";
        const fade = ctx.createLinearGradient(0, 0, 0, 512);
        fade.addColorStop(0, "#0000"); fade.addColorStop(0.022, "#000");
        fade.addColorStop(0.96, "#000"); fade.addColorStop(1, "#0000");
        ctx.fillStyle = fade;
        ctx.fillRect(0, 0, 128, 512);
      });
      const shadow = world.panel(new MeshBasicMaterial({ map: shade, transparent: true, depthWrite: false }),
        0, 0.174, 29, 3.56, 61.5, 0, -Math.PI / 2);
      this.train.add(shadow);
      this.scene.add(buildPlatform(course), this.train);
      this.resize();
    } catch (failure) {
      this.dispose();
      throw failure;
    }
  }

  private lightScene(water: MeshBasicMaterial | null) {
    const { id, underground } = this.course.route;
    const { sky, ground, sun, haze, density } = LIGHTING[id];
    this.scene.background = new Color(haze);
    this.scene.fog = new FogExp2(haze, density);
    // Less than 0.2% contrast survives beyond this distance.
    this.camera.far = 2.55 / density;
    this.camera.updateProjectionMatrix();
    this.scene.add(new HemisphereLight(sky, ground, underground ? 1.6 : id === "city" ? 2.2 : 2.45));
    const key = new DirectionalLight(sun, underground ? 1.1 : id === "city" ? 0.86 : 2.13);
    key.position.set(-6, id === "river" ? 3.8 : 8, -5);
    this.scene.add(key);
    if (!underground) {
      this.sky = new TextureLoader().load(`/subway/world/${id}.webp`, texture => {
        if (this.disposed) return;
        texture.colorSpace = SRGBColorSpace;
        this.scene.background = texture;
        if (water) water.opacity = 0.22;
        this.onPicture?.();
      });
    }
    if (underground || id === "city") {
      const lamp = this.headlight = new SpotLight(0xfff1d7, 24, 43, 0.52, 0.88, 0.74);
      this.scene.add(lamp, lamp.target);
    }
  }

  resize(): boolean {
    const canvas = this.canvas.getBoundingClientRect(), frame = this.view.getBoundingClientRect();
    const width = Math.max(1, Math.round(canvas.width)), height = Math.max(1, Math.round(canvas.height));
    // Bound the cost of a full-screen WebGL buffer on high-density displays.
    const ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(2_000_000 / (width * height)));
    const size = this.renderer.getSize(new Vector2());
    const resized = size.x !== width || size.y !== height || this.renderer.getPixelRatio() !== ratio;
    if (resized) {
      this.renderer.setPixelRatio(ratio);
      this.renderer.setSize(width, height, false);
    }
    // Aim through the clear part of the screen, including the left column in
    // landscape. A shifted frustum keeps verticals straight and the HUD fixed.
    const fullHeight = Math.max(1, Math.min(height, frame.height * 1.5));
    const focusX = frame.left - canvas.left + frame.width / 2;
    const focusY = Math.min(height / 2, frame.top - canvas.top + frame.height * 0.6);
    const dx = width / 2 - focusX, dy = fullHeight / 2 - focusY;
    const previous = this.camera.view;
    if (!resized && previous && previous.fullHeight === fullHeight && previous.offsetX === dx && previous.offsetY === dy) return false;
    this.camera.setViewOffset(width, fullHeight, dx, dy, width, height);
    return true;
  }

  drawCab(x: number, brake: number, sway: number) {
    this.train.visible = false;
    const rock = Math.sin(x * 0.22) * 0.004 * sway, bob = Math.sin(x * 0.5) * 0.0025 * sway;
    // Keep the stripe above the desk even when the bumper reaches it.
    // Use a fixed setback so apparent speed tracks the simulation throughout.
    this.camera.position.set(-0.45 + rock, 2.75 + bob, -x + 7);
    this.camera.rotation.set(-0.05 - brake * 0.006, 0, rock * 0.25);
    this.render(x, 66);
  }

  drawStop(x: number, progress: number) {
    const ease = 1 - (1 - progress) ** 3;
    this.train.visible = true;
    this.train.position.z = -x;
    const error = Math.max(-7, Math.min(3, x - this.course.distance));
    const aim = -x + error / 2, back = 9 + Math.max(0, -error) * 0.7;
    // Stay below the catenary even on the first frame in a tunnel.
    this.camera.position.set(-2.06 + ease * 0.13, 4.21 - ease * 0.91, aim - back - (1 - ease) * 6);
    this.look.set(0.25, 1.7, aim + 1.5);
    this.camera.lookAt(this.look);
    this.render(x, 52);
  }

  private render(x: number, fov: number) {
    if (this.camera.fov !== fov) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    if (this.sky?.image) {
      // The distant skyline sits at infinity. Crop the image to the actual
      // viewport without stretching it, keeping its horizon at eye level.
      const aspect = this.sky.image.width / this.sky.image.height;
      const view = this.camera.view!;
      const screenAspect = view.width / view.height;
      const height = Math.min(fov === 66 ? 0.65 : 0.49, aspect / screenAspect);
      const width = height * screenAspect / aspect;
      const direction = this.camera.getWorldDirection(this.look);
      const pitch = direction.y / (2 * Math.tan(fov * Math.PI / 360));
      const horizon = 1 - ((0.5 + pitch) * view.fullHeight - view.offsetY) / view.height;
      this.sky.repeat.set(width, height);
      const level = this.course.route.id === "coast" ? 0.4 : 0.36;
      this.sky.offset.set((1 - width) * 0.43, level - horizon * height);
    }
    if (this.headlight) {
      this.headlight.position.set(0, 1.62, -x - 0.5);
      this.headlight.target.position.set(0, 0.15, -x - 12);
    }
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.disposed = true;
    this.onPicture = null;
    const resources = new Set<{ dispose(): void }>();
    this.scene.traverse(node => {
      if (!(node instanceof Mesh)) return;
      if (node instanceof InstancedMesh) resources.add(node);
      resources.add(node.geometry);
      for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
        resources.add(material);
        if (material.map) resources.add(material.map);
      }
    });
    this.sky?.dispose();
    for (const item of resources) item.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
