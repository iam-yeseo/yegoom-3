import { ARCHERY, ARCHERY_TOTAL, archeryWinds, clampAim, shootArrow, swayAt, type ArrowInput, type ArrowResult } from "../../../shared/olympics/archery";
import type { ArcadeSound } from "../../arcade/sound";
import { STAGE, StageGame, between, ease, mix, oval, rounded, type Dot } from "./stage";

/** The face on the stage: its middle, and how many pixels a millimetre takes. */
const FACE = { x: 180, y: 214 }, PX = 106 / ARCHERY.face;
const BOW = { x: 180, y: 470, width: 172 };
/** The bow is pulled like a slingshot: this far down is a full draw, and at `level` it points at the middle. */
const PULL = { full: 180, level: 136, cancel: 40, mmDown: 6.5, mmSide: 6 };
const FLY_MS = 360, REST_MS = 820, ROUND_MS = 1_350;
export type ArcheryMode = "ready" | "drawing" | "flying" | "over";
/** How the bow is held right now, for the readout under the stage. */
export interface DrawView { power: number; word: string }
export interface ArcheryCallbacks {
  onMode(mode: ArcheryMode): void;
  onDraw(view: DrawView | null): void;
  onShoot(input: ArrowInput): void;
  onResult(result: ArrowResult, index: number): void;
  /** The next arrow is on the string: `round` may have changed, and with it the wind. */
  onNext(index: number): void;
  onCancel(): void;
}
const RINGS = ["#fffdf7", "#fffdf7", "#4b4254", "#4b4254", "#8cc4ea", "#8cc4ea", "#f47c66", "#f47c66", "#ffd866", "#ffd866"];

export class ArcheryRange extends StageGame<"bow"> {
  private mode: ArcheryMode;
  private winds: number[];
  private index: number;
  private hold: { from: Dot; at: Dot; start: number } | null = null;
  private flight: { result: ArrowResult; start: number; landed: boolean } | null = null;
  /** This round's arrows, standing in the face. */
  private stuck: ArrowResult[] = [];
  private readyAt = 0;

