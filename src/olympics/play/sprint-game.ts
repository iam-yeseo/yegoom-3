import { SPRINT, gunAt, startRun, type Run, type SprintInput } from "../../../shared/olympics/sprint";
import { OLYMPICS } from "../../../shared/olympics/rules";
import type { ArcadeSound } from "../../arcade/sound";
import { FONT, STAGE, StageGame, between, oval, type Dot } from "./stage";

export type SprintMode = "set" | "running" | "false" | "done";
export interface SprintCallbacks {
  onMode(mode: SprintMode): void;
  /** A tap before the gun. */
  onFalseStart(rounds: readonly SprintInput[]): void;
  /** The line is crossed, or the run took too long. */
  onEnd(rounds: readonly SprintInput[], run: Run): void;
  /** Every frame of a run: how far and how long. */
  onFrame(metres: number, ms: number): void;
}
const METRE = 34, FEET = 418, RUNNER_X = 118;

export class SprintTrack extends StageGame<"runner" | "stand"> {
  private mode: SprintMode = "set";
  private rounds: SprintInput[] = [];
  private taps: number[] = [];
  private run: Run | null = null;
  private setAt = performance.now();
  private gun: number;
  private steps = 0;
  private stepAt = 0;
  private endedAt = 0;

  constructor(canvas: HTMLCanvasElement, sound: ArcadeSound, private callbacks: SprintCallbacks, private seed: number, runner: string) {
    super(canvas, sound, { runner, stand: "/penalty/stand.webp" });
    this.gun = gunAt(seed, 0);
    sound.play("whistle", { gain: .8 });
  }
  private setMode(mode: SprintMode) { if (this.mode !== mode) { this.mode = mode; this.callbacks.onMode(mode); } }
  protected pressed() { this.tap(); return false; }
  tap() {
    if (!this.enabled) return;
    this.sound.activate();
    const now = performance.now(), time = Math.round(now - this.setAt);
    if (this.mode === "set") {
      if (time < SPRINT.settleMs) return;
      // Between the gun's moment and the frame that shows it, the tap is already a start.
      if (time < this.gun) { this.falseStart(time); return; }
      this.go();
    }
    if (this.mode !== "running" || !this.run) return;
    if (!this.run.tap(time - this.gun) || this.taps.length >= SPRINT.maxTaps) return;
    this.taps.push(time); this.steps++; this.stepAt = now;
    this.sound.play("step", { vary: true, gain: .8 });
    if (this.steps % 2) this.sound.vibrate(6);
  }
  private falseStart(time: number) {
    this.rounds = [...this.rounds, [time]];
    this.sound.play("megaphone"); this.sound.vibrate([30, 40, 30]);
    this.setMode("false");
    this.callbacks.onFalseStart(this.rounds);
  }
  /** On your marks again, after a warning or when the page had been away. */
  again() {
    this.taps = []; this.run = null; this.steps = 0; this.setAt = performance.now(); this.gun = gunAt(this.seed, this.rounds.length);
    this.sound.play("whistle", { gain: .8 });
    this.setMode("set"); this.wake();
  }
  /** The gun never goes off behind a dialog: that start is simply set again. */
  protected enabledChanged(value: boolean) { if (value && this.mode === "set") this.again(); }
  private go() {
    if (this.mode !== "set") return;
    this.run = startRun(); this.taps = [];
    this.sound.play("gun"); this.sound.vibrate(30);
    this.setMode("running");
  }
  protected advance(now: number): boolean {
    if (this.mode === "set") { if (this.enabled && now - this.setAt >= this.gun) this.go(); return true; }
    if (this.mode === "running" && this.run) {
      const ms = now - this.setAt - this.gun;
      this.run.advance(Math.max(0, Math.floor(ms)));
      this.callbacks.onFrame(this.run.x, this.run.finishedMs ?? Math.max(0, ms));
      if (this.run.finishedMs !== null || ms >= SPRINT.giveUpMs) {
        this.rounds = [...this.rounds, this.taps]; this.endedAt = now;
        this.setMode("done");
        this.callbacks.onEnd(this.rounds, this.run);
      }
      return true;
    }
    return this.mode === "done" && now - this.endedAt < 1_600;
  }
  protected paintBackdrop(ctx: CanvasRenderingContext2D) {
    const { width, height } = STAGE;
    ctx.fillStyle = "#bfe3f5"; ctx.fillRect(0, 0, width, height);
    const track = ctx.createLinearGradient(0, 300, 0, 470);
    track.addColorStop(0, "#f2937f"); track.addColorStop(1, "#ee8570");
    ctx.fillStyle = "#7fcf97"; ctx.fillRect(0, 262, width, 26);
    ctx.fillStyle = track; ctx.fillRect(0, 288, width, 192);
    const grass = ctx.createLinearGradient(0, 480, 0, height);
    grass.addColorStop(0, "#8fd69f"); grass.addColorStop(1, "#7ccb90");
    ctx.fillStyle = grass; ctx.fillRect(0, 480, width, height - 480);
    ctx.strokeStyle = "rgba(255, 255, 255, .92)"; ctx.lineWidth = 3;
    for (const y of [288, 350, 414, 480]) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke(); }
  }
  protected draw(ctx: CanvasRenderingContext2D, now: number) {
    const { width } = STAGE, over = this.mode === "done" ? Math.min(1.2, (now - this.endedAt) / 1000) : 0;
    const x = this.run ? this.run.x + (this.run.finishedMs === null ? 0 : over * this.run.v * .5) : 0, speed = this.mode === "running" ? this.run?.v ?? 0 : 0;
    // The stand goes by slower than the track.
    const far = -(x * METRE * .35) % width, stand = this.pictures.stand;
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, width, 262); ctx.clip();
    for (const shift of [0, width]) if (stand) ctx.drawImage(stand, 0, 0, stand.width, stand.height * .94, far + shift, 62, width + 1, 162);
    ctx.fillStyle = "#3a3340"; ctx.fillRect(0, 222, width, 40);
    ctx.fillStyle = "#ffd866"; ctx.font = `800 14px ${FONT}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const board = -(x * METRE * .6) % 260;
    for (let i = 0; i < 3; i++) ctx.fillText(`${OLYMPICS.title}  ·  100m`, board + 100 + i * 260, 243);
    ctx.restore();
    // Marks every ten metres run past underfoot, slanted with the lanes.
    const at = (metres: number) => RUNNER_X + (metres - x) * METRE;
    ctx.strokeStyle = "rgba(255, 255, 255, .55)"; ctx.lineWidth = 3;
    for (let metre = Math.max(0, Math.floor((x - 6) / 5) * 5); metre <= SPRINT.metres && at(metre) < width + 60; metre += 5) {
      const foot = at(metre) + 26;
      ctx.beginPath(); ctx.moveTo(foot + 22, 290); ctx.lineTo(foot - 26, 478); ctx.stroke();
    }
    const line = at(SPRINT.metres) + 26;
    if (line < width + 60) {
      // The finishing line, in checks, with its tape.
      ctx.save(); ctx.beginPath(); ctx.moveTo(line + 22, 289); ctx.lineTo(line + 44, 289); ctx.lineTo(line - 4, 479); ctx.lineTo(line - 26, 479); ctx.closePath(); ctx.clip();
      ctx.fillStyle = "#fff"; ctx.fillRect(line - 40, 288, 100, 194); ctx.fillStyle = "#3a3340";
      for (let i = 0; i < 16; i++) ctx.fillRect(line - 40 + (i % 2) * 11 + 34 - i * 3, 288 + i * 12, 11, 12);
      ctx.restore();
      if (this.run?.finishedMs === null || !this.run) { ctx.strokeStyle = "#f47c66"; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(line + 32, 330); ctx.lineTo(line + 4, 440); ctx.stroke(); }
    }
    this.runner(ctx, now, speed, over);
  }
  private runner(ctx: CanvasRenderingContext2D, now: number, speed: number, over: number) {
    const size = 122, since = (now - this.stepAt) / 1000, stride = this.mode === "running" && this.steps ? Math.max(0, Math.sin(Math.min(1, since / .19) * Math.PI)) : 0;
    const cheer = this.mode === "done" ? Math.abs(Math.sin(over * 9)) * 22 * (1 - over / 1.6) : 0, hop = stride * 20 + cheer;
    const crouch = this.mode === "set" ? .9 + .015 * Math.sin(now / 180) : 1;
    // Streaks behind a fast runner.
    if (speed > 6) {
      ctx.strokeStyle = `rgba(255, 255, 255, ${between((speed - 6) / 8, 0, .85)})`; ctx.lineWidth = 4; ctx.lineCap = "round";
      for (let i = 0; i < 4; i++) { const y = FEET - 96 + i * 24, shift = (now / 3 + i * 47) % 70; ctx.beginPath(); ctx.moveTo(RUNNER_X - 66 - shift, y); ctx.lineTo(RUNNER_X - 40 - shift, y); ctx.stroke(); }
    }
    oval(ctx, RUNNER_X, FEET + 4, 40 - hop * .5, 9 - hop * .1, "rgba(58, 51, 64, .2)");
    ctx.save(); ctx.translate(RUNNER_X, FEET - hop);
    ctx.rotate(this.mode === "running" ? between(speed / 60, 0, .2) + (this.steps % 2 ? .05 : -.05) * Math.min(1, speed / 6) : this.mode === "set" ? .1 : 0);
    ctx.scale(1 + (1 - crouch) * .6 - stride * .04, crouch + stride * .05);
    if (this.pictures.runner) ctx.drawImage(this.pictures.runner, -size / 2, -size, size, size);
    ctx.restore();
  }
}
export type { Dot };
