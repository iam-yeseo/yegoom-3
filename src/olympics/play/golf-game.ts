import { COURSE, GOLF, GOLF_FRAME_DT, GREENWAY, golfAim, golfInput, startGolf, type GolfGame, type GolfHole, type GolfInput, type GolfShot, type HoleScore, type Lie, type Oval } from "../../../shared/olympics/golf";
import type { ArcadeSound } from "../../arcade/sound";
import { STAGE, StageGame, between, ease, mix, oval, rounded, type Dot } from "./stage";

/** The ball is hit like a slingshot: pulled away from where it should go, this far for full power. */
const PULL = { full: 190, cancel: 14 };
const AFTER_MS = 500, HOLE_MS = 1_500;
export type GolfMode = "ready" | "aiming" | "moving" | "over";
export interface GolfAimView { power: number; /** Degrees off the straight line to the cup: minus is left. */ off: number }
export interface GolfCallbacks {
  onMode(mode: GolfMode): void;
  onAim(view: GolfAimView | null): void;
  onHit(input: GolfInput): void;
  /** `finished` is the hole this shot ended, if it did. */
  onResult(shot: GolfShot, game: GolfGame, finished: HoleScore | null): void;
  onHole(hole: number): void;
}

export class GolfCourse extends StageGame<"tree"> {
  private mode: GolfMode = "ready";
  /** The hole on show: it changes a moment after the last one is done. */
  private hole: number;
  private ball: Dot;
  private lie: Lie;
  private pull: { from: Dot; at: Dot } | null = null;
  private shot: { shot: GolfShot; start: number; landed: boolean; sunk: boolean; reported: number | null; finished: HoleScore | null; length: number } | null = null;
  private holeAt = performance.now();

