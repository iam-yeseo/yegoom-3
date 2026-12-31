import { ARCHERY, ARCHERY_TOTAL, archeryWindAt, archeryWinds, clampAim, shootArrow, swayAt, type ArrowInput, type ArrowResult } from "../../../shared/olympics/archery";
import type { ArcadeSound } from "../../arcade/sound";
import { reduced } from "../../motion";
import { STAGE, StageGame, between, ease, mix, oval, rounded, type Dot } from "./stage";

/** The face on the stage: its middle, and how many pixels a millimetre takes. */
const FACE = { x: 180, y: 180, radius: 66 }, PX = FACE.radius / ARCHERY.face;
const TARGET_SCALE = FACE.radius / 106;
const BOW = { x: 180, y: 470, width: 172 };
/** The bow is pulled like a slingshot: this far down is a full draw, and at `level` it points at the middle. */
// Keep horizontal drag 1:1 in stage pixels as the target recedes.
const PULL = { full: 180, level: 136, cancel: 40, mmDown: 1.1 / PX, mmSide: 1 / PX };
const FLY_MS = 510, REST_MS = 820, ROUND_MS = 1_350;
export type ArcheryMode = "ready" | "drawing" | "flying" | "over";
/** How the bow is held right now, for the readout under the stage. */
export interface DrawView { power: number; word: string }
export interface ArcheryCallbacks {
  onMode(mode: ArcheryMode): void;
  onWind(wind: number): void;
  onDraw(view: DrawView | null): void;
  onShoot(input: ArrowInput): void;
  onResult(result: ArrowResult, index: number, wind: number): void;
  /** The next arrow is on the string: `round` may have changed, and with it the wind. */
  onNext(index: number): void;
  onCancel(): void;
}
const RINGS = ["#fffdf7", "#fffdf7", "#4b4254", "#4b4254", "#8cc4ea", "#8cc4ea", "#f47c66", "#f47c66", "#ffd866", "#ffd866"];

export class ArcheryRange extends StageGame<"bow" | "range"> {
  private mode: ArcheryMode;
  private wind = 0;
  private readonly winds: number[];
  private readonly calm = reduced();
  private clockStart = performance.now();
  private elapsedBefore: number;
  private index: number;
  private hold: { from: Dot; at: Dot; start: number } | null = null;
  private flight: { result: ArrowResult; wind: number; start: number; landed: boolean } | null = null;
  /** This round's arrows, standing in the face. */
  private stuck: ArrowResult[] = [];
  private readyAt = 0;

