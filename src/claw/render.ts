import type { DollGrade } from "../../shared/balance";
import { MACHINE, CLAW, planDescent, type Board, type Doll, type SimulationFrame } from "../../shared/claw-physics";
import { dollImage, gradeOf } from "../../shared/dolls";
import { reduced } from "../motion";

export interface ClawArm { x: number; y: number; closed: number; velocity: number; swing: number; swingVelocity: number }
export interface RenderScene {
  mode: string;
  claw: ClawArm;
  view: Pick<SimulationFrame, "dolls" | "held" | "chute">;
  board: Board | null;
  prizeFlashUntil: number;
}
/** The same colours as in grade.css. */
const GRADE_LINE: Record<DollGrade, string> = { 1: "#A79FAE", 2: "#5E9BE6", 3: "#9B7AE8", 4: "#F2B632" };
/** The line around a doll that is not a common one, and the glow of a legendary one. */
const LINE = { width: 2.8, legendary: 3.4, glow: 9 };
/** A picture that did not arrive is asked for again after 2 and after 8 seconds. */
const RETRIES = 2;

/** Original cabinet geometry and doll layering, drawn with the app palette. */
export function createRenderer(canvas: HTMLCanvasElement, onInvalidate: () => void = () => {}) {
  // Every frame fully covers this canvas with the opaque cabinet background.
  // Avoid an unnecessary alpha surface and compositor synchronization; the
  // transparent offscreen layers below still use their normal alpha contexts.
  const context = canvas.getContext("2d", { alpha: false, desynchronized: true });
  if (!context) throw new Error("그림을 표시할 수 없어요. 브라우저를 다시 열어 주세요.");
  const ctx: CanvasRenderingContext2D = context;
  const { width: W, height: H } = MACHINE;
  let alive = true;
  let resolution = 1;
  const spriteCache = new Map<string, { surface: HTMLCanvasElement; width: number; height: number }>();
  const layers: HTMLCanvasElement[] = [];
  let staticLayers: { background: HTMLCanvasElement; panel: HTMLCanvasElement; flashingPanel: HTMLCanvasElement; track: HTMLCanvasElement } | null = null;
  let previousDolls: Doll[] | null = null;
  let inputIds: string[] = [];
  let sortedIndices: number[] = [];
  const sortedDolls: Doll[] = [];
  let plannedBoard: Board | null = null;
  let plannedX = NaN, plannedBottom = 0;
  const badges = new Map<DollGrade, { surface: HTMLCanvasElement; width: number; height: number }>();
  // Only the dolls that are in the machine are fetched, each of them once.
  const sprites = new Map<number, HTMLImageElement>();
  function spriteOf(type: number): HTMLImageElement {
    const known = sprites.get(type);
    if (known) return known;
    const image = new Image();
    let tries = 0;
    sprites.set(type, image);
    image.decoding = "async";
    image.onload = () => {
      if (!alive) return;
      for (const [key, cached] of spriteCache) if (key.startsWith(`${type}:`)) {
        cached.surface.width = cached.surface.height = 0;
        spriteCache.delete(key);
      }
      onInvalidate();
    };
    image.onerror = () => {
      if (!alive) return;
      onInvalidate();
      if (tries < RETRIES) setTimeout(() => { if (alive) image.src = dollImage(type); }, 2000 * 4 ** tries++);
    };
    image.src = dollImage(type);
    return image;
  }
  function disposeSprites() {
    for (const cache of [spriteCache, badges]) {
      for (const cached of cache.values()) cached.surface.width = cached.surface.height = 0;
      cache.clear();
    }
  }
  function disposeLayers() {
    for (const layer of layers) layer.width = layer.height = 0;
    layers.length = 0;
    staticLayers = null;
  }
  function layer(paint: (target: CanvasRenderingContext2D) => void) {
    const surface = document.createElement("canvas");
    surface.width = canvas.width; surface.height = canvas.height;
    const target = surface.getContext("2d")!;
    target.setTransform(surface.width / W, 0, 0, surface.height / H, 0, 0);
    paint(target);
    layers.push(surface);
    return surface;
  }
  function background(target: CanvasRenderingContext2D) {
    target.fillStyle = '#E3F1FC'; target.fillRect(0, 0, W, H);
    target.fillStyle = '#D8CCF7'; target.fillRect(0, H - 28, W, 28);
    target.strokeStyle = '#3A3340'; target.lineWidth = 3;
    target.beginPath(); target.moveTo(0, H - 28); target.lineTo(W, H - 28); target.stroke();
    target.fillStyle = 'rgba(255,255,255,.11)';
    for (const [x, y, size] of [[80, 130, 5], [470, 85, 6], [420, 210, 4], [205, 100, 3]]) {
      target.beginPath(); target.arc(x, y, size, 0, Math.PI * 2); target.fill();
    }
  }
  function panel(target: CanvasRenderingContext2D, flash: boolean) {
    roundRect(target, 9, H - 100, 104, 92, 10, flash ? '#FFD866' : '#7C7383', '#3A3340', 4);
    roundRect(target, 18, H - 91, 86, 35, 7, '#3A3340');
    target.fillStyle = flash ? '#3A3340' : '#FFF9EE'; target.font = '800 13px TmoneyRoundWind, sans-serif'; target.textAlign = 'center';
    target.fillText('PRIZE OUT', 61, H - 26);
    target.fillStyle = '#F47C66'; target.beginPath(); target.moveTo(53, H - 49); target.lineTo(69, H - 49); target.lineTo(61, H - 39); target.closePath(); target.fill();
    roundRect(target, 114, H - MACHINE.dividerHeight, 9, MACHINE.dividerHeight, 3, '#8FD9C0', '#3A3340', 2);
    target.fillStyle = '#B9A3F0'; target.beginPath(); target.ellipse(358, H - 7, 217, 8, 0, 0, Math.PI * 2); target.fill();
  }
  function track(target: CanvasRenderingContext2D) {
    roundRect(target, 14, 4, W - 28, 14, 4, '#C9DDF0', '#3A3340', 3);
    target.strokeStyle = '#FFF9EE'; target.lineWidth = 3; target.beginPath(); target.moveTo(20, 8); target.lineTo(W - 20, 8); target.stroke();
  }
  function cabinet() {
    return staticLayers ??= {
      background: layer(background), panel: layer(target => panel(target, false)),
      flashingPanel: layer(target => panel(target, true)), track: layer(track),
    };
  }
  function drawLayer(surface: HTMLCanvasElement, top: number, bottom: number) {
    // Copy only the strip containing artwork. Integer backing-pixel boundaries
    // and matching destinations preserve the original 1:1 sample alignment.
    const scale = surface.height / H;
    const first = Math.max(0, Math.floor(top * scale));
    const last = Math.min(surface.height, Math.ceil(bottom * scale));
    ctx.drawImage(surface, 0, first, surface.width, last - first, 0, first / scale, W, (last - first) / scale);
  }
  function orderedDolls(dolls: Doll[]) {
    if (dolls === previousDolls) return sortedDolls;
    const sameIds = dolls.length === inputIds.length && dolls.every((doll, index) => doll.id === inputIds[index]);
    if (!sameIds) {
      inputIds = dolls.map(doll => doll.id);
      sortedIndices = dolls.map((_, index) => index);
    }
    // Frames often contain new objects whose relative height order did not
    // change. Keep their indices and update references without sorting again.
    let ordered = sameIds;
    for (let i = 1; ordered && i < sortedIndices.length; i++) {
      const before = sortedIndices[i - 1], after = sortedIndices[i];
      ordered = dolls[before].y < dolls[after].y || dolls[before].y === dolls[after].y && before < after;
    }
    if (!ordered) sortedIndices.sort((a, b) => dolls[a].y - dolls[b].y || a - b);
    sortedDolls.length = dolls.length;
    for (let i = 0; i < sortedIndices.length; i++) sortedDolls[i] = dolls[sortedIndices[i]];
    previousDolls = dolls;
    return sortedDolls;
  }
  function descentBottom(board: Board, x: number) {
    if (board !== plannedBoard || x !== plannedX) {
      plannedBottom = planDescent(board, x).bottom;
      plannedBoard = board; plannedX = x;
    }
    return plannedBottom;
  }
  function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill?: string, stroke?: string, line = 2) {
    ctx.beginPath(); ctx.roundRect(x, y, w, h, r);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = line; ctx.stroke(); }
  }

  /** The shape of a doll in the colour of its grade, laid all around where the doll will be. */
  function outline(target: CanvasRenderingContext2D, sprite: HTMLImageElement, dw: number, dh: number, grade: DollGrade, line: number) {
    const shape = document.createElement("canvas");
    shape.width = Math.ceil(dw * resolution); shape.height = Math.ceil(dh * resolution);
    const paint = shape.getContext("2d")!;
    paint.drawImage(sprite, 0, 0, shape.width, shape.height);
    paint.globalCompositeOperation = "source-in";
    paint.fillStyle = GRADE_LINE[grade]; paint.fillRect(0, 0, shape.width, shape.height);
    target.save();
    if (grade === 4) { target.shadowColor = "#FFD34D"; target.shadowBlur = LINE.glow * resolution; }
    for (let i = 0; i < 20; i++) {
      const angle = i / 20 * Math.PI * 2;
      target.drawImage(shape, Math.cos(angle) * line - dw / 2, Math.sin(angle) * line - dh / 2, dw, dh);
    }
    target.restore();
    shape.width = shape.height = 0;
  }
  function star(target: CanvasRenderingContext2D, x: number, y: number, radius: number) {
    target.beginPath();
    for (let i = 0; i < 10; i++) {
      const angle = -Math.PI / 2 + i * Math.PI / 5, reach = i % 2 ? radius * .5 : radius;
      target.lineTo(x + Math.cos(angle) * reach, y + Math.sin(angle) * reach);
    }
    target.closePath(); target.fill(); target.lineJoin = "round"; target.lineWidth = 1.2; target.stroke();
  }
  /** The stars of a grade on a white pill. A doll carries it upright, however it lies. */
  function badge(d: Doll) {
    const grade = gradeOf(d.type);
    if (!grade) return;
    let cached = badges.get(grade);
    if (!cached) {
      const step = 9.4, w = grade === 1 ? 13.2 : grade * step + 9, h = grade === 1 ? 13.2 : 15, edge = 2;
      const surface = document.createElement("canvas");
      surface.width = Math.ceil((w + edge * 2) * resolution); surface.height = Math.ceil((h + edge * 2) * resolution);
      const target = surface.getContext("2d")!;
      target.setTransform(resolution, 0, 0, resolution, surface.width / 2, surface.height / 2);
      roundRect(target, -w / 2, -h / 2, w, h, h / 2, "#FFFFFF", grade === 1 ? undefined : GRADE_LINE[grade], 1.8);
      target.fillStyle = target.strokeStyle = GRADE_LINE[grade];
      for (let i = 0; i < grade; i++) star(target, (i - (grade - 1) / 2) * step, .4, grade === 1 ? 3.9 : 4.5);
      cached = { surface, width: surface.width / resolution, height: surface.height / resolution };
      badges.set(grade, cached);
    }
    const y = Math.min(d.y + (d.radius ?? MACHINE.radius) * .98, H - 11);
    ctx.drawImage(cached.surface, d.x - cached.width / 2, y - cached.height / 2, cached.width, cached.height);
  }

  function drawDoll(d: Doll) {
    const radius = d.radius ?? MACHINE.radius;
    const key = `${d.type}:${radius}`;
    let cached = spriteCache.get(key);
    if (!cached) {
      const surface = document.createElement("canvas");
      const sprite = spriteOf(d.type), grade = gradeOf(d.type) ?? 1;
      const ratio = sprite.naturalWidth && sprite.naturalHeight ? sprite.naturalWidth / sprite.naturalHeight : 1;
      const size = radius * 2.3;
      const dw = ratio >= 1 ? size : size * ratio;
      const dh = ratio >= 1 ? size / ratio : size;
      // The old five-pixel shadow is baked once at the current display scale.
      // Padding keeps its blur from clipping at every sprite's rectangle edge.
      const line = grade === 1 ? 0 : grade === 4 ? LINE.legendary : LINE.width;
      const padding = 14 / resolution + line + (grade === 4 ? LINE.glow : 0);
      const width = dw + padding * 2, height = dh + padding * 2;
      surface.width = Math.max(1, Math.ceil(width * resolution));
      surface.height = Math.max(1, Math.ceil(height * resolution));
      const target = surface.getContext("2d")!;
      target.setTransform(resolution, 0, 0, resolution, surface.width / 2, surface.height / 2);
      if (sprite.complete && sprite.naturalWidth) {
        if (line) outline(target, sprite, dw, dh, grade, line);
        target.shadowColor = 'rgba(58,51,64,.16)'; target.shadowBlur = 5; target.shadowOffsetY = 4;
        target.drawImage(sprite, -dw / 2, -dh / 2, dw, dh);
      } else {
        target.font = `${radius * 1.65}px system-ui`; target.textAlign = 'center'; target.textBaseline = 'middle'; target.fillText('🧸', 0, 0);
      }
      cached = { surface, width: surface.width / resolution, height: surface.height / resolution };
      spriteCache.set(key, cached);
    }
    ctx.save(); ctx.translate(d.x, d.y); ctx.rotate(d.angle ?? 0);
    ctx.drawImage(cached.surface, -cached.width / 2, -cached.height / 2, cached.width, cached.height);
    ctx.restore();
  }

  function draw(time: number, scene: RenderScene) {
    if (!alive) return;
    const { view, claw, mode, board, prizeFlashUntil } = scene;
    const quiet = reduced();
    const cached = cabinet();
    ctx.drawImage(cached.background, 0, 0, W, H);
    // Preserve the original occlusion: chute prizes sit behind the front panel.
    for (const doll of view.chute) drawDoll(doll);
    const flash = !quiet && time < prizeFlashUntil && Math.floor(time / 120) % 2 === 0;
    // The divider begins at y160; two pixels leave room for its stroke.
    drawLayer(flash ? cached.flashingPanel : cached.panel, H - MACHINE.dividerHeight - 2, H);
    for (const doll of orderedDolls(view.dolls)) drawDoll(doll);
    for (const doll of orderedDolls(view.dolls)) badge(doll);

    // Where the claw would land: a soft spot of light, the way a cabinet lamp casts it.
    if (mode === 'ready' && board) {
      const bottom = descentBottom(board, claw.x);
      ctx.fillStyle = 'rgba(255,249,238,.45)';
      ctx.beginPath(); ctx.ellipse(claw.x * W, bottom + CLAW.body + 4, 18, 5, 0, 0, Math.PI * 2); ctx.fill();
    }

    // Static track stays above the dolls; the carriage and cable move below it.
    // The top rail's outer stroke ends at y19.5, below this conservative edge.
    drawLayer(cached.track, 0, 22);
    const cx = claw.x * W, cy = claw.y;
    roundRect(ctx, cx - 22, 0, 44, 24, 5, '#FFF9EE', '#3A3340', 3);
    ctx.strokeStyle = '#3A3340'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(cx, 22); ctx.lineTo(cx, cy); ctx.stroke();
    ctx.strokeStyle = '#FFF9EE'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(cx - 1, 22); ctx.lineTo(cx - 1, cy); ctx.stroke();

    if (view.held) { drawDoll(view.held); badge(view.held); }
    // The hook rocks around its suspension while the carriage accelerates/coasts.
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(quiet ? 0 : claw.swing); ctx.translate(-cx, -cy);
    const spread = 38 - 17 * claw.closed;
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(cx + side * 14, cy + 21);
      ctx.quadraticCurveTo(cx + side * (spread + 16), cy + 44, cx + side * spread, cy + 65);
      ctx.quadraticCurveTo(cx + side * (spread - 5), cy + 76, cx + side * (spread - 14), cy + 80 - claw.closed * 7);
      ctx.strokeStyle = '#3A3340'; ctx.lineWidth = 8; ctx.lineCap = 'round'; ctx.stroke();
      ctx.strokeStyle = '#FFF9EE'; ctx.lineWidth = 4; ctx.stroke();
    }
    ctx.beginPath(); ctx.moveTo(cx, cy + 24); ctx.lineTo(cx + 6, cy + 60); ctx.lineTo(cx + 2, cy + 69);
    ctx.strokeStyle = '#7C7383'; ctx.lineWidth = 5; ctx.stroke();
    roundRect(ctx, cx - 25, cy, 50, 29, 7, '#FFF9EE', '#3A3340', 4);
    ctx.fillStyle = mode === 'ready' || mode === 'descending' ? (!quiet && Math.floor(time / 300) % 2 ? '#FFD866' : '#F47C66') : '#FFD866';
    ctx.beginPath(); ctx.arc(cx - 12, cy + 12, 4, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function resize() {
    if (!alive) return;
    const bounds = canvas.getBoundingClientRect();
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(bounds.width * ratio));
    const height = Math.max(1, Math.round(bounds.height * ratio));
    resolution = Math.max(width / W, height / H);
    const changed = canvas.width !== width || canvas.height !== height;
    if (changed) {
      canvas.width = width; canvas.height = height;
      disposeSprites();
      disposeLayers();
    }
    ctx.setTransform(width / W, 0, 0, height / H, 0, 0);
    if (changed) {
      // An opaque backing store starts black after resize. Paint the cabinet's
      // base before the next animation frame so it cannot flash through.
      ctx.fillStyle = '#E3F1FC'; ctx.fillRect(0, 0, W, H);
      onInvalidate();
    }
  }
  resize();
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  window.addEventListener("resize", resize);
  // Text in the cached chute panel must use the loaded app font, even if the
  // controller has already stopped its idle animation loop.
  void document.fonts?.ready.then(() => {
    if (!alive) return;
    disposeLayers();
    disposeSprites();
    onInvalidate();
  });
  /** Fetches what a machine will show before it is shown. */
  function prepare(dolls: readonly Pick<Doll, "type">[]) { if (alive) for (const { type } of dolls) spriteOf(type); }
  return { draw, resize, prepare, destroy() {
    alive = false;
    observer.disconnect(); window.removeEventListener("resize", resize);
    for (const image of sprites.values()) { image.onload = null; image.onerror = null; }
    disposeSprites(); disposeLayers();
  } };
}
