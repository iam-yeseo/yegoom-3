import {
  EB_NOTCH, SUBWAY_TICK_MS, SUBWAY_WORLD, subwayResult, subwayStart, subwayStep, type SubwayCourse, type SubwayInput, type SubwayResult, type SubwayState,
} from "../../shared/subway-engine";
import { reduced } from "../motion";
import { SubwayScene } from "./scene";
import type { SubwaySound } from "./sound";

export type SubwayMode = "idle" | "countdown" | "running" | "stopped" | "done";
export interface SubwayHud {
  speedKmh: number;
  /** Metres from the train's front to the stop mark (negative once past it). */
  remaining: number;
  /** Seconds until the emergency brake is applied for the player. */
  timeLeft: number;
  /** Brake force in effect, as a share of the emergency brake's (0–1). */
  brake: number;
  notch: number;
  /** The time limit has passed: the handle no longer answers. */
  forced: boolean;
}
export interface SubwayCallbacks {
  onState?(state: { mode: SubwayMode; notch: number; forced: boolean }): void;
  /** Every frame while the train moves: numbers for the driver's desk. */
  onHud?(hud: SubwayHud): void;
  /** The train stands (or ran through): the run's record is complete. */
  onStop(result: SubwayResult, inputs: SubwayInput[]): void;
  /** The view from outside has been shown: time for the result. */
  onFinish?(): void;
}
export const COUNTDOWN_MS = 2200;
/** How long the outside view swings in before the result appears. */
const STOP_SHOT_MS = 2400, STOP_HOLD_MS = 700;
/** A frame gap longer than this is a stall (a hidden or frozen tab): the train does not jump ahead. */
const STALL_MS = 500;

/** Owns the canvas: the run's clock, the brake handle, the engine steps and the
 * draw loop. The engine advances in fixed ticks on the same clock that records
 * each handle move, so the stop the player sees is exactly the one the server
 * simulates again. */
export class SubwayController {
  private scene: SubwayScene;
  private state: SubwayState;
  private inputs: SubwayInput[] = [];
  private mode: SubwayMode = "idle";
  /** performance.now() of tick 0; moved forward by pauses. */
  private origin = 0;
  private countdownUntil = 0;
  private stoppedAt = 0;
  private forced = false;
  private result: SubwayResult | null = null;
  private last = 0;
  private frame = 0;
  private observer: ResizeObserver | null = null;
  private paused = false;
  private destroyed = false;