  constructor(canvas: HTMLCanvasElement, sound: ArcadeSound, private callbacks: ArcheryCallbacks, private seed: number, begun: readonly ArrowInput[]) {
    super(canvas, sound, { bow: "/olympics/bow.webp", range: "/olympics/range.webp" });
    // A fresh visit continues the wind at the last saved release. Older records
    // had only the hold length, so give those arrows their minimum play time.
    this.elapsedBefore = begun.reduce((ms, input) => input.elapsedMs ?? ms + input.hold + ARCHERY.minGapMs, 0);
    this.winds = archeryWinds(seed);
    this.index = begun.length;
    this.mode = this.index >= ARCHERY_TOTAL ? "over" : "ready";
    const from = this.index - this.index % ARCHERY.arrows;
    this.stuck = begun.slice(from).map((input, i) => shootArrow(input, from + i, seed, this.winds));
    this.wind = archeryWindAt(seed, Math.min(this.index, ARCHERY_TOTAL - 1), this.elapsedBefore, this.winds);
    this.callbacks.onWind(this.wind);
  }
  private elapsedAt(now: number) {
    return Math.min(ARCHERY.maxElapsedMs, this.elapsedBefore + Math.max(0, Math.round(now - this.clockStart)));
  }
  protected enabledChanged(enabled: boolean) {
    const now = performance.now();
    if (!enabled) this.elapsedBefore = this.elapsedAt(now);
    this.clockStart = now;
  }
  private setMode(mode: ArcheryMode) { if (this.mode !== mode) { this.mode = mode; this.callbacks.onMode(mode); } }
  /** Where the sight points now, in millimetres from the middle, y upward. */
  private aim(now: number) {
    const hold = this.hold!, dx = hold.at.x - hold.from.x, dy = Math.max(0, hold.at.y - hold.from.y);
    return { x: clampAim(-dx * PULL.mmSide), y: clampAim((dy - PULL.level) * PULL.mmDown), pull: dy, held: Math.min(ARCHERY.maxHoldMs, Math.round(Math.max(0, now - hold.start))) };
  }
  /** Shoots without a gesture: for the keyboard and the tests. */
  shoot(input: ArrowInput) { if (this.mode === "ready" && this.enabled) this.loose(input, performance.now()); }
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
    const now = performance.now(), aim = this.aim(now);
    this.hold = null; this.callbacks.onDraw(null);
    if (aim.pull < PULL.cancel) { this.setMode("ready"); this.callbacks.onCancel(); return; }
    this.loose({ x: aim.x, y: aim.y, hold: aim.held }, now);
  }
  protected dropped() { this.hold = null; this.callbacks.onDraw(null); if (this.mode === "drawing") this.setMode("ready"); }
  private loose(aim: ArrowInput, now: number) {
    // Capture the release once. The wind can change during the flight, but the
    // arrow, the feedback and the server replay must use this exact instant.
    const input = { ...aim, elapsedMs: this.elapsedAt(now) };
    const wind = archeryWindAt(this.seed, this.index, input.elapsedMs, this.winds);
    const result = shootArrow(input, this.index, this.seed, this.winds);
    this.flight = { result, wind, start: now, landed: false };
    this.sound.play("release", { vary: true }); this.sound.vibrate(10);
    this.callbacks.onShoot(input);
    this.setMode("flying");
    this.wake();
  }
  protected advance(now: number): boolean {
    if (!this.enabled || this.mode === "over") return false;
    if (this.hold) {
      const aim = this.aim(now), power = Math.round(between(aim.pull / PULL.full, 0, 1) * 100);
      const word = power < 66 ? "조금 더 당기기" : aim.held > ARCHERY.sway.steadyMs + 1_600 ? "흔들리고 있어요" : power > 88 ? "너무 당겼어요" : "지금 놓기 좋아요";
      this.callbacks.onDraw({ power, word });
    }
    const flight = this.flight;
    if (flight) {
      const since = now - flight.start;
      if (!flight.landed && since >= FLY_MS) {
        flight.landed = true;
        this.sound.play(flight.result.points ? "arrow" : "miss", { vary: true }); this.sound.vibrate(16);
        this.stuck = [...this.stuck, flight.result];
        this.callbacks.onResult(flight.result, this.index, flight.wind);
        this.index++;
      }
      const roundOver = this.index % ARCHERY.arrows === 0;
      if (flight.landed && since >= FLY_MS + (roundOver ? ROUND_MS : REST_MS)) {
        this.flight = null; this.readyAt = now;
        if (this.index >= ARCHERY_TOTAL) { this.setMode("over"); return true; }
        if (roundOver) this.stuck = [];
        this.setMode("ready"); this.callbacks.onNext(this.index);
      }
    }
    // The landed arrow is still on display until onNext switches the round.
    const shown = this.flight?.landed ? this.index - 1 : this.index;
    const wind = archeryWindAt(this.seed, shown, this.elapsedAt(now), this.winds);
    if (wind !== this.wind) { this.wind = wind; this.callbacks.onWind(wind); }
    return true;
  }
  protected paintBackdrop(ctx: CanvasRenderingContext2D) {
    const { width, height } = STAGE;
    if (this.pictures.range) ctx.drawImage(this.pictures.range, 0, 0, width, height);
    else {
      // Keep the lane playable while the scenery loads or when offline.
      ctx.fillStyle = "#bfe1f7"; ctx.fillRect(0, 0, width, 225);
      ctx.fillStyle = "#b7dc79"; ctx.fillRect(0, 225, width, height - 225);
    }
    // Scale the stand around the face. The windsock stays nearer the archer.
    ctx.save(); ctx.translate(FACE.x, FACE.y); ctx.scale(TARGET_SCALE, TARGET_SCALE);
    ctx.lineCap = "round";
    oval(ctx, 10, 184, 108, 14, "rgba(56, 77, 23, .22)");
    for (const side of [-1, 1]) {
      for (const [offset, size, color] of [[0, 15, "#a96c44"], [-1, 12, "#da995c"], [-4, 3, "#f7c582"]] as const) {
        ctx.strokeStyle = color; ctx.lineWidth = size; ctx.beginPath();
        ctx.moveTo(side * 44 + offset, 60); ctx.lineTo(side * 78 + offset, 182); ctx.stroke();
      }
    }
    oval(ctx, 0, 5, 117, 117, "#bc8352");
    const rim = ctx.createLinearGradient(-38, -118, 38, 113);
    rim.addColorStop(0, "#fff0bd"); rim.addColorStop(.38, "#f6ce91"); rim.addColorStop(1, "#da985d");
    ctx.fillStyle = rim; ctx.beginPath(); ctx.arc(0, 0, 117, 0, Math.PI * 2); ctx.fill();
    oval(ctx, 0, -1, 108, 108, "#be8854");
    ctx.restore();
    RINGS.forEach((fill, i) => {
      const r = (10 - i) * ARCHERY.ring * PX;
      oval(ctx, FACE.x, FACE.y, r, r, fill);
      ctx.strokeStyle = i === 2 || i === 3 ? "rgba(255, 255, 255, .35)" : "rgba(58, 51, 64, .16)"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(FACE.x, FACE.y, r, 0, Math.PI * 2); ctx.stroke();
    });
    const glaze = ctx.createRadialGradient(FACE.x - FACE.radius * .4, FACE.y - FACE.radius * .55, 0, FACE.x, FACE.y, FACE.radius);
    glaze.addColorStop(0, "rgba(255,255,255,.24)"); glaze.addColorStop(.82, "rgba(255,255,255,0)"); glaze.addColorStop(1, "rgba(112,64,52,.09)");
    ctx.fillStyle = glaze; ctx.beginPath(); ctx.arc(FACE.x, FACE.y, FACE.radius, 0, Math.PI * 2); ctx.fill();
    // The small centre circle is half a 10-ring. A hit here is still 10 points.
    const centre = ARCHERY.x10Radius * PX;
    oval(ctx, FACE.x, FACE.y, centre, centre, "#fff2a5");
    ctx.strokeStyle = "#72431d"; ctx.lineWidth = 1.15;
    ctx.beginPath(); ctx.arc(FACE.x, FACE.y, centre, 0, Math.PI * 2); ctx.stroke();
    ctx.save(); ctx.translate(FACE.x, FACE.y);
    ctx.beginPath(); ctx.moveTo(-1.2, -1.2); ctx.lineTo(1.2, 1.2); ctx.moveTo(1.2, -1.2); ctx.lineTo(-1.2, 1.2); ctx.stroke(); ctx.restore();
    // A windsock stands beside the target. Only its fabric moves.
    oval(ctx, 47, 393, 15, 4, "rgba(49,87,60,.16)");
    rounded(ctx, 44, 313, 6, 80, 3, "#7c9fb3"); rounded(ctx, 45, 314, 2.5, 77, 2, "#eff9ff");
    oval(ctx, 47, 312, 5, 5, "#e97154"); oval(ctx, 46, 310, 2.5, 2, "#ffc7aa");
  }
  private windsock(ctx: CanvasRenderingContext2D, now: number) {
    const force = Math.min(1, Math.abs(this.wind) / ARCHERY.windMax);
    const ripple = (t: number) => this.calm ? 0 : Math.sin(now / 190 - 5 * t) * t * 2.2;
    ctx.save(); ctx.translate(47, 323); ctx.scale(this.wind < 0 ? -1 : 1, 1);
    ctx.rotate((1 - force) ** 2 * 1.05);
    const shade = ctx.createLinearGradient(0, -8, 0, 8);
    shade.addColorStop(0, "rgba(255,255,255,.58)"); shade.addColorStop(.48, "rgba(255,255,255,0)"); shade.addColorStop(1, "rgba(92,40,32,.36)");
    for (let stripe = 0; stripe < 5; stripe++) {
      const a = stripe / 5, b = (stripe + 1) / 5, y1 = ripple(a), y2 = ripple(b);
      const r1 = 8 - a * 4, r2 = 8 - b * 4;
      ctx.beginPath(); ctx.moveTo(a * 40, y1 - r1); ctx.lineTo(b * 40 + .4, y2 - r2);
      ctx.lineTo(b * 40 + .4, y2 + r2); ctx.lineTo(a * 40, y1 + r1); ctx.closePath();
      ctx.fillStyle = stripe % 2 ? "#fffaf1" : "#f46c53"; ctx.fill(); ctx.fillStyle = shade; ctx.fill();
    }
    oval(ctx, 0, 0, 2.5, 8, "#ae483c"); ctx.restore();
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
    ctx.save(); ctx.translate(at.x, at.y); ctx.rotate(.5 + wobble); ctx.scale(TARGET_SCALE, TARGET_SCALE);
    oval(ctx, 1, 2, 4, 3, "rgba(58, 51, 64, .25)");
    ctx.strokeStyle = "#8a6440"; ctx.lineWidth = 3; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 17); ctx.stroke();
    ctx.fillStyle = "#a98ae0";
    for (const side of [-1, 1]) { ctx.beginPath(); ctx.moveTo(0, 11); ctx.lineTo(side * 6, 15); ctx.lineTo(side * 6, 25); ctx.lineTo(0, 21); ctx.closePath(); ctx.fill(); }
    ctx.restore();
  }
  protected draw(ctx: CanvasRenderingContext2D, now: number) {
    const { flight, hold } = this;
    const since = flight ? Math.max(0, now - flight.start) : 0;
    this.windsock(ctx, now);
    this.stuck.forEach((result, i) => {
      const fresh = flight?.landed && i === this.stuck.length - 1 ? since - FLY_MS : 999;
      ctx.save();
      if (hold) ctx.globalAlpha = .32;
      this.stuckArrow(ctx, result, fresh < 300 ? Math.sin(fresh / 18) * .16 * (1 - fresh / 300) : 0);
      ctx.restore();
    });
    const sight = hold ? this.at((() => { const aim = this.aim(now), sway = swayAt(this.seed, this.index, aim.held); return { x: aim.x + sway.x, y: aim.y + sway.y }; })()) : null;
    const pull = hold ? between((hold.at.y - hold.from.y) / PULL.full, 0, 1) : 0, drawn = hold && hold.at.y - hold.from.y >= PULL.cancel;
    const angle = sight && drawn ? Math.atan2(sight.x - BOW.x, BOW.y - sight.y) : 0;
    // The bow goes down out of sight with its empty string and comes back with the next arrow.
    const away = flight ? Math.min(1, since / 260) : this.mode === "over" ? 1 : 1 - ease(Math.min(1, (now - this.readyAt) / 380));
    if (drawn && sight) {
      ctx.save(); ctx.strokeStyle = "rgba(255, 255, 255, .9)"; ctx.lineWidth = 2.5; ctx.setLineDash([5, 7]); ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(BOW.x + Math.sin(angle) * 74, BOW.y - Math.cos(angle) * 74); ctx.lineTo(sight.x - Math.sin(angle) * 22, sight.y + Math.cos(angle) * 22); ctx.stroke(); ctx.restore();
    }
    if (away < 1) {
      const height = BOW.width * 472 / 520;
      ctx.save(); ctx.translate(BOW.x, BOW.y + away * 190 + pull * 16); ctx.rotate(angle); ctx.scale(1 - pull * .05, 1 + pull * .06);
      if (this.pictures.bow) ctx.drawImage(this.pictures.bow, -BOW.width / 2, -height * .5, BOW.width, height);
      ctx.restore();
    }
    if (flight && !flight.landed) {
      // The tip lands at the scored coordinate as the shaft recedes in perspective.
      const t = Math.min(1, since / FLY_MS), share = t / (.45 + .55 * t), to = this.at(flight.result);
      const tilt = Math.atan2(to.x - BOW.x, BOW.y - to.y), size = mix(1.1, .28 * TARGET_SCALE, share);
      const tipX = mix(BOW.x + Math.sin(tilt) * 76, to.x, share);
      const tipY = mix(BOW.y - Math.cos(tilt) * 76, to.y, share) - 48 * share * (1 - share);
      this.arrow(ctx, tipX - Math.sin(tilt) * 70 * size, tipY + Math.cos(tilt) * 70 * size, tilt, size);
    }
    if (drawn && sight) {
      ctx.save(); ctx.translate(sight.x, sight.y);
      // Leave the horizontal wind correction and the inner ring visible.
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2;
        ctx.moveTo(14 * Math.cos(a + .32), 14 * Math.sin(a + .32));
        ctx.arc(0, 0, 14, a + .32, a + Math.PI / 2 - .32);
      }
      ctx.lineWidth = 4; ctx.strokeStyle = "#fff"; ctx.stroke();
      ctx.lineWidth = 2; ctx.strokeStyle = "#dc422e"; ctx.stroke();
      oval(ctx, 0, 0, 2, 2, "#fff"); oval(ctx, 0, 0, 1.4, 1.4, "#bd271d");
      ctx.restore();
    }
  }
}
