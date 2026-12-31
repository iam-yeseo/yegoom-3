import { SPRINT, gunAt, startRun, type Run, type SprintInput } from "../../../shared/olympics/sprint";
import { OLYMPICS } from "../../../shared/olympics/rules";
import { SPRINT_ART } from "../art";
import type { ArcadeSound } from "../../arcade/sound";
import { FONT, STAGE, StageGame, between, oval } from "./stage";

export type SprintMode = "ready" | "set" | "running" | "false" | "done";
// SET is always the same length of time after READY. Only the gun is random.
const READY_MS = 900;
export interface SprintCallbacks {
  onMode(mode: SprintMode): void;
  /** A tap before the gun. */
  onFalseStart(rounds: readonly SprintInput[]): void;
  /** The line is crossed, or the run took too long. */
  onEnd(rounds: readonly SprintInput[], run: Run): void;
  /** Every frame of a run: how far and how long. */
  onFrame(metres: number, ms: number): void;
}
const METRE = 34, FEET = 444, RUNNER_X = STAGE.width / 2;
// Cutouts on runner-start.webp. The last two values anchor the athlete
// horizontally and align the lowest contact point with the track.
const START_POSES = {
  ready: [48, 156, 582, 524, 346, 666],
  set: [740, 170, 665, 510, 1055, 663],
  go: [1488, 54, 655, 620, 1817, 656],
} as const;
// Source rectangles on runner.webp. The anchor follows the hips as the
// leading leg changes. Each frame keeps the same scale and track baseline.
const POSES = [
  // left, top, width, height, horizontal anchor, clearance above the track
  [40, 102, 384, 330, 231, 0],  // set
  [541, 0, 201, 437, 641, 0],   // standing
  [889, 12, 420, 395, 1090, 36],
  [1412, 0, 251, 438, 1538, 0],
  [60, 449, 319, 434, 220, 0],
  [447, 449, 424, 378, 651, 47],
  [981, 445, 238, 441, 1091, 0],
  [1368, 449, 324, 438, 1537, 0],
] as const;
// Drive, flight, contact, then the opposite leg. Use distance, not the
// tapping rate, so runs with different frame rates have the same cadence.
const STRIDE = [4, 2, 3, 7, 5, 6] as const;

export class SprintTrack extends StageGame<"runner" | "start" | "stand"> {
  private mode: SprintMode = "ready";
  private rounds: SprintInput[] = [];
  private taps: number[] = [];
  private run: Run | null = null;
  private readyAt = performance.now();
  private voice: AudioBufferSourceNode | null = null;
  private gun: number;
  private steps = 0;
  private endedAt = 0;