  constructor(canvas: HTMLCanvasElement, sound: ArcadeSound, private callbacks: GolfCallbacks, private game: GolfGame) {
    super(canvas, sound, { tree: "/olympics/tree.webp" });
    this.hole = game.hole; this.ball = { ...game.ball }; this.lie = game.lie;
    if (game.over) this.mode = "over";
  }
  private setMode(mode: GolfMode) { if (this.mode !== mode) { this.mode = mode; this.callbacks.onMode(mode); } }
  private get course(): GolfHole { return COURSE[this.hole]!; }
  private aimed(): { input: GolfInput; length: number } | null {
    if (!this.pull) return null;
    const dx = this.pull.from.x - this.pull.at.x, dy = this.pull.from.y - this.pull.at.y, length = Math.hypot(dx, dy);
    if (length < PULL.cancel) return null;
    return { input: golfInput(dx, dy, between(length / PULL.full, 0, 1) * 100), length };
  }
  private tell() {
    const aimed = this.aimed();
    if (!aimed) { this.callbacks.onAim(null); return; }
    const { cup } = this.course, straight = Math.atan2(cup.x - this.ball.x, this.ball.y - cup.y), turn = Math.atan2(aimed.input.dx, -aimed.input.dy);
    let off = Math.round((turn - straight) * 180 / Math.PI);
    if (off > 180) off -= 360; if (off < -180) off += 360;
    this.callbacks.onAim({ power: aimed.input.power, off });
  }
  protected pressed(at: Dot) {
    if (this.mode !== "ready") return false;
    this.pull = { from: at, at };
    this.sound.play("touch", { vary: true });
    this.setMode("aiming");
    return true;
  }
  protected dragged(at: Dot) { if (this.pull) { this.pull.at = at; this.tell(); } }
  protected released(at: Dot) {
    if (!this.pull) return;
    this.pull.at = at;
    const aimed = this.aimed();
    this.pull = null; this.callbacks.onAim(null);
    if (!aimed) { this.setMode("ready"); return; }
    this.hit(aimed.input);
  }
  protected dropped() { this.pull = null; this.callbacks.onAim(null); if (this.mode === "aiming") this.setMode("ready"); }
  hit(input: GolfInput) {
    if (this.mode === "moving" || this.mode === "over" || !this.enabled) return;
    const before = this.game.scores.length, from = this.lie, shot = this.game.hit(input);
    const flight = shot.flight?.seconds ?? 0, length = Math.max(.7, flight + (shot.roll.length - 1) * GOLF_FRAME_DT + (shot.splash ? .5 : 0));
    this.shot = { shot, start: performance.now(), landed: !shot.flight, sunk: false, reported: null, finished: this.game.scores.length > before ? this.game.scores[before]! : null, length };
    if (shot.putt) this.sound.play("putt", { gain: mix(.5, 1, input.power / 100) });
    else { this.sound.play(from === "sand" ? "sand" : "swing", { vary: true }); this.sound.play("putt", { gain: .6, rate: 1.25 }); }
    this.sound.vibrate(12);
    this.callbacks.onHit(input);
    this.setMode("moving");
    this.wake();
  }
  /** Where the ball is, and how high, this far into the shot. */
  private place(seconds: number) {
    const { shot } = this.shot!, flight = shot.flight;
    if (flight && seconds < flight.seconds) {
      const share = seconds / flight.seconds;
      return { x: mix(shot.from.x, flight.to.x, share), y: mix(shot.from.y, flight.to.y, share), height: flight.height * 4 * share * (1 - share), rolling: false, end: false };
    }
    const index = (seconds - (flight?.seconds ?? 0)) / GOLF_FRAME_DT, last = shot.roll.length - 1, at = Math.min(last, Math.floor(index));
    const a = shot.roll[at]!, b = shot.roll[Math.min(last, at + 1)]!, share = Math.min(1, index - Math.floor(index));
    return { x: mix(a.x, b.x, share), y: mix(a.y, b.y, share), height: 0, rolling: true, end: index >= last };
  }
  protected advance(now: number): boolean {
    const run = this.shot;
    if (!run) return this.mode === "aiming" || now - this.holeAt < 700;
    const { shot } = run, seconds = (now - run.start) / 1000, spot = this.place(seconds);
    if (!run.landed && spot.rolling) { run.landed = true; if (!shot.splash || shot.roll.length > 1) this.sound.play(shot.lie === "sand" && shot.roll.length < 40 ? "sand" : "land", { vary: true }); }
    if (spot.end && !run.sunk) {
      run.sunk = true;
      if (shot.splash) { this.sound.play("splash"); this.sound.vibrate(24); }
      if (shot.holed) { this.sound.play("cup"); this.sound.vibrate([12, 30, 12]); }
    }
    if (run.reported === null && seconds >= run.length) {
      run.reported = now;
      this.callbacks.onResult(shot, this.game, run.finished);
    }
    if (run.reported !== null && now - run.reported >= (run.finished ? HOLE_MS : AFTER_MS)) {
      this.shot = null;
      this.ball = { ...this.game.ball }; this.lie = this.game.lie;
      if (this.game.over) { this.setMode("over"); return false; }
      if (this.game.hole !== this.hole) { this.hole = this.game.hole; this.holeAt = now; this.repaint(); this.callbacks.onHole(this.hole); }
      this.setMode("ready");
    }
    return true;
  }
  private blob(ctx: CanvasRenderingContext2D, shape: Oval, fill: string, grow = 0) { oval(ctx, shape.x, shape.y, shape.rx + grow, shape.ry + grow, fill); }
  protected paintBackdrop(ctx: CanvasRenderingContext2D) {
    const { width, height } = STAGE, hole = COURSE[this.hole]!;
    ctx.fillStyle = "#93cf9d"; ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = "rgba(255, 255, 255, .09)";
    for (let y = 0; y < height; y += 56) ctx.fillRect(0, y, width, 28);
    // The fairway ribbon, mown lighter, with a soft edge.
    const ribbon = (extra: number, stroke: string) => {
      ctx.strokeStyle = stroke; ctx.lineWidth = hole.width + extra; ctx.lineCap = "round"; ctx.lineJoin = "round";
      ctx.beginPath(); hole.path.forEach((spot, i) => { if (i) ctx.lineTo(spot.x, spot.y); else ctx.moveTo(spot.x, spot.y); });
      ctx.stroke();
    };
    ribbon(8, "rgba(74, 143, 92, .18)"); ribbon(0, "#bfe8b8");
    for (const pond of hole.water) {
      this.blob(ctx, pond, "#fff9ee", 5); this.blob(ctx, pond, "#8fcdf0");
      ctx.strokeStyle = "rgba(255, 255, 255, .85)"; ctx.lineWidth = 2.5; ctx.lineCap = "round";
      for (const [dx, dy] of [[-.32, -.18], [.1, .22]] as const) { const x = pond.x + pond.rx * dx, y = pond.y + pond.ry * dy; ctx.beginPath(); ctx.moveTo(x - 11, y); ctx.quadraticCurveTo(x - 5, y - 6, x, y); ctx.quadraticCurveTo(x + 5, y + 6, x + 11, y); ctx.stroke(); }
    }
    this.blob(ctx, hole.green, "rgba(74, 143, 92, .2)", 7); this.blob(ctx, hole.green, "#86d391");
    this.blob(ctx, { ...hole.green, rx: hole.green.rx * .74, ry: hole.green.ry * .74 }, "rgba(255, 255, 255, .13)");
    for (const bunker of hole.sand) { this.blob(ctx, bunker, "#e2c58c", 3); this.blob(ctx, bunker, "#f7e2ae"); }
    // The tee.
    rounded(ctx, hole.tee.x - 17, hole.tee.y - 8, 34, 16, 6, "rgba(255, 255, 255, .5)");
    for (const spot of hole.trees) {
      const r = spot.r * 1.18;
      oval(ctx, spot.x + 4, spot.y + 6, r, r * .9, "rgba(58, 51, 64, .12)");
      if (this.pictures.tree) ctx.drawImage(this.pictures.tree, spot.x - r, spot.y - r, r * 2, r * 2);
      else oval(ctx, spot.x, spot.y, r, r, "#7cc48c");
    }
    oval(ctx, hole.cup.x, hole.cup.y, GREENWAY.cup, GREENWAY.cup * .86, "#4a4254");
  }
  private flag(ctx: CanvasRenderingContext2D, now: number, out: boolean) {
    const { cup } = this.course;
    ctx.save(); ctx.translate(cup.x, cup.y); if (out) ctx.globalAlpha = .25;
    ctx.strokeStyle = "#fffdf7"; ctx.lineWidth = 3; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -46); ctx.stroke();
    const wave = Math.sin(now / 320) * 2;
    ctx.fillStyle = "#f47c66"; ctx.beginPath(); ctx.moveTo(1, -46); ctx.quadraticCurveTo(14, -44 + wave, 26, -37 + wave); ctx.quadraticCurveTo(13, -31 - wave, 1, -29); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  private ballAt(ctx: CanvasRenderingContext2D, x: number, y: number, height = 0, size = 1) {
    oval(ctx, x + height * .1 + 1.5, y + 2.5, GREENWAY.ball * 1.15, GREENWAY.ball * .8, `rgba(58, 51, 64, ${height ? .16 : .24})`);
    const r = (GREENWAY.ball + 1.2) * (1 + height / 130) * size;
    oval(ctx, x, y - height, r, r, "#d9d3df"); oval(ctx, x - r * .1, y - height - r * .1, r * .88, r * .88, "#ffffff");
  }
  protected draw(ctx: CanvasRenderingContext2D, now: number) {
    const run = this.shot;
    if (run) {
      const seconds = (now - run.start) / 1000, spot = this.place(seconds), { shot } = run;
      const sunk = spot.end && (shot.holed || shot.splash), since = seconds - (shot.flight?.seconds ?? 0) - (shot.roll.length - 1) * GOLF_FRAME_DT;
      this.flag(ctx, now, spot.rolling && Math.hypot(spot.x - this.course.cup.x, spot.y - this.course.cup.y) < 40);
      if (!sunk) this.ballAt(ctx, spot.x, spot.y, spot.height);
      else if (shot.holed) this.ballAt(ctx, spot.x, spot.y, 0, 1 - ease(Math.min(1, since / .2)));
      else { ctx.save(); ctx.strokeStyle = `rgba(255, 255, 255, ${Math.max(0, 1 - since / .8)})`; ctx.lineWidth = 3; for (const lag of [0, .16]) if (since > lag) { ctx.beginPath(); ctx.ellipse(spot.x, spot.y, (since - lag) * 52, (since - lag) * 34, 0, 0, Math.PI * 2); ctx.stroke(); } ctx.restore(); }
      return;
    }
    if (this.mode === "over") { this.flag(ctx, now, false); return; }
    const aimed = this.aimed();
    this.flag(ctx, now, !!aimed && this.lie === "green" && Math.hypot(this.ball.x - this.course.cup.x, this.ball.y - this.course.cup.y) < 40);
    if (aimed) {
      const to = golfAim(this.ball, this.lie, aimed.input);
      ctx.save(); ctx.strokeStyle = "rgba(255, 255, 255, .95)"; ctx.lineWidth = 3.5; ctx.lineCap = "round"; ctx.setLineDash([1, 9]);
      ctx.beginPath(); ctx.moveTo(this.ball.x, this.ball.y); ctx.lineTo(to.x, to.y); ctx.stroke();
      ctx.setLineDash([]); ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(to.x, to.y, 8, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    } else if (this.mode === "ready") {
      ctx.save(); ctx.strokeStyle = `rgba(255, 255, 255, ${.55 + .35 * Math.sin(now / 260)})`; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(this.ball.x, this.ball.y, 14, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    }
    this.ballAt(ctx, this.ball.x, this.ball.y);
  }
}
/** Metres left to the cup, as the note says them. */
export const metresLeft = (game: GolfGame): number => { const cup = COURSE[game.hole]!.cup; return Math.max(1, Math.round(Math.hypot(game.ball.x - cup.x, game.ball.y - cup.y) * GREENWAY.unitM)); };
export { startGolf, GOLF };
