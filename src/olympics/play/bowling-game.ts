import { BOWLING, LANE, PIN_FRAME_DT, ballSlope, ballSpeed, ballStart, startBowling, type BowlInput, type BowlResult, type BowlingGame, type PinState } from "../../../shared/olympics/bowling";
import type { ArcadeSound } from "../../arcade/sound";
import { readGesture, type GestureConfig, type GesturePoint } from "../../freethrow/gesture";
import { STAGE, StageGame, between, ease, mix, oval, rounded, type Dot } from "./stage";

/** The push along the lane: read like the other swipes, a little calmer sideways. */
const GESTURE: GestureConfig = { windowMs: 110, minRise: .07, minSpeed: .5, fullPowerSpeed: 4.4, fullAimSlope: .55, stallMs: 60 };
// The lane from behind the ball. Sizes shrink with distance; the pin deck is
// tipped toward the viewer so that its four rows can be told apart.
const FAR = 20.9, SIZE = 6115, DROP = 13398, HORIZON = -162, DECK_TILT = 15;
const REST_Y = -1.6;
const scaleAt = (y: number) => SIZE / (y + FAR);
const project = (x: number, y: number) => ({ x: STAGE.width / 2 + x * scaleAt(y), y: HORIZON + DROP / (y + FAR) - Math.max(0, y - LANE.length) * DECK_TILT, scale: scaleAt(y) });
const PIN_HEIGHT = .4, PIN_WIDTH = PIN_HEIGHT * 183 / 400;
const GRAB = 62;
const SETTLE_MS = 650;

export type BowlingMode = "ready" | "holding" | "rolling" | "over";
export interface BowlingCallbacks {
  onMode(mode: BowlingMode): void;
  onPlace(pos: number): void;
  onRoll(input: BowlInput): void;
  onResult(result: BowlResult, game: BowlingGame, before: { frame: number; turn: number }): void;
  onCancel(): void;
}
interface Rolling { result: BowlResult; start: number; before: { frame: number; turn: number }; knock: number; fellAt: (number | null)[]; crashed: boolean; reported: number | null; gutter: boolean }

export class BowlingLane extends StageGame<"ball" | "pin"> {
  private mode: BowlingMode = "ready";
  private pos = 0;
  private hold: { from: Dot; points: GesturePoint[]; lift: number } | null = null;
  private placing = false;
  private roll: Rolling | null = null;
  /** The ball's way in the last throw, left as a dashed line. */
  private trail: { pos: number; aim: number; until: number } | null = null;
  private risen = 0;

  constructor(canvas: HTMLCanvasElement, sound: ArcadeSound, private callbacks: BowlingCallbacks, private game: BowlingGame) {
    super(canvas, sound, { ball: "/olympics/ball.webp", pin: "/olympics/pin.webp" });
    if (game.over) this.mode = "over";
  }
  place(pos: number) {
    const next = Math.round(between(pos, -100, 100));
    if (next === this.pos || this.mode === "rolling") return;
    this.pos = next; this.callbacks.onPlace(next); this.wake();
  }
  /** Rolls without a gesture: for the keyboard and the tests. */
  throwBall(power: number, aim: number) { if (this.mode === "ready" && this.enabled) this.launch({ pos: this.pos, power, aim }); }

  private setMode(mode: BowlingMode) { if (this.mode !== mode) { this.mode = mode; this.callbacks.onMode(mode); } }
  private ballAt() { const at = project(ballStart(this.pos), REST_Y); return { x: at.x, y: at.y - LANE.ballRadius * at.scale, r: LANE.ballRadius * at.scale }; }
  private gesturePoint(at: Dot, event: PointerEvent): GesturePoint { return { x: at.x / STAGE.height, y: at.y / STAGE.height, t: event.timeStamp }; }
  protected pressed(at: Dot, event: PointerEvent) {
    if (this.mode !== "ready") return false;
    const ball = this.ballAt();
    this.sound.play("touch", { vary: true });
    if (Math.hypot(at.x - ball.x, at.y - ball.y) <= GRAB) { this.hold = { from: at, points: [this.gesturePoint(at, event)], lift: 0 }; this.setMode("holding"); return true; }
    if (at.y < STAGE.height * .62) return false;
    this.placing = true; this.placeAt(at.x);
    return true;
  }
  private placeAt(x: number) { this.place((x - STAGE.width / 2) / scaleAt(REST_Y) / BOWLING.posReach * 100); }
  protected dragged(at: Dot, event: PointerEvent) {
    if (this.placing) { this.placeAt(at.x); return; }
    if (!this.hold) return;
    this.hold.points.push(this.gesturePoint(at, event));
    while (this.hold.points.length > 2 && event.timeStamp - this.hold.points[0]!.t > 400) this.hold.points.shift();
    this.hold.lift = between(at.y - this.hold.from.y, -18, 30);
  }
  protected released(at: Dot, event: PointerEvent) {
    if (this.placing) { this.placing = false; return; }
    const hold = this.hold;
    if (!hold) return;
    hold.points.push(this.gesturePoint(at, event));
    this.hold = null;
    const { shot } = readGesture(hold.points, GESTURE);
    if (!shot) { this.setMode("ready"); this.callbacks.onCancel(); return; }
    this.launch({ pos: this.pos, power: shot.power, aim: shot.aim });
  }
  protected dropped() { this.placing = false; this.hold = null; if (this.mode === "holding") this.setMode("ready"); }

