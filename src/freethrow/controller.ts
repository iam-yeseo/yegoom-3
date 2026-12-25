import { FREETHROW_RULES } from "../../shared/balance";
import { FRAME_DT, hoopMotion, simulateShot, type HoopMotion, type ShotFrame, type ShotInput, type ShotResult } from "../../shared/freethrow-physics";
import { reduced } from "../motion";
import { GESTURE, holdOffset, readGesture, type GestureOutcome, type GesturePoint } from "./gesture";
import { BALL_REST_RADIUS, FreeThrowRenderer, REST, STAGE, restBall, restScene, type BallState, type Scene } from "./render";
import type { FreeThrowSound } from "./sound";

/** What the hand is doing: a ball waits in it, it is being pulled, or the next
 * ball is on its way. Balls already thrown fly on by themselves. */
export type ThrowMode = "idle" | "holding" | "reloading";
export type HoopStage = HoopMotion["stage"];
export interface ThrowCallbacks {
  /** The first grab starts both the hoop and the official countdown. */
  onStart?(at: number): void;
  onStage?(stage: HoopStage): void;
  /** The release time is the same integer used for physics and server replay. */
  onThrow?(input: ShotInput, t: number): void;
  /** The outcome is visible: the ball went through or hit the floor. */
  onResult(result: ShotResult): void;
  /** The finger let go without a real flick, so the ball went back. */
  onCancel?(reason: Exclude<GestureOutcome, { shot: ShotInput }>["reason"]): void;
  onMode?(mode: ThrowMode): void;
}
const RETURN_MS = 260;
const RELEASE_BLEND = 0.16;
/** Sideways it takes most of the flight: pulled back at once, a ball thrown to the side
 * drew a straight line up the middle however far the swipe leaned. */
const SIDE_BLEND = 0.7;
const FADE_IN = 0.16;
const { durationMs, reloadMs } = FREETHROW_RULES;
interface Flight { result: ShotResult; start: number; release: { x: number; y: number }; decideAt: number; event: number; reported: boolean; state: BallState }
const FADE_BELOW = 1.05;

/** Owns the canvas: pointer input, the flight playback and the draw loop.
 * The loop only runs while something moves; a resting ball draws once. */
export class FreeThrowController {
  private renderer: FreeThrowRenderer;
  private scene: Scene = restScene();
  private mode: ThrowMode = "idle";
  private startedAt: number | null = null;
  private stage: HoopStage = 0;
  private pointer: number | null = null;
  private points: GesturePoint[] = [];
  private grabbed: GesturePoint | null = null;
  private flights: Flight[] = [];
  private reloadAt: number | null = null;
  private returning: { from: { x: number; y: number }; start: number } | null = null;
  private fadeStart: number | null = null;
  private effectsUntil = 0;
  private rimAt = -1;
  private netAt = -1;
  private frame = 0;
  private observer: ResizeObserver | null = null;
  private enabled = true;
  private destroyed = false;

