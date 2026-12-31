import type { ArcadeSound } from "../../arcade/sound";

/** Logical canvas size; the buffer is scaled by devicePixelRatio (max 2). */
export const STAGE = { width: 360, height: 560 } as const;
export interface Dot { x: number; y: number }

/** What every new sport's canvas shares, flat (StageGame) or in the round
 * (볼링): one finger, and a draw loop that rests when nothing moves. */
export abstract class FingerStage {
  protected enabled = true;
  protected destroyed = false;
  /** A game with a button of its own is held with two thumbs: either may land first. */
  protected anyFinger = false;
  private frame = 0;
  private pointer: number | null = null;
  private rect: DOMRect | null = null;
  private observer: ResizeObserver | null = null;

  constructor(protected readonly canvas: HTMLCanvasElement, protected readonly sound: ArcadeSound) {
    canvas.addEventListener("pointerdown", this.pointerDown);
    canvas.addEventListener("pointermove", this.pointerMove);
    canvas.addEventListener("pointerup", this.pointerUp);
    canvas.addEventListener("pointercancel", this.pointerLost);
    canvas.addEventListener("lostpointercapture", this.pointerLost);
    canvas.addEventListener("contextmenu", this.prevent);
    if (typeof ResizeObserver !== "undefined") {
      this.observer = new ResizeObserver(() => { this.rect = null; this.resize(); this.wake(); });
      this.observer.observe(canvas);
    }
    // After the subclass has set its own fields.
    queueMicrotask(() => { if (!this.destroyed) { this.resize(); this.wake(); } });
  }
  /** Stops new moves while a dialog is open or the page is hidden. */
  setEnabled(value: boolean) {
    if (value === this.enabled) return;
    this.enabled = value;
    if (!value) this.letGo();
    this.enabledChanged(value);
    this.wake();
  }
  protected enabledChanged(_value: boolean) { /* For games with a clock of their own. */ }
  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.frame);
    this.observer?.disconnect();
    this.canvas.removeEventListener("pointerdown", this.pointerDown);
    this.canvas.removeEventListener("pointermove", this.pointerMove);
    this.canvas.removeEventListener("pointerup", this.pointerUp);
    this.canvas.removeEventListener("pointercancel", this.pointerLost);
    this.canvas.removeEventListener("lostpointercapture", this.pointerLost);
    this.canvas.removeEventListener("contextmenu", this.prevent);
  }
  protected wake() {
    if (this.destroyed) return;
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(this.tick);
  }
  private tick = (now: number) => {
    if (this.destroyed) return;
    const moving = this.advance(now);
    this.render(now);
    if (moving) this.frame = requestAnimationFrame(this.tick);
  };

  /** Fits the drawing buffer to the canvas on the page. */
  protected abstract resize(): void;
  protected abstract render(now: number): void;
  /** Moves time on; whether anything will still move after this frame. */
  protected abstract advance(now: number): boolean;
  /** A finger came down: whether this game follows it. */
  protected abstract pressed(at: Dot, event: PointerEvent): boolean;
  protected dragged(_at: Dot, _event: PointerEvent) { /* A tap game has nothing to follow. */ }
  protected released(_at: Dot, _event: PointerEvent) { /* The same. */ }
  /** The touch ended without letting go on purpose. */
  protected dropped() { /* The same. */ }

  private prevent = (event: Event) => event.preventDefault();
  private dot(event: PointerEvent): Dot {
    const rect = this.rect ??= this.canvas.getBoundingClientRect();
    return { x: (event.clientX - rect.left) / (rect.width || STAGE.width) * STAGE.width, y: (event.clientY - rect.top) / (rect.height || STAGE.height) * STAGE.height };
  }
  private pointerDown = (event: PointerEvent) => {
    if (!event.isPrimary && !(this.anyFinger && this.pointer === null) || event.button > 0 || !this.enabled) return;
    this.rect = null;
    this.sound.activate();
    if (!this.pressed(this.dot(event), event)) return;
    event.preventDefault();
    try { this.canvas.setPointerCapture(event.pointerId); } catch { /* Synthetic events. */ }
    this.pointer = event.pointerId;
    this.wake();
  };
  private pointerMove = (event: PointerEvent) => {
    if (event.pointerId !== this.pointer) return;
    const samples = typeof event.getCoalescedEvents === "function" ? event.getCoalescedEvents() : [];
    for (const sample of samples.length ? samples : [event]) this.dragged(this.dot(sample), sample);
    this.wake();
  };
  private pointerUp = (event: PointerEvent) => {
    if (event.pointerId !== this.pointer) return;
    this.pointer = null;
    this.released(this.dot(event), event);
    this.wake();
  };
  private pointerLost = (event: PointerEvent) => { if (event.pointerId === this.pointer) this.letGo(); };
  private letGo() {
    if (this.pointer === null) return;
    this.pointer = null;
    this.dropped();
    this.wake();
  }
}

/** The flat sports: pictures over a painted-once backdrop. */
export abstract class StageGame<Picture extends string> extends FingerStage {
  protected readonly ctx: CanvasRenderingContext2D;
  protected readonly pictures: Partial<Record<Picture, HTMLImageElement>> = {};
  private backdrop: HTMLCanvasElement | null = null;
  private ratio = 1;

  constructor(canvas: HTMLCanvasElement, sound: ArcadeSound, art: Record<Picture, string>) {
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("이 브라우저에서는 경기장을 그릴 수 없어요.");
    super(canvas, sound);
    this.ctx = ctx;
    for (const key of Object.keys(art) as Picture[]) {
      const image = new Image();
      image.decoding = "async";
      image.onload = () => { this.pictures[key] = image; this.repaint(); };
      image.src = art[key];
    }
  }
  /** Draws the backdrop again, for a new lane or hole. */
  protected repaint() { this.backdrop = null; this.wake(); }
  protected render(now: number) {
    const { ctx } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    if (!this.backdrop) this.backdrop = this.paint();
    ctx.drawImage(this.backdrop, 0, 0);
    ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    this.draw(ctx, now);
  }
  private paint() {
    const layer = document.createElement("canvas");
    layer.width = this.canvas.width; layer.height = this.canvas.height;
    const ctx = layer.getContext("2d")!;
    ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    this.paintBackdrop(ctx);
    return layer;
  }
  protected resize() {
    const rect = this.canvas.getBoundingClientRect();
    const ratio = Math.min(2, window.devicePixelRatio || 1) * (rect.width ? rect.width / STAGE.width : 1);
    const width = Math.round(STAGE.width * ratio), height = Math.round(STAGE.height * ratio);
    if (width === this.canvas.width && height === this.canvas.height && ratio === this.ratio) return;
    this.canvas.width = width; this.canvas.height = height; this.ratio = ratio; this.backdrop = null;
  }

  /** What never changes until repaint(). */
  protected abstract paintBackdrop(ctx: CanvasRenderingContext2D): void;
  protected abstract draw(ctx: CanvasRenderingContext2D, now: number): void;
}

/** Little helpers every scene draws with. */
export function rounded(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number | number[], fill: string) {
  ctx.fillStyle = fill; ctx.beginPath(); ctx.roundRect(x, y, width, height, radius); ctx.fill();
}
export function oval(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, fill: string) {
  ctx.fillStyle = fill; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
}
export const mix = (from: number, to: number, share: number) => from + (to - from) * share;
export const ease = (share: number) => 1 - (1 - share) ** 3;
export const between = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
/** The app's own rounded letters, on a canvas. */
export const FONT = '"TmoneyRoundWind", "Pretendard Variable", system-ui, sans-serif';