  private launch(input: BowlInput) {
    const before = { frame: this.game.frame, turn: this.game.turn }, standing = [...this.game.standing];
    this.rack = this.game.rack.map((spot, pin) => ({ ...spot, up: standing[pin]! }));
    const result = this.game.roll(input);
    this.roll = { result, start: performance.now(), before, knock: 0, fellAt: standing.map(() => null), crashed: false, reported: null, gutter: false };
    this.trail = null;
    this.sound.play("roll", { rate: mix(.85, 1.2, input.power / 100) });
    this.callbacks.onRoll(result.input);
    this.setMode("rolling");
    this.wake();
  }
  /** The pins as they stood when this throw began. */
  private rack: { x: number; y: number; up: boolean }[] = [];

  protected advance(now: number): boolean {
    const roll = this.roll;
    if (!roll) return this.mode === "holding" || now - this.risen < 420 || (this.trail !== null && now < this.trail.until);
    const { result } = roll, vy = ballSpeed(result.input.power) / Math.sqrt(1 + ballSlope(result.input.aim) ** 2);
    const crash = (now - roll.start) / 1000 - (-REST_Y / vy + result.rollS);
    if (result.gutterAt !== null) {
      const at = (now - roll.start) / 1000 * vy + REST_Y;
      if (!roll.gutter && at >= result.gutterAt) { roll.gutter = true; this.sound.play("gutter"); this.sound.vibrate(20); }
    } else if (crash >= 0) {
      if (!roll.crashed) {
        roll.crashed = true;
        this.sound.play(result.fallen.length === 10 ? "strike" : result.fallen.length ? "pins" : "touch", { gain: result.fallen.length ? mix(.45, 1, result.fallen.length / 10) : .4 });
        this.sound.vibrate(result.fallen.length > 5 ? [16, 20, 24] : 14);
      }
      const frame = Math.min(result.frames.length - 1, Math.floor(crash / PIN_FRAME_DT));
      result.frames[frame]!.pins.forEach((pin, index) => { if (pin?.fallen && roll.fellAt[index] === null) roll.fellAt[index] = now; });
    }
    const length = result.gutterAt !== null ? .55 : result.frames.length * PIN_FRAME_DT;
    if (roll.reported === null && crash >= Math.min(length, 1.5)) {
      roll.reported = now;
      this.callbacks.onResult(result, this.game, roll.before);
    }
    if (roll.reported !== null && now - roll.reported >= SETTLE_MS) {
      this.roll = null; this.risen = now;
      this.trail = { pos: result.input.pos, aim: result.input.aim, until: now + 1_600 };
      this.setMode(this.game.over ? "over" : "ready");
    }
    return true;
  }