  constructor(canvas: HTMLCanvasElement, sound: ArcadeSound, private callbacks: SprintCallbacks, private seed: number) {
    super(canvas, sound, SPRINT_ART);
    this.gun = gunAt(seed, 0);
    this.announce("ready");
  }
  private get waiting() { return this.mode === "ready" || this.mode === "set"; }
  private setMode(mode: SprintMode) { if (this.mode !== mode) { this.mode = mode; this.callbacks.onMode(mode); } }
  private silence() { this.voice?.stop(); this.voice = null; }
  private announce(cue: "ready" | "set" | "go") {
    this.silence();
    const active = this.sound.activate(), start = this.readyAt;
    if (!active?.audio.audible) return;
    const due = start + (cue === "go" ? this.gun : cue === "set" ? READY_MS : 0);
    // A slow decode must never carry a call into the next phase or attempt.
    const current = () => !this.destroyed && this.enabled && this.readyAt === start &&
      this.mode === (cue === "go" ? "running" : cue) && active.audio.audible && this.sound.activate() === active;
    void active.clips.ready(cue).then(buffer => {
      if (buffer && current() && performance.now() - due < (cue === "ready" ? 300 : 150)) {
        this.voice = active.clips.play(active.audio.ctx, active.audio.out, cue);
      }
    });
    if (cue === "go") void active.clips.ready("gun").then(buffer => {
      if (buffer && current() && performance.now() - due < 100) this.sound.play("gun");
    });
  }
  destroy() { this.silence(); super.destroy(); }
  protected pressed() { this.tap(); return false; }
  tap() {
    if (!this.enabled) return;
    this.sound.activate();
    const now = performance.now(), time = Math.round(now - this.readyAt);
    if (this.waiting) {
      if (time < SPRINT.settleMs) return;
      // Between the gun's moment and the frame that shows it, the tap is already a start.
      if (time < this.gun) { this.falseStart(time); return; }
      this.go();
    }
    if (this.mode !== "running" || !this.run) return;
    if (!this.run.tap(time - this.gun) || this.taps.length >= SPRINT.maxTaps) return;
    this.taps.push(time); this.steps++;
    this.sound.play("step", { vary: true, gain: .8 });
    if (this.steps % 2) this.sound.vibrate(6);
  }
  private falseStart(time: number) {
    this.silence();
    this.rounds = [...this.rounds, [time]];
    this.sound.play("megaphone"); this.sound.vibrate([30, 40, 30]);
    this.setMode("false");
    this.callbacks.onFalseStart(this.rounds);
  }
  /** On your marks again, after a warning or when the page had been away. */
  again() {
    this.taps = []; this.run = null; this.steps = 0; this.readyAt = performance.now(); this.gun = gunAt(this.seed, this.rounds.length);
    this.setMode("ready"); this.announce("ready"); this.wake();
  }
  /** The gun never goes off behind a dialog: that start is simply set again. */
  protected enabledChanged(value: boolean) {
    if (!value) this.silence();
    else if (this.waiting) this.again();
  }
  private go() {
    if (!this.waiting) return;
    this.run = startRun(); this.taps = [];
    this.setMode("running"); this.announce("go"); this.sound.vibrate(30);
  }
  protected advance(now: number): boolean {
    if (this.waiting) {
      if (!this.enabled) return false;
      const elapsed = now - this.readyAt;
      if (elapsed >= this.gun) this.go();
      else if (this.mode === "ready" && elapsed >= READY_MS) {
        this.setMode("set"); this.announce("set");
      }
      return true;
    }
    if (this.mode === "running" && this.run) {
      const ms = now - this.readyAt - this.gun;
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
    const board = this.mode === "running" && this.steps ? `결승선까지 ${Math.ceil(SPRINT.metres - x)}m` : `${OLYMPICS.title}  ·  100m`;
    ctx.fillText(board, width / 2, 243);
    ctx.restore();
    // Marks every five metres run past underfoot, slanted with the lanes.
    const at = (metres: number) => RUNNER_X + (metres - x) * METRE;
    ctx.strokeStyle = "rgba(255, 255, 255, .55)"; ctx.lineWidth = 3;
    for (let metre = Math.max(0, Math.floor((x - 6) / 5) * 5); metre <= SPRINT.metres && at(metre) < width + 60; metre += 5) {
      const foot = at(metre) + 17;
      ctx.beginPath(); ctx.moveTo(foot + 22, 290); ctx.lineTo(foot - 26, 478); ctx.stroke();
    }
    const line = at(SPRINT.metres) + 17;
    if (line < width + 60) {
      // The finishing line, in checks, with its tape.
      ctx.save(); ctx.beginPath(); ctx.moveTo(line + 22, 289); ctx.lineTo(line + 44, 289); ctx.lineTo(line - 4, 479); ctx.lineTo(line - 26, 479); ctx.closePath(); ctx.clip();
      ctx.fillStyle = "#fff"; ctx.fillRect(line - 40, 288, 100, 194); ctx.fillStyle = "#3a3340";
      for (let i = 0; i < 16; i++) ctx.fillRect(line - 40 + (i % 2) * 11 + 34 - i * 3, 288 + i * 12, 11, 12);
      ctx.restore();
      if (this.run?.finishedMs === null || !this.run) { ctx.strokeStyle = "#f47c66"; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(line + 32, 330); ctx.lineTo(line + 4, 440); ctx.stroke(); }
    }
    this.runner(ctx, now, x, speed);
  }
  private runner(ctx: CanvasRenderingContext2D, now: number, metres: number, speed: number) {
    // The first stride is a pose only. Distance still comes entirely from taps.
    const launching = this.mode === "running" && (this.steps ? metres < .35 : now - this.readyAt - this.gun < 900);
    const startPose = launching ? "go" : this.mode === "set" ? "set" : this.mode === "ready" || this.mode === "false" ? "ready" : null;
    if (startPose && this.pictures.start) {
      const [left, top, width, height, anchor, floor] = START_POSES[startPose], scale = .23;
      oval(ctx, RUNNER_X, FEET + 2, startPose === "go" ? 40 : 58, 7, "rgba(58, 51, 64, .2)");
      ctx.drawImage(this.pictures.start, left, top, width, height, RUNNER_X - (anchor - left) * scale,
        FEET - (floor - top) * scale, width * scale, height * scale);
      return;
    }
    const atlas = this.pictures.runner;
    if (!atlas) return;
    const moving = speed > .25 || (this.mode === "done" && this.run?.finishedMs != null && now - this.endedAt < 1_200);
    const pose = startPose === "go" ? 4 : startPose ? 0 : moving ? STRIDE[Math.floor(metres / .6) % STRIDE.length]! : 1;
    const [left, top, width, height, anchor, lift] = POSES[pose], scale = .36;
    // Streaks behind a fast runner.
    if (speed > 6) {
      ctx.strokeStyle = `rgba(255, 255, 255, ${between((speed - 6) / 8, 0, .85)})`; ctx.lineWidth = 4; ctx.lineCap = "round";
      for (let i = 0; i < 4; i++) { const y = FEET - 96 + i * 24, shift = (now / 3 + i * 47) % 70; ctx.beginPath(); ctx.moveTo(RUNNER_X - 92 - shift, y); ctx.lineTo(RUNNER_X - 66 - shift, y); ctx.stroke(); }
    }
    oval(ctx, RUNNER_X, FEET + 2, 48 - lift / 4, 7, "rgba(58, 51, 64, .2)");
    ctx.drawImage(atlas, left, top, width, height, RUNNER_X - (anchor - left) * scale,
      FEET - (height - 11 + lift) * scale, width * scale, height * scale);
  }
}