  constructor(canvas: HTMLCanvasElement, sound: ArcadeSound, private callbacks: ArcheryCallbacks, private seed: number, begun: readonly ArrowInput[]) {
    super(canvas, sound, { bow: "/olympics/bow.webp" });
    this.winds = archeryWinds(seed);
    this.index = begun.length;
    this.mode = this.index >= ARCHERY_TOTAL ? "over" : "ready";
    const from = this.index - this.index % ARCHERY.arrows;
    this.stuck = begun.slice(from).map((input, i) => shootArrow(input, from + i, seed, this.winds));
  }
  private setMode(mode: ArcheryMode) { if (this.mode !== mode) { this.mode = mode; this.callbacks.onMode(mode); } }
  /** Where the sight points now, in millimetres from the middle, y upward. */
  private aim(now: number) {
    const hold = this.hold!, dx = hold.at.x - hold.from.x, dy = Math.max(0, hold.at.y - hold.from.y);
    return { x: clampAim(-dx * PULL.mmSide), y: clampAim((dy - PULL.level) * PULL.mmDown), pull: dy, held: Math.min(ARCHERY.maxHoldMs, Math.round(Math.max(0, now - hold.start))) };
  }
  /** Shoots without a gesture: for the keyboard and the tests. */
  shoot(input: ArrowInput) { if (this.mode === "ready" && this.enabled) this.loose(input); }
  protected pressed(at: Dot) {
    if (this.mode !== "ready") return false;
    this.hold = { from: at, at, start: performance.now() };
    this.sound.play("draw", { vary: true });
    this.setMode("drawing");
    return true;
  }
  protected dragged(at: Dot) { if (this.hold) this.hold.at = at; }
  protected released(at: Dot) {
    if (!this.hold) return;
    this.hold.at = at;
    const aim = this.aim(performance.now());
    this.hold = null; this.callbacks.onDraw(null);
    if (aim.pull < PULL.cancel) { this.setMode("ready"); this.callbacks.onCancel(); return; }
    this.loose({ x: aim.x, y: aim.y, hold: aim.held });
  }
  protected dropped() { this.hold = null; this.callbacks.onDraw(null); if (this.mode === "drawing") this.setMode("ready"); }
  private loose(input: ArrowInput) {
    const result = shootArrow(input, this.index, this.seed, this.winds);
    this.flight = { result, start: performance.now(), landed: false };
    this.sound.play("release", { vary: true }); this.sound.vibrate(10);
    this.callbacks.onShoot(input);
    this.setMode("flying");
    this.wake();
  }
  protected advance(now: number): boolean {
    if (this.hold) {
      const aim = this.aim(now), power = Math.round(between(aim.pull / PULL.full, 0, 1) * 100);
      const word = power < 66 ? "조금 더 당기기" : aim.held > ARCHERY.sway.steadyMs + 1_600 ? "흔들리고 있어요" : power > 88 ? "너무 당겼어요" : "지금 놓기 좋아요";
      this.callbacks.onDraw({ power, word });
      return true;
    }
    const flight = this.flight;
    if (flight) {
      const since = now - flight.start;
      if (!flight.landed && since >= FLY_MS) {
        flight.landed = true;
        this.sound.play(flight.result.points ? "arrow" : "miss", { vary: true }); this.sound.vibrate(16);
        this.stuck = [...this.stuck, flight.result];
        this.callbacks.onResult(flight.result, this.index);
        this.index++;
      }
      const roundOver = this.index % ARCHERY.arrows === 0;
      if (flight.landed && since >= FLY_MS + (roundOver ? ROUND_MS : REST_MS)) {
        this.flight = null; this.readyAt = now;
        if (this.index >= ARCHERY_TOTAL) { this.setMode("over"); return true; }
        if (roundOver) this.stuck = [];
        this.setMode("ready"); this.callbacks.onNext(this.index);
      }
      return true;
    }
    return now - this.readyAt < 400;
  }
  protected paintBackdrop(ctx: CanvasRenderingContext2D) {
    const { width, height } = STAGE;
    const sky = ctx.createLinearGradient(0, 0, 0, 330);
    sky.addColorStop(0, "#bfe1f7"); sky.addColorStop(1, "#eef8fd");
    ctx.fillStyle = sky; ctx.fillRect(0, 0, width, height);
    oval(ctx, 60, 388, 190, 104, "#c4e8cb"); oval(ctx, 316, 380, 170, 88, "#b4e0bf");
    const grass = ctx.createLinearGradient(0, 330, 0, height);
    grass.addColorStop(0, "#b7e4bf"); grass.addColorStop(1, "#8fd3a0");
    ctx.fillStyle = grass; ctx.fillRect(0, 338, width, height - 338);
    // The stand and the round straw board behind the face.
    ctx.strokeStyle = "#c98f55"; ctx.lineWidth = 13; ctx.lineCap = "round";
    oval(ctx, FACE.x, 402, 104, 11, "rgba(58, 51, 64, .12)");
    for (const side of [-1, 1]) { ctx.beginPath(); ctx.moveTo(FACE.x + side * 44, FACE.y + 60); ctx.lineTo(FACE.x + side * 78, 396); ctx.stroke(); }
    oval(ctx, FACE.x, FACE.y + 5, 117, 117, "#d5a567"); oval(ctx, FACE.x, FACE.y, 117, 117, "#ecc68c");
    RINGS.forEach((fill, i) => {
      const r = (10 - i) * ARCHERY.ring * PX;
      oval(ctx, FACE.x, FACE.y, r, r, fill);
      ctx.strokeStyle = i === 2 || i === 3 ? "rgba(255, 255, 255, .35)" : "rgba(58, 51, 64, .16)"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(FACE.x, FACE.y, r, 0, Math.PI * 2); ctx.stroke();
    });
    oval(ctx, FACE.x, FACE.y, 1.6, 1.6, "rgba(58, 51, 64, .5)");
  }
  private at(mm: { x: number; y: number }): Dot { return { x: FACE.x + mm.x * PX, y: FACE.y - mm.y * PX }; }
  /** A whole arrow seen from behind, pointing along `angle` (0 is up). */
  private arrow(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, size: number) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(angle); ctx.scale(size, size);
    rounded(ctx, -2.5, -52, 5, 100, 2.5, "#e9bd8a");
    ctx.fillStyle = "#a98ae0"; ctx.beginPath(); ctx.moveTo(0, -70); ctx.lineTo(9, -48); ctx.lineTo(-9, -48); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#b9a3f0";
    for (const side of [-1, 1]) { ctx.beginPath(); ctx.moveTo(side * 2, 14); ctx.lineTo(side * 14, 26); ctx.lineTo(side * 14, 52); ctx.lineTo(side * 2, 42); ctx.closePath(); ctx.fill(); }
    ctx.restore();
  }
  private stuckArrow(ctx: CanvasRenderingContext2D, result: ArrowResult, wobble = 0) {
    const at = this.at(result);
    if (at.x < -20 || at.x > STAGE.width + 20 || at.y > 420) return;
    ctx.save(); ctx.translate(at.x, at.y); ctx.rotate(.5 + wobble);
    oval(ctx, 1, 2, 4, 3, "rgba(58, 51, 64, .25)");
    ctx.strokeStyle = "#8a6440"; ctx.lineWidth = 3; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 17); ctx.stroke();
    ctx.fillStyle = "#a98ae0";
    for (const side of [-1, 1]) { ctx.beginPath(); ctx.moveTo(0, 11); ctx.lineTo(side * 6, 15); ctx.lineTo(side * 6, 25); ctx.lineTo(0, 21); ctx.closePath(); ctx.fill(); }
    ctx.restore();
  }
  protected draw(ctx: CanvasRenderingContext2D, now: number) {
    const { flight, hold } = this;
    const since = flight ? now - flight.start : 0;
    this.stuck.forEach((result, i) => {
      const fresh = flight?.landed && i === this.stuck.length - 1 ? since - FLY_MS : 999;
      this.stuckArrow(ctx, result, fresh < 300 ? Math.sin(fresh / 18) * .16 * (1 - fresh / 300) : 0);
    });
    const sight = hold ? this.at((() => { const aim = this.aim(now), sway = swayAt(this.seed, this.index, aim.held); return { x: aim.x + sway.x, y: aim.y + sway.y }; })()) : null;
    const pull = hold ? between((hold.at.y - hold.from.y) / PULL.full, 0, 1) : 0, drawn = hold && hold.at.y - hold.from.y >= PULL.cancel;
    const angle = sight && drawn ? Math.atan2(sight.x - BOW.x, BOW.y - sight.y) : 0;
    // The bow goes down out of sight with its empty string and comes back with the next arrow.
    const away = flight ? Math.min(1, since / 260) : this.mode === "over" ? 1 : 1 - ease(Math.min(1, (now - this.readyAt) / 380));
    if (drawn && sight) {
      ctx.save(); ctx.strokeStyle = "rgba(255, 255, 255, .9)"; ctx.lineWidth = 2.5; ctx.setLineDash([5, 7]); ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(BOW.x + Math.sin(angle) * 74, BOW.y - Math.cos(angle) * 74); ctx.lineTo(sight.x, sight.y); ctx.stroke(); ctx.restore();
    }
    if (away < 1) {
      const height = BOW.width * 472 / 520;
      ctx.save(); ctx.translate(BOW.x, BOW.y + away * 190 + pull * 16); ctx.rotate(angle); ctx.scale(1 - pull * .05, 1 + pull * .06);
      if (this.pictures.bow) ctx.drawImage(this.pictures.bow, -BOW.width / 2, -height * .5, BOW.width, height);
      ctx.restore();
    }
    if (flight && !flight.landed) {
      const share = Math.min(1, since / FLY_MS), to = this.at(flight.result), x = mix(BOW.x, to.x, share), y = mix(BOW.y - 40, to.y, share) - 26 * 4 * share * (1 - share) * .4;
      this.arrow(ctx, x, y, Math.atan2(to.x - BOW.x, BOW.y - to.y), mix(1.1, .28, ease(share)));
    }
    if (drawn && sight) {
      ctx.save(); ctx.translate(sight.x, sight.y);
      ctx.lineWidth = 7; ctx.strokeStyle = "rgba(255, 255, 255, .9)"; ctx.beginPath(); ctx.arc(0, 0, 17, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 3; ctx.strokeStyle = "#e4523b"; ctx.beginPath(); ctx.arc(0, 0, 17, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); for (const [dx, dy] of [[0, -1], [0, 1], [1, 0], [-1, 0]] as const) { ctx.moveTo(dx * 10, dy * 10); ctx.lineTo(dx * 24, dy * 24); } ctx.stroke();
      oval(ctx, 0, 0, 2.6, 2.6, "#e4523b");
      ctx.restore();
    }
  }
}
