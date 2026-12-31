import { BOOTH, DOLL, SHOOTING, openRange, type GunInput, type GunResult, type Range } from "../../../shared/olympics/shooting";
import type { ArcadeSound } from "../../arcade/sound";
import { STAGE, StageGame, between, oval, rounded, type Dot } from "./stage";

export type ShootingMode = "count" | "live" | "over";
export interface ShootingCallbacks {
  onMode(mode: ShootingMode): void;
  /** "시작!": the clock of the inputs runs from this performance.now(). */
  onStart(at: number): void;
  onShot(input: GunInput, result: GunResult, index: number): void;
}
/** From the opening curtain to "시작!". */
const COUNT_MS = 1_400;
const END_MS = 900;
interface Mark extends Dot { at: number; result: GunResult }

export class ShootingBooth extends StageGame<"doll"> {
  private mode: ShootingMode = "count";
  private readonly range: Range;
  private readonly opened = performance.now();
  private start = 0;
  private shots = 0;
  private lastT = -SHOOTING.reloadMs;
  private marks: Mark[] = [];
  /** Where a mouse points: a finger has no place until it touches. */
  private sight: Dot | null = null;
  private endedAt = 0;

  constructor(canvas: HTMLCanvasElement, sound: ArcadeSound, private callbacks: ShootingCallbacks, seed: number) {
    super(canvas, sound, { doll: "/olympics/doll.webp" });
    this.range = openRange(seed);
    sound.play("curtain");
    canvas.addEventListener("pointermove", this.hover);
    canvas.addEventListener("pointerleave", this.unhover);
  }
  destroy() {
    this.canvas.removeEventListener("pointermove", this.hover);
    this.canvas.removeEventListener("pointerleave", this.unhover);
    super.destroy();
  }
  private hover = (event: PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    const rect = this.canvas.getBoundingClientRect();
    this.sight = { x: (event.clientX - rect.left) / rect.width * STAGE.width, y: (event.clientY - rect.top) / rect.height * STAGE.height };
  };
  private unhover = () => { this.sight = null; };
  private setMode(mode: ShootingMode) { if (this.mode !== mode) { this.mode = mode; this.callbacks.onMode(mode); } }
  protected pressed(at: Dot) { this.fire(at); return false; }
  /** One tap, one bullet. */
  fire(at: Dot) {
    if (this.mode !== "live" || !this.enabled || this.shots >= BOOTH.bullets) return;
    const t = Math.round(performance.now() - this.start);
    if (t - this.lastT < SHOOTING.reloadMs) return;
    const input: GunInput = { x: Math.round(between(at.x, 0, BOOTH.width)), y: Math.round(between(at.y, 0, BOOTH.height)), t };
    const result = this.range.shoot(input);
    this.lastT = t; this.shots++;
    this.marks = [...this.marks.slice(-3), { x: input.x, y: input.y, at: performance.now(), result }];
    this.sound.play("cork", { vary: true });
    if (result.points) this.sound.play("doll", { vary: true, at: .04, gain: result.points === 2 ? 1 : .75 });
    this.sound.vibrate(result.points ? 20 : 8);
    this.callbacks.onShot(input, result, this.shots - 1);
    if (this.shots >= BOOTH.bullets) this.endedAt = performance.now();
  }
  protected advance(now: number): boolean {
    if (this.mode === "count" && now - this.opened >= COUNT_MS) {
      this.start = now; this.sound.play("whistle");
      this.setMode("live"); this.callbacks.onStart(now);
    }
    if (this.endedAt && this.mode === "live" && now - this.endedAt >= END_MS) this.setMode("over");
    return this.mode !== "over" || now - this.endedAt < 2_000;
  }
  protected paintBackdrop(ctx: CanvasRenderingContext2D) {
    const { width, height } = STAGE;
    ctx.fillStyle = "#ddd0f7"; ctx.fillRect(0, 0, width, height);
    for (let x = 0; x < width; x += 36) {
      const fold = ctx.createLinearGradient(x, 0, x + 36, 0);
      fold.addColorStop(0, "#e9e0fb"); fold.addColorStop(.5, "#d9cbf6"); fold.addColorStop(1, "#e4d9fa");
      ctx.fillStyle = fold; ctx.fillRect(x, 0, 36, height);
    }
  }
  /** A plank with a dark slot along its back, where the dolls come out. */
  private shelf(ctx: CanvasRenderingContext2D, y: number, depth: number) {
    const { width } = STAGE;
    ctx.fillStyle = "rgba(58, 51, 64, .1)"; ctx.fillRect(0, y + depth, width, 8);
    ctx.fillStyle = "#efd0a0"; ctx.fillRect(0, y - 7, width, 9);
    const wood = ctx.createLinearGradient(0, y, 0, y + depth);
    wood.addColorStop(0, "#dcb27a"); wood.addColorStop(1, "#c99a5f");
    ctx.fillStyle = wood; ctx.fillRect(0, y + 2, width, depth);
    ctx.strokeStyle = "rgba(140, 96, 48, .22)"; ctx.lineWidth = 1.5;
    for (let x = 44; x < width; x += 88) { ctx.beginPath(); ctx.moveTo(x, y + 6); ctx.lineTo(x, y + depth - 2); ctx.stroke(); }
  }
  protected draw(ctx: CanvasRenderingContext2D, now: number) {
    const t = this.mode === "count" ? -1 : now - this.start, dolls = t >= 0 && !(this.endedAt && now - this.endedAt > 400) ? this.range.dolls(Math.round(t)) : [];
    BOOTH.shelves.forEach((shelf, index) => {
      for (const hole of BOOTH.holes) if (hole.shelf === index) oval(ctx, hole.x, shelf.y - 5, shelf.doll * .34, 6, "rgba(92, 62, 30, .55)");
      for (const doll of dolls) {
        const spot = BOOTH.holes[doll.hole]!;
        if (spot.shelf !== index) continue;
        const height = shelf.doll, wide = height * 258 / 420, picture = this.pictures.doll;
        ctx.save();
        ctx.beginPath(); ctx.rect(0, 0, STAGE.width, shelf.y); ctx.clip();
        ctx.translate(spot.x, shelf.y + (1 - doll.lift) * height);
        if (doll.hit) { ctx.rotate((spot.x < 180 ? -1 : 1) * (1 - doll.lift) * .5); ctx.scale(1, .82 + .18 * doll.lift); }
        if (picture) ctx.drawImage(picture, -wide / 2, -height, wide, height);
        else { rounded(ctx, -wide / 2, -height, wide, height, wide / 2, "#fffdf7"); oval(ctx, 0, -height * DOLL.head.y, height * DOLL.head.r, height * DOLL.head.r, "#ffd866"); oval(ctx, 0, -height * DOLL.chest.y, height * DOLL.chest.r, height * DOLL.chest.r, "#f47c66"); }
        ctx.restore();
      }
      this.shelf(ctx, shelf.y, index === 2 ? STAGE.height - shelf.y : 44);
    });
    // The awning, and the curtain lifting as the booth opens.
    const stripes = 10, each = STAGE.width / stripes;
    if (this.mode === "count") {
      const lift = between((now - this.opened - 500) / 700, 0, 1), drop = 1 - lift * lift;
      ctx.fillStyle = "#a98ae0"; ctx.fillRect(0, 0, STAGE.width, STAGE.height * drop);
      ctx.fillStyle = "rgba(255, 255, 255, .12)"; for (let x = 0; x < STAGE.width; x += 40) ctx.fillRect(x, 0, 18, STAGE.height * drop);
      if (drop > .05) { ctx.fillStyle = "#ffd866"; ctx.fillRect(0, STAGE.height * drop - 10, STAGE.width, 10); }
    }
    for (let i = 0; i < stripes; i++) rounded(ctx, i * each, -10, each, 58, [0, 0, each / 2, each / 2], i % 2 ? "#fff6e6" : "#f47c66");
    ctx.fillStyle = "rgba(58, 51, 64, .06)"; ctx.fillRect(0, 0, STAGE.width, 12);
    for (const mark of this.marks) {
      const age = now - mark.at;
      if (age > 520) continue;
      ctx.save(); ctx.translate(mark.x, mark.y); ctx.globalAlpha = 1 - age / 520;
      if (mark.result.points) {
        ctx.strokeStyle = mark.result.points === 2 ? "#ffd866" : "#fff"; ctx.lineWidth = 4; ctx.lineCap = "round";
        for (let i = 0; i < 8; i++) { const angle = i * Math.PI / 4, from = 16 + age / 26, to = from + 9; ctx.beginPath(); ctx.moveTo(Math.cos(angle) * from, Math.sin(angle) * from); ctx.lineTo(Math.cos(angle) * to, Math.sin(angle) * to); ctx.stroke(); }
      } else oval(ctx, 0, 0, 7 + age / 40, 7 + age / 40, "rgba(107, 98, 114, .35)");
      ctx.restore();
    }
    const last = this.marks[this.marks.length - 1], sight = this.sight ?? (last && now - last.at < 700 ? last : null);
    if (sight && this.mode === "live") this.crosshair(ctx, sight);
  }
  private crosshair(ctx: CanvasRenderingContext2D, at: Dot) {
    ctx.save(); ctx.translate(at.x, at.y);
    for (const [width, color] of [[7, "rgba(255, 255, 255, .9)"], [3, "#e4523b"]] as const) {
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); ctx.arc(0, 0, 18, 0, Math.PI * 2);
      for (const [dx, dy] of [[0, -1], [0, 1], [1, 0], [-1, 0]] as const) { ctx.moveTo(dx * 11, dy * 11); ctx.lineTo(dx * 26, dy * 26); }
      ctx.stroke();
    }
    oval(ctx, 0, 0, 2.4, 2.4, "#e4523b");
    ctx.restore();
  }
}