  constructor(canvas: HTMLCanvasElement, view: HTMLElement, desk: HTMLElement, private course: SubwayCourse, private sound: SubwaySound, private callbacks: SubwayCallbacks) {
    this.scene = new SubwayScene(canvas, view, desk, course);
    try {
      this.scene.onPicture = () => { if (!this.destroyed && (this.paused || this.mode === "idle" || this.mode === "done")) this.paint(performance.now()); };
      this.state = subwayStart(course);
      if (typeof ResizeObserver !== "undefined") {
        this.observer = new ResizeObserver(() => { if (this.scene.resize()) this.paint(performance.now()); });
        this.observer.observe(canvas);
        this.observer.observe(view);
        this.observer.observe(desk);
      }
      this.paint(performance.now());
    } catch (failure) {
      this.observer?.disconnect();
      this.scene.dispose();
      throw failure;
    }
  }
  get current() { return this.mode; }
  get notch() { return this.state.notch; }
  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.frame);
    this.sound.quiet();
    this.observer?.disconnect();
    this.scene.dispose();
  }
  /** Rolls in for a moment, then the run's clock starts. */
  run() {
    const now = performance.now();
    this.countdownUntil = now + COUNTDOWN_MS;
    this.paused = false;
    this.sound.start();
    this.setMode("countdown");
    this.loop();
  }
  /** Moves the brake handle to `notch`. `at` is the input event's time: the move
   * lands on the tick the player made it, even when a frame was slow to answer. */
  setNotch(notch: number, at = performance.now()): boolean {
    const next = Math.max(0, Math.min(EB_NOTCH, Math.round(notch)));
    if (this.mode !== "running" || this.paused || this.forced || next === this.state.notch || this.inputs.length >= SUBWAY_WORLD.maxInputs) return false;
    const now = performance.now();
    // Catch the engine up to that instant first (it never runs backwards).
    this.advance(at <= now && now - at < 1000 ? at : now);
    if (this.state.done) return false;
    const lastInput = this.inputs[this.inputs.length - 1];
    if (lastInput && lastInput[0] === this.state.tick) lastInput[1] = next; else this.inputs.push([this.state.tick, next]);
    this.state.notch = next;
    this.sound.notch(next, next === EB_NOTCH);
    this.emit();
    return true;
  }
  /** One notch toward the emergency brake (+1) or toward N (−1). */
  stepNotch(delta: number, at?: number): boolean { return this.setNotch(this.state.notch + delta, at); }
  /** The page was hidden: the train and its clock freeze. */
  pause() {
    if (this.paused || (this.mode !== "countdown" && this.mode !== "running")) return;
    if (this.mode === "running") this.advance(performance.now());
    this.paused = true;
    this.sound.quiet();
    cancelAnimationFrame(this.frame);
  }
  /** Back again: a short roll-in, then the clock continues from the same tick. */
  resume() {
    if (!this.paused) return;
    this.paused = false;
    if (this.state.done) { this.loop(); return; }
    this.countdownUntil = performance.now() + COUNTDOWN_MS;
    this.setMode("countdown");
    this.loop();
  }

  private setMode(mode: SubwayMode) { this.mode = mode; this.emit(); }
  private emit() { this.callbacks.onState?.({ mode: this.mode, notch: this.state.notch, forced: this.forced }); }
  private loop() {
    cancelAnimationFrame(this.frame);
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.tick);
  }
  /** Steps the engine up to `now`. */
  private advance(now: number) {
    const target = Math.floor((now - this.origin) / SUBWAY_TICK_MS);
    while (!this.state.done && this.state.tick < target) {
      if (!this.forced && this.state.tick >= this.course.limitTicks) { this.forced = true; this.sound.alarm(); this.emit(); }
      subwayStep(this.state, this.course);
    }
    if (this.state.done && !this.result) {
      this.result = subwayResult(this.state, this.course);
      this.stoppedAt = now;
      this.sound.quiet();
      if (this.result.kind !== "pass") this.sound.stopped(Math.abs(this.result.errorCm) <= 30);
      this.setMode("stopped");
      this.callbacks.onStop(this.result, this.inputs.map(([tick, notch]) => [tick, notch]));
    }
  }
  private tick = (now: number) => {
    if (this.paused || this.destroyed) return;
    const gap = now - this.last;
    this.last = now;
    if (this.mode === "countdown" && now >= this.countdownUntil) {
      // The clock continues from the tick the train is on (0 at the very start).
      this.origin = now - this.state.tick * SUBWAY_TICK_MS;
      this.setMode("running");
    } else if (this.mode === "running") {
      if (gap > STALL_MS) this.origin += gap - SUBWAY_TICK_MS;
      this.advance(now);
    }
    this.paint(now);
    if (this.mode === "stopped" && now - this.stoppedAt >= (this.result?.kind === "pass" ? STOP_HOLD_MS : STOP_SHOT_MS + STOP_HOLD_MS)) {
      this.setMode("done");
      this.callbacks.onFinish?.();
      return;
    }
    this.frame = requestAnimationFrame(this.tick);
  };
  private paint(now: number) {
    const { state, course } = this;
    const calm = reduced();
    if (this.mode === "stopped" || this.mode === "done") {
      if (this.result && this.result.kind !== "pass") {
        this.scene.drawStop(state.x, calm ? 1 : Math.min(1, (now - this.stoppedAt) / STOP_SHOT_MS));
      } else this.scene.drawCab(state.x, 0, 0);
      this.hud();
      return;
    }
    // Before the clock starts the train rolls in at its entry speed; between ticks it keeps its speed.
    const x = this.mode === "countdown" && state.tick === 0 ? -course.speed * Math.max(0, this.countdownUntil - now) / 1000
      : this.mode === "running" ? state.x + state.v * Math.max(0, Math.min(SUBWAY_TICK_MS, now - this.origin - state.tick * SUBWAY_TICK_MS)) / 1000
        : state.x;
    this.scene.drawCab(x, state.brake, calm ? 0 : Math.min(1, state.v / 15));
    if (!this.paused && (this.mode === "running" || this.mode === "countdown")) {
      this.sound.run(state.v, state.brake, this.forced ? EB_NOTCH : state.notch);
    }
    this.hud();
  }
  private hud() {
    const { state, course } = this;
    this.callbacks.onHud?.({
      speedKmh: state.v * 3.6, remaining: course.distance - state.x,
      timeLeft: Math.max(0, (course.limitTicks - state.tick) * SUBWAY_TICK_MS / 1000),
      brake: state.brake / SUBWAY_WORLD.decel[EB_NOTCH]!, notch: this.forced ? EB_NOTCH : state.notch, forced: this.forced,
    });
  }
}