  constructor(private canvas: HTMLCanvasElement, private sound: FreeThrowSound, private callbacks: ThrowCallbacks,
    private game: { slot: number; official: boolean; movingHoop: boolean }) {
    this.renderer = new FreeThrowRenderer(canvas, () => { if (!this.destroyed) this.paint(); });
    canvas.addEventListener("pointerdown", this.down);
    canvas.addEventListener("pointermove", this.move);
    canvas.addEventListener("pointerup", this.up);
    canvas.addEventListener("pointercancel", this.cancel);
    canvas.addEventListener("lostpointercapture", this.cancel);
    canvas.addEventListener("contextmenu", this.prevent);
    if (typeof ResizeObserver !== "undefined") {
      this.observer = new ResizeObserver(() => { this.rect = null; if (this.renderer.resize()) this.paint(); });
      this.observer.observe(canvas);
    }
    this.renderer.resize();
    this.paint();
  }
  get current() { return this.mode; }
  /** Balls still in the air. */
  get flying() { return this.flights.length; }
  /** Stops new throws (a dialog is open, the page is hidden…). */
  setEnabled(value: boolean) { this.enabled = value; if (!value) this.cancel(); }
  /** Throws without a gesture: used by tests and the keyboard. */
  shoot(input: ShotInput) {
    if (this.mode !== "idle" || !this.enabled) return;
    this.launch(input, { x: 0, y: 0 });
  }
  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.frame);
    this.observer?.disconnect();
    this.canvas.removeEventListener("pointerdown", this.down);
    this.canvas.removeEventListener("pointermove", this.move);
    this.canvas.removeEventListener("pointerup", this.up);
    this.canvas.removeEventListener("pointercancel", this.cancel);
    this.canvas.removeEventListener("lostpointercapture", this.cancel);
    this.canvas.removeEventListener("contextmenu", this.prevent);
  }

  private setMode(mode: ThrowMode) { if (this.mode !== mode) { this.mode = mode; this.callbacks.onMode?.(mode); } }
  private begin(now: number) {
    if (this.startedAt === null) {
      this.startedAt = now;
      this.callbacks.onStart?.(now);
    }
    return this.startedAt;
  }
  private prevent = (event: Event) => event.preventDefault();
  /** Client coordinates → stage units (stage heights) and logical pixels. */
  /** The canvas's place on screen, measured when a touch starts (and when it
   * resizes) instead of for every pointer sample of a swipe. */
  private rect: DOMRect | null = null;
  private bounds() { return this.rect ??= this.canvas.getBoundingClientRect(); }
  private stagePoint(event: PointerEvent): GesturePoint {
    const rect = this.bounds();
    const height = rect.height || STAGE.height;
    return { x: (event.clientX - rect.left) / height, y: (event.clientY - rect.top) / height, t: event.timeStamp };
  }
  private toPixels(point: { x: number; y: number }) {
    const rect = this.bounds();
    return { x: point.x * (rect.height || STAGE.height) * STAGE.width / (rect.width || STAGE.width), y: point.y * STAGE.height };
  }
  private down = (event: PointerEvent) => {
    if (!event.isPrimary || event.button > 0 || this.mode !== "idle" || !this.enabled) return;
    this.rect = null;
    const point = this.stagePoint(event), pixel = this.toPixels(point);
    // Only a touch on (or just around) the ball picks it up.
    if (Math.hypot(pixel.x - REST.x, pixel.y - REST.y) > BALL_REST_RADIUS * 1.8) return;
    event.preventDefault();
    // A ball still sliding back from a cancelled swipe can be grabbed again.
    this.returning = null; this.hand().offset = { x: 0, y: 0 };
    try { this.canvas.setPointerCapture(event.pointerId); } catch { /* Synthetic events. */ }
    this.pointer = event.pointerId; this.grabbed = point; this.points = [point];
    this.begin(performance.now());
    this.sound.activate(); this.sound.grab();
    this.setMode("holding");
    this.loop();
  };
  private move = (event: PointerEvent) => {
    if (event.pointerId !== this.pointer || this.mode !== "holding") return;
    const samples = typeof event.getCoalescedEvents === "function" ? event.getCoalescedEvents() : [];
    for (const sample of samples.length ? samples : [event]) this.points.push(this.stagePoint(sample));
    const last = this.points[this.points.length - 1]!;
    while (this.points.length > 2 && last.t - this.points[0]!.t > GESTURE.keepMs) this.points.shift();
    this.hand().offset = this.heldOffset(last);
  };
  /** The ball in the hand (there always is one while idle or holding). */
  private hand(): BallState { return this.scene.hand ??= restBall(); }
  private heldOffset(point: GesturePoint) {
    const offset = holdOffset(this.grabbed!, point);
    return { x: offset.x * STAGE.height, y: offset.y * STAGE.height };
  }
  private up = (event: PointerEvent) => {
    if (event.pointerId !== this.pointer || this.mode !== "holding") return;
    this.points.push(this.stagePoint(event));
    this.pointer = null;
    const outcome = readGesture(this.points);
    if (!outcome.shot) { this.callbacks.onCancel?.(outcome.reason); this.giveBack(); return; }
    this.launch(outcome.shot, this.hand().offset);
  };
  private cancel = () => {
    if (this.mode !== "holding") return;
    this.pointer = null;
    this.giveBack();
  };
  private giveBack() {
    this.returning = { from: { ...this.hand().offset }, start: performance.now() };
    this.setMode("idle");
    this.loop();
  }
  private launch(input: ShotInput, release: { x: number; y: number }) {
    const now = performance.now();
    const start = this.begin(now), elapsed = now - start;
    if (this.game.official && elapsed > durationMs) { this.giveBack(); return; }
    const t = Math.round(elapsed);
    const result = this.game.movingHoop ? simulateShot(input, t, this.game.slot) : simulateShot(input);
    const floor = result.events.find(event => event.type === "floor");
    const end = (result.frames.length - 1) * FRAME_DT;
    const decideAt = result.made ? result.madeAt! : floor?.t ?? end;
    this.flights.push({ result, start: start + t, release: { ...release }, decideAt, event: 0, reported: false, state: { ...restBall(), offset: { ...release } } });
    // The hand is empty until the next ball arrives; the one just thrown flies on by itself.
    this.scene.hand = null; this.returning = null; this.fadeStart = null;
    this.reloadAt = now + reloadMs;
    this.sound.activate(); this.sound.throw();
    this.callbacks.onThrow?.(result.input, t);
    this.setMode("reloading");
    this.loop();
  }
  private loop() {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(this.tick);
  }
  private tick = (now: number) => {
    let moving = this.mode === "holding";
    if (this.game.movingHoop && this.startedAt !== null) {
      const elapsed = Math.max(0, now - this.startedAt);
      const hoop = hoopMotion(elapsed, this.game.slot);
      this.scene.hoopX = hoop.x;
      // Even an idle hand must redraw while the hoop is moving. Once time
      // is up, remaining flights still advance the same clock until landing.
      if (!this.game.official || elapsed < durationMs) {
        moving = true;
        if (this.stage !== hoop.stage) { this.stage = hoop.stage; this.callbacks.onStage?.(hoop.stage); }
      }
    }
    if (this.returning && this.scene.hand) {
      const share = Math.max(0, Math.min(1, (now - this.returning.start) / RETURN_MS)), ease = 1 - (1 - share) ** 3;
      this.scene.hand.offset = { x: this.returning.from.x * (1 - ease), y: this.returning.from.y * (1 - ease) };
      if (share >= 1) this.returning = null; else moving = true;
    }
    if (this.flights.length) {
      this.flights = this.flights.filter(flight => this.fly(flight, now));
      this.scene.flying = this.flights.map(flight => flight.state);
      moving = true;
    }
    if (this.reloadAt !== null) {
      // The next ball appears in the hand.
      if (now >= this.reloadAt) { this.reloadAt = null; this.scene.hand = { ...restBall(), alpha: 0 }; this.fadeStart = now; this.setMode("idle"); }
      moving = true;
    }
    if (this.fadeStart !== null && this.scene.hand) {
      const share = Math.min(1, (now - this.fadeStart) / 1000 / FADE_IN);
      this.scene.hand.alpha = share;
      if (share >= 1) this.fadeStart = null; else moving = true;
    }
    const calm = reduced();
    this.scene.rimShake = calm || this.rimAt < 0 ? 0 : Math.max(0, 1 - (now - this.rimAt) / 350);
    this.scene.netAge = calm || this.netAt < 0 ? null : (now - this.netAt) / 1000;
    if (now < this.effectsUntil) moving = true;
    this.paint();
    if (moving) this.frame = requestAnimationFrame(this.tick);
  };
  /** Advances one ball's recorded flight; returns whether it is still playing. */
  private fly(flight: Flight, now: number): boolean {
    const { result, state } = flight;
    // A frame's timestamp is when the frame began, which can be a few ms before
    // the release that started this flight. Unclamped, that first frame asked
    // for a position before the flight (frames[-1]), threw, and stopped the
    // loop for good: the ball hung in the air and no more throws were possible.
    const t = Math.max(0, (now - flight.start) / 1000);
    const index = t / FRAME_DT, frames = result.frames;
    const base = Math.min(frames.length - 1, Math.floor(index)), next = Math.min(frames.length - 1, base + 1), share = Math.min(1, index - base);
    const a = frames[base]!, b = frames[next]!;
    const ball: ShotFrame = { x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share, z: a.z + (b.z - a.z) * share };
    const blend = Math.max(0, 1 - t / RELEASE_BLEND), side = Math.max(0, 1 - t / SIDE_BLEND);
    state.ball = ball;
    state.offset = { x: flight.release.x * side, y: flight.release.y * blend };
    state.spin = -t * 9;
    while (flight.event < result.events.length && result.events[flight.event]!.t <= t) {
      const event = result.events[flight.event++]!;
      if (event.type === "rim") { this.sound.rim(); this.rimAt = now; this.effectsUntil = Math.max(this.effectsUntil, now + 400); }
      else if (event.type === "board") this.sound.board();
      else if (event.type === "net") { this.sound.net(); this.netAt = now; this.effectsUntil = Math.max(this.effectsUntil, now + 1300); }
      else this.sound.floor();
    }
    // The stylised court has no real floor under the hoop, so a falling ball
    // fades out below hand height instead of bouncing in the painted lane.
    state.alpha = t < 0.3 ? 1 : Math.max(0, Math.min(1, (ball.y - FADE_BELOW) / 0.7));
    if (!flight.reported && t >= flight.decideAt) { flight.reported = true; this.callbacks.onResult(result); }
    if (index < frames.length - 1 && (state.alpha > 0 || !flight.reported)) return true;
    if (!flight.reported) { flight.reported = true; this.callbacks.onResult(result); }
    return false;
  }
  private paint() { this.renderer.draw(this.scene); }
}