  protected paintBackdrop(ctx: CanvasRenderingContext2D) {
    const { width, height } = STAGE, centre = width / 2;
    const wall = ctx.createLinearGradient(0, 0, 0, 200);
    wall.addColorStop(0, "#e6f1fb"); wall.addColorStop(1, "#cfe2f5");
    ctx.fillStyle = wall; ctx.fillRect(0, 0, width, height);
    // Side floors, the gutters, then the boards.
    const edge = (x: number, from: number, to: number, fill: string | CanvasGradient, x2 = -x) => {
      const a = project(x, to), b = project(x2, to), c = project(x2, from), d = project(x, from);
      ctx.fillStyle = fill; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y); ctx.closePath(); ctx.fill();
    };
    const near = -3.6, end = LANE.pit;
    ctx.fillStyle = "#d7e7f7"; ctx.fillRect(0, project(0, LANE.length).y, width, height);
    edge(LANE.half + .24, 0, end, "#9fb4cd");
    edge(LANE.half + .24, 0, end, "rgba(58, 51, 64, .06)", LANE.half + .06);
    const wood = ctx.createLinearGradient(0, 180, 0, height);
    wood.addColorStop(0, "#f3cf96"); wood.addColorStop(.55, "#f7dcae"); wood.addColorStop(1, "#fbe7c4");
    edge(LANE.half, near, end, wood);
    edge(LANE.half + .6, near, -.02, "#f7dcae");
    // Boards.
    ctx.strokeStyle = "rgba(178, 124, 60, .22)"; ctx.lineWidth = 1;
    for (let i = -4; i <= 4; i++) { const a = project(i * LANE.half / 4.5, end), b = project(i * LANE.half / 4.5, near); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
    const foul = project(0, 0), foulHalf = (LANE.half + .6) * foul.scale;
    ctx.strokeStyle = "#b0703e"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(centre - foulHalf, foul.y); ctx.lineTo(centre + foulHalf, foul.y); ctx.stroke();
    // Seven arrows to aim by.
    ctx.fillStyle = "#c8804a";
    for (let i = -3; i <= 3; i++) {
      const at = project(i * .14, 4.6 - Math.abs(i) * .55), size = .03 * at.scale;
      ctx.beginPath(); ctx.moveTo(at.x, at.y - size * 1.5); ctx.lineTo(at.x + size, at.y + size * .5); ctx.lineTo(at.x - size, at.y + size * .5); ctx.closePath(); ctx.fill();
    }
    // The dark pit behind the pins, under a coral board.
    const back = project(0, end), half = (LANE.half + .24) * scaleAt(LANE.length) + 4;
    rounded(ctx, centre - half, 92, half * 2, back.y - 92 + 6, [10, 10, 0, 0], "#3a3340");
    rounded(ctx, centre - half - 6, 84, half * 2 + 12, 20, 10, "#f47c66");
    rounded(ctx, centre - half - 6, 84, half * 2 + 12, 9, [10, 10, 0, 0], "#f9998a");
    // The deck itself, over the pit.
    edge(LANE.half, LANE.length - .3, LANE.length + 1.05, "#f3cf96");
  }
  private pinImage(ctx: CanvasRenderingContext2D, x: number, y: number, fallen: number, side: number, alpha = 1) {
    const at = project(x, y), height = PIN_HEIGHT * at.scale, width = PIN_WIDTH * at.scale, picture = this.pictures.pin;
    ctx.save();
    ctx.globalAlpha = alpha;
    if (fallen < .5) oval(ctx, at.x + 3, at.y, width * .42, 3, "rgba(58, 51, 64, .18)");
    ctx.translate(at.x, at.y);
    if (fallen) { ctx.translate(0, -width * .32 * fallen); ctx.rotate(side * fallen * Math.PI / 2); }
    if (picture) ctx.drawImage(picture, -width / 2, -height, width, height);
    else rounded(ctx, -width / 3, -height, width * 2 / 3, height, width / 3, "#fffdf7");
    ctx.restore();
  }
  private ballImage(ctx: CanvasRenderingContext2D, x: number, y: number, spin: number, sink = 0) {
    const at = project(x, y), r = LANE.ballRadius * at.scale, cy = at.y - r + sink * r;
    ctx.save();
    if (!sink) oval(ctx, at.x + r * .12, at.y - 1, r * .86, r * .24, "rgba(58, 51, 64, .2)");
    ctx.translate(at.x, cy); ctx.rotate(spin);
    if (this.pictures.ball) ctx.drawImage(this.pictures.ball, -r, -r, r * 2, r * 2);
    else oval(ctx, 0, 0, r, r, "#7db4ec");
    ctx.restore();
  }
  private line(ctx: CanvasRenderingContext2D, pos: number, aim: number, color: string, to: number = LANE.length - .2) {
    ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.lineCap = "round"; ctx.setLineDash([8, 9]);
    ctx.beginPath();
    for (let y = 0; y <= to; y += to / 24) { const at = project(between(ballStart(pos) + ballSlope(aim) * y, -LANE.half, LANE.half), y); if (y) ctx.lineTo(at.x, at.y); else ctx.moveTo(at.x, at.y); }
    ctx.stroke(); ctx.restore();
  }
  protected draw(ctx: CanvasRenderingContext2D, now: number) {
    const { roll } = this;
    if (roll) { this.drawRoll(ctx, roll, now); return; }
    // New pins come down from above; the ones left standing stay.
    const drop = 1 - ease(between((now - this.risen) / 380, 0, 1)), fresh = this.game.turn === 0;
    if (this.mode !== "over") {
      const spots = this.game.rack.map((spot, pin) => ({ ...spot, pin })).filter(spot => this.game.standing[spot.pin]).sort((a, b) => b.y - a.y);
      ctx.save();
      if (fresh && drop > 0) { ctx.translate(0, -46 * drop); ctx.globalAlpha = 1 - drop; }
      for (const spot of spots) this.pinImage(ctx, spot.x, spot.y, 0, 0, fresh ? 1 - drop : 1);
      ctx.restore();
      if (this.trail && now < this.trail.until) this.line(ctx, this.trail.pos, this.trail.aim, `rgba(224, 90, 68, ${.75 * between((this.trail.until - now) / 500, 0, 1)})`);
      else this.line(ctx, this.pos, 0, "rgba(255, 255, 255, .85)", 9);
      const ball = this.ballAt();
      if (this.mode === "ready") for (const side of [-1, 1]) {
        ctx.save(); ctx.strokeStyle = "rgba(107, 98, 114, .75)"; ctx.lineWidth = 3; ctx.lineCap = "round"; ctx.lineJoin = "round";
        const x = ball.x + side * (ball.r + 20 + 3 * Math.sin(now / 260));
        ctx.beginPath(); ctx.moveTo(x, ball.y); ctx.lineTo(x + side * 22, ball.y); ctx.moveTo(x + side * 14, ball.y - 8); ctx.lineTo(x + side * 22, ball.y); ctx.lineTo(x + side * 14, ball.y + 8); ctx.stroke(); ctx.restore();
      }
      ctx.save(); ctx.translate(0, this.hold?.lift ?? 0);
      this.ballImage(ctx, ballStart(this.pos), REST_Y, 0);
      ctx.restore();
    }
  }
  private drawRoll(ctx: CanvasRenderingContext2D, roll: Rolling, now: number) {
    const { result } = roll, slope = ballSlope(result.input.aim), start = ballStart(result.input.pos), vy = ballSpeed(result.input.power) / Math.sqrt(1 + slope * slope);
    const seconds = Math.max(0, now - roll.start) / 1000, y = seconds * vy + REST_Y, crash = seconds - (-REST_Y / vy + result.rollS);
    const spin = seconds * 9, x = start + slope * Math.max(0, y);
    this.line(ctx, result.input.pos, result.input.aim, "rgba(224, 90, 68, .55)", Math.min(LANE.length - .2, result.gutterAt ?? 99));
    const things: { y: number; draw: () => void }[] = [];
    const index = crash / PIN_FRAME_DT, frame = crash >= 0 && result.frames.length ? result.frames[Math.min(result.frames.length - 1, Math.floor(index))]! : null;
    const next = frame ? result.frames[Math.min(result.frames.length - 1, Math.floor(index) + 1)]! : null, share = Math.min(1, index - Math.floor(index));
    this.rack.forEach((spot, pin) => {
      if (!spot.up) return;
      const at: PinState | null = frame?.pins[pin] ?? null, to = next?.pins[pin] ?? at;
      const px = at && to ? mix(at.x, to.x, share) : spot.x, py = at && to ? mix(at.y, to.y, share) : spot.y;
      const fell = roll.fellAt[pin] ?? null, down = fell === null ? 0 : ease(Math.min(1, (now - fell) / 260));
      // What has fallen fades as the sweeper comes for it.
      const gone = roll.reported === null ? 0 : between((now - roll.reported) / SETTLE_MS, 0, 1);
      if (at?.gone) return;
      things.push({ y: py, draw: () => this.pinImage(ctx, px, py, down, px < spot.x || (px === spot.x && pin % 2) ? -1 : 1, down ? 1 - gone : 1) });
    });
    if (result.gutterAt !== null && y >= result.gutterAt) {
      const side = Math.sign(slope) || 1;
      if (y < LANE.pit) things.push({ y, draw: () => this.ballImage(ctx, side * (LANE.half + .13), y, spin, .5) });
    } else if (frame && next) {
      const bx = mix(frame.ball.x, next.ball.x, share), by = mix(frame.ball.y, next.ball.y, share);
      if (by < LANE.pit) things.push({ y: by, draw: () => this.ballImage(ctx, bx, by, spin) });
    } else things.push({ y, draw: () => this.ballImage(ctx, x, y, spin) });
    things.sort((a, b) => b.y - a.y).forEach(thing => thing.draw());
  }
}
export { startBowling };
