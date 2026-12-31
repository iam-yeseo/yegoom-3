import { Quaternion, Vector3 } from "three";
import { BOWLING, LANE, PIN_FRAME_DT, ballSlope, ballSpeed, ballStart, type BowlInput, type BowlResult, type BowlingGame, type PinSpot } from "../../../shared/olympics/bowling";
import type { ArcadeSound } from "../../arcade/sound";
import { readGesture, type GestureConfig, type GesturePoint } from "../../freethrow/gesture";
import { reduced } from "../../motion";
import { BowlingScene, SQUEEZE, blend, depthOf, shot, type Shot } from "./bowling-scene";
import { PIN_MIDDLE, floorAt, tumble, type PinPose, type Tumble } from "./bowling-tumble";
import { FingerStage, STAGE, between, ease, mix, type Dot } from "./stage";

/** The push along the lane: read like the other swipes, a little calmer sideways. */
const GESTURE: GestureConfig = { windowMs: 110, minRise: .07, minSpeed: .5, fullPowerSpeed: 4.4, fullAimSlope: .55, stallMs: 60 };
/** Where the ball waits, behind the foul line (m). */
const REST_Y = -1.6, REST_Z = depthOf(REST_Y), R: number = LANE.ballRadius;
const GRAB = 62;
const DECK = depthOf(LANE.length);
const READY = shot([0, 1.95, 4.6], [0, -.05, -4.2], 31), CRASH = shot([0, 1.18, DECK + 2.7], [0, .14, DECK - .3], 40);
/** The crash starts at the shortened lane's pace and comes up to full speed in this time (s). */
const CATCH_UP = .7;
/** After the last pin: a look at them, then the sweeper, the way back and the new pins (s). */
const LOOK = .4, CHEER = .85, SWEEP = { down: .16, across: .42 }, BACK = { from: .5, takes: .8 }, LOWER = { from: .75, takes: .5 }, DONE = 1.3;
const LIFT = 1.7;

export type BowlingMode = "loading" | "ready" | "holding" | "rolling" | "over";
export interface BowlingCallbacks {
  onMode(mode: BowlingMode): void;
  onPlace(pos: number): void;
  onRoll(input: BowlInput): void;
  onResult(result: BowlResult, game: BowlingGame, before: { frame: number; turn: number }): void;
  onCancel(): void;
  /** The alley did not arrive, or cannot be shown. */
  onError(): void;
}
interface Rolling {
  result: BowlResult; crash: Tumble; start: number; before: { frame: number; turn: number };
  rack: readonly PinSpot[]; crashed: boolean; gutter: boolean; reported: number | null;
}
const smooth = (share: number) => share * share * (3 - 2 * share);
/** How far something that starts at `from` and takes `takes` has come. */
const part = (at: number, { from, takes }: { from: number; takes: number }) => between((at - from) / takes, 0, 1);

/** 볼링 in the round. The judge (shared/olympics/bowling.ts) decides every throw at
 * once; this rolls the ball there, lets the pins fall and moves the camera. */
export class BowlingLane extends FingerStage {
  private mode: BowlingMode = "loading";
  private pos = 0;
  private hold: { from: Dot; points: GesturePoint[]; lift: number } | null = null;
  private placing = false;
  private roll: Rolling | null = null;
  /** The ball's way in the last throw, left as a dashed line. */
  private trail: { pos: number; aim: number; until: number } | null = null;
  private risen = 0;
  private readonly scene: BowlingScene;
  private readonly pose: PinPose = { x: 0, h: 0, y: 0, turn: new Quaternion() };
  private readonly view: Shot = shot([0, 0, 0], [0, 0, 0], 30);
  /** The ball turns by the way it has come since the last picture. */
  private readonly ball = { x: 0, h: R, z: REST_Z, turn: new Quaternion() };
  private readonly shaded = { x: NaN, z: NaN };
  private lead = 0;
  private last = 0;

  constructor(canvas: HTMLCanvasElement, sound: ArcadeSound, private callbacks: BowlingCallbacks, private game: BowlingGame) {
    const scene = new BowlingScene(canvas);
    super(canvas, sound);
    this.scene = scene;
    scene.ready.then(() => {
      if (this.destroyed) return;
      scene.setNeighbours(this.game.rack);
      this.begin();
    }, () => { if (!this.destroyed) this.callbacks.onError(); });
  }
  destroy() { super.destroy(); this.scene.dispose(); }
  /** Another round on the same lane. */
  restart(game: BowlingGame) {
    this.game = game; this.roll = this.trail = this.hold = null; this.pos = 0;
    if (this.mode !== "loading") this.begin();
  }
  private begin() { this.risen = performance.now(); this.setMode(this.game.over ? "over" : "ready"); this.wake(); }
  place(pos: number) {
    const next = Math.round(between(pos, -100, 100));
    if (next === this.pos || (this.mode !== "ready" && this.mode !== "holding")) return;
    this.pos = next; this.callbacks.onPlace(next); this.wake();
  }

  private setMode(mode: BowlingMode) { if (this.mode !== mode) { this.mode = mode; this.callbacks.onMode(mode); } }
  private gesturePoint(at: Dot, event: PointerEvent): GesturePoint { return { x: at.x / STAGE.height, y: at.y / STAGE.height, t: event.timeStamp }; }
  protected pressed(at: Dot, event: PointerEvent) {
    if (this.mode !== "ready") return false;
    const ball = this.scene.onStage(ballStart(this.pos), R, REST_Z);
    this.sound.play("touch", { vary: true });
    if (Math.hypot(at.x - ball.x, at.y - ball.y) <= GRAB) { this.hold = { from: at, points: [this.gesturePoint(at, event)], lift: 0 }; this.setMode("holding"); return true; }
    if (at.y < STAGE.height * .62) return false;
    this.placing = true; this.placeAt(at);
    return true;
  }
  private placeAt(at: Dot) { this.place(this.scene.across(at, R, REST_Z) / BOWLING.posReach * 100); }
  protected dragged(at: Dot, event: PointerEvent) {
    if (this.placing) { this.placeAt(at); return; }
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
    const { shot: push } = readGesture(hold.points, GESTURE);
    if (!push) { this.setMode("ready"); this.callbacks.onCancel(); return; }
    this.launch({ pos: this.pos, power: push.power, aim: push.aim });
  }
  protected dropped() { this.placing = false; this.hold = null; if (this.mode === "holding") this.setMode("ready"); }

  private launch(input: BowlInput) {
    const before = { frame: this.game.frame, turn: this.game.turn }, rack = this.game.rack;
    const result = this.game.roll(input);
    this.standing = rack.map((_, pin) => result.frames[0] ? result.frames[0].pins[pin] !== null : this.game.standing[pin]!);
    this.roll = { result, crash: tumble(result, rack), start: performance.now(), before, rack, crashed: false, gutter: false, reported: null };
    this.trail = null;
    this.sound.play("roll", { rate: mix(.85, 1.2, input.power / 100) });
    this.callbacks.onRoll(result.input);
    this.setMode("rolling");
    this.wake();
  }
  /** The pins as they stood when this throw began. */
  private standing: boolean[] = [];
  /** Seconds since the throw, and into the crash (negative before it). */
  private times(roll: Rolling, now: number) {
    const { input, rollS } = roll.result, vy = ballSpeed(input.power) / Math.sqrt(1 + ballSlope(input.aim) ** 2);
    const seconds = Math.max(0, now - roll.start) / 1000, past = seconds - (-REST_Y / vy + rollS), run = between(past, 0, CATCH_UP);
    return { vy, seconds, past, crash: past < 0 ? past : SQUEEZE * past + (1 - SQUEEZE) * (run * run / 2 / CATCH_UP + past - run) };
  }
  private lookFor(roll: Rolling) { return roll.result.fallen.length === 10 || (roll.before.turn === 1 && this.game.turn === 0 && this.cleared(roll)) ? CHEER : LOOK; }
  private cleared(roll: Rolling) { return this.standing.every((up, pin) => !up || roll.result.fallen.includes(pin)); }

  protected advance(now: number): boolean {
    const { roll } = this;
    if (!roll) return this.mode !== "loading" && this.mode !== "over" || now - this.risen < 600;
    const { result } = roll, { vy, seconds, crash } = this.times(roll, now);
    if (result.gutterAt !== null) {
      if (!roll.gutter && seconds * vy + REST_Y >= result.gutterAt) { roll.gutter = true; this.sound.play("gutter"); this.sound.vibrate(20); }
    } else if (crash >= 0 && !roll.crashed) {
      roll.crashed = true;
      this.sound.play(result.fallen.length === 10 ? "strike" : result.fallen.length ? "pins" : "touch", { gain: result.fallen.length ? mix(.45, 1, result.fallen.length / 10) : .4 });
      this.sound.vibrate(result.fallen.length > 5 ? [16, 20, 24] : 14);
    }
    const length = result.gutterAt !== null ? .55 : result.frames.length * PIN_FRAME_DT;
    if (roll.reported === null && crash >= Math.min(length, 1.5)) {
      roll.reported = now;
      this.callbacks.onResult(result, this.game, roll.before);
    }
    const after = roll.reported === null ? -1 : (now - roll.reported) / 1000 - this.lookFor(roll);
    // The last throw of a game stays in the picture.
    if (this.game.over && after >= .3) { this.setMode("over"); return crash < roll.crash.seconds; }
    if (after >= DONE) {
      this.roll = null; this.risen = 0;
      this.trail = { pos: result.input.pos, aim: result.input.aim, until: now + 1_600 };
      this.setMode("ready");
    }
    return true;
  }

  protected resize() { this.scene.resize(); }
  protected render(now: number) {
    const passed = Math.min(.1, (now - this.last) / 1000);
    this.last = now;
    if (this.mode === "loading") { this.scene.setBall(null); this.scene.setArrows(null); this.scene.setLine(null); this.scene.look(READY); }
    else if (this.roll) this.showRoll(this.roll, now, passed);
    else this.showReady(now, passed);
    // Shadows are drawn again only when something that throws one has moved.
    const still = !this.roll && now - this.risen > 700 && this.ball.x === this.shaded.x && this.ball.z === this.shaded.z;
    this.shaded.x = this.ball.x; this.shaded.z = this.ball.z;
    this.scene.render(!still);
  }
  /** The camera leans a little after the ball. */
  private lean(x: number, passed: number) { this.lead += (x * .32 - this.lead) * (reduced() ? 1 : 1 - Math.exp(-passed * 9)); }
  private aimCamera(share: number, push = 0, shake = 0) {
    const { view } = this;
    blend(view, READY, CRASH, share);
    view.eye.x += this.lead; view.aim.x += this.lead * .4;
    view.eye.z -= push; view.eye.y += shake; view.aim.y += shake * .6;
    this.scene.look(view);
  }
  private standPins(up: readonly boolean[], rack: readonly PinSpot[], lift: number) {
    rack.forEach((spot, pin) => {
      if (!up[pin]) { this.scene.setPin(pin, null); return; }
      this.pose.turn.identity(); this.pose.x = spot.x; this.pose.y = spot.y; this.pose.h = PIN_MIDDLE + lift;
      this.scene.setPin(pin, this.pose);
    });
  }
  private line(pos: number, aim: number, to: number, color: number, opacity: number) {
    // The way bends nowhere, so two places tell it; it starts just before the ball.
    const x = (y: number) => between(ballStart(pos) + ballSlope(aim) * y, -LANE.half, LANE.half);
    this.scene.setLine({ from: [x(0), depthOf(-.95)], to: [x(to), depthOf(to)], color, opacity });
  }
  private waitingBall(arrived: number) {
    const x = ballStart(this.pos), z = REST_Z + (this.hold?.lift ?? 0) * .009, drop = (1 - arrived) ** 2;
    Object.assign(this.ball, { x, z, h: R + .5 * drop }); this.ball.turn.identity();
    this.scene.setBall(arrived > 0 ? this.ball : null);
  }

  private showReady(now: number, passed: number) {
    const fresh = this.risen ? between((now - this.risen) / 480, 0, 1) : 1, over = this.mode === "over";
    this.lean(ballStart(this.pos), passed);
    this.aimCamera(0);
    this.standPins(this.game.standing, this.game.rack, LIFT * (1 - ease(fresh)));
    this.scene.setSweeper(null);
    if (over) { this.scene.setBall(null); this.scene.setArrows(null); this.scene.setLine(null); return; }
    this.waitingBall(1);
    this.scene.setArrows(this.mode === "ready" ? { x: this.ball.x, z: REST_Z, gap: .25 + (reduced() ? 0 : .016 * Math.sin(now / 260)) } : null);
    if (this.trail && now < this.trail.until) this.line(this.trail.pos, this.trail.aim, LANE.length - 1, 0xe05a44, .8 * between((this.trail.until - now) / 500, 0, 1));
    else this.line(this.pos, 0, 9, 0xffffff, .92);
  }

  private showRoll(roll: Rolling, now: number, passed: number) {
    const { result, crash: fall } = roll, { vy, seconds, past, crash } = this.times(roll, now), slope = ballSlope(result.input.aim), start = ballStart(result.input.pos);
    const after = roll.reported === null ? -1 : (now - roll.reported) / 1000 - this.lookFor(roll), over = this.game.over;
    const back = over ? 0 : part(after, BACK), still = reduced();
    this.scene.setArrows(null); this.scene.setLine(null);

    // The ball: down the lane, then through the pins as the judge has it, or along a gutter.
    let x: number, h = R, y: number;
    if (crash < 0 || result.gutterAt !== null) {
      y = crash < 0 ? seconds * vy + REST_Y : Math.min(20.2, LANE.length - .35 + vy * crash);
      x = start + slope * Math.max(0, y);
      if (result.gutterAt !== null && y >= result.gutterAt) {
        const since = (y - result.gutterAt) / vy, side = Math.sign(slope) || 1;
        x = side * (LANE.half + .12 * (1 - Math.exp(-since * 9) * Math.cos(since * 13)));
        h = Math.max(floorAt(x, y), -4.9 * since * since) + R;
      }
    } else ({ x, h, y } = fall.ball(crash));
    const z = depthOf(y);
    this.spin(x, h, z);

    // The sweeper takes what has fallen into the pit; what stands is lifted out of its way.
    const bar = after < 0 || over ? null : { down: ease(part(after, { from: 0, takes: SWEEP.down })), across: smooth(part(after, { from: SWEEP.down, takes: SWEEP.across })) };
    const barZ = bar ? mix(DECK + .32, depthOf(19.72), bar.across) : Infinity, lower = over ? 0 : part(after, LOWER);
    if (bar && lower < .2) this.scene.setSweeper(barZ, 1.2 * (1 - bar.down)); else this.scene.setSweeper(null);
    if (lower > 0) this.standPins(this.game.standing, this.game.rack, LIFT * (1 - ease(lower)));
    else roll.rack.forEach((spot, pin) => {
      if (!this.standing[pin]) { this.scene.setPin(pin, null); return; }
      const { pose } = this;
      if (crash < 0 || !fall.pin(pin, crash, pose)) { pose.turn.identity(); pose.x = spot.x; pose.y = spot.y; pose.h = PIN_MIDDLE; }
      let pinZ = depthOf(pose.y);
      if (bar) {
        if (!result.fallen.includes(pin)) pose.h += LIFT * ease(part(after, { from: 0, takes: .3 }));
        else if (pinZ > barZ - .09) { pinZ = barZ - .09; if (bar.across > .85) pose.h -= .1 * (bar.across - .85) / .15; }
      }
      this.scene.setPin(pin, pose, pinZ);
    });
    if (after >= DONE - .35 && !over) this.waitingBall(part(after, { from: DONE - .35, takes: .35 })); else this.scene.setBall(bar && bar.across >= 1 ? null : this.ball);

    // Behind the ball, down to the pins, and home again.
    // The camera sets off late and arrives late, so the ball never leaves the picture.
    const way = between(seconds / (seconds - past + CATCH_UP * .7), 0, 1);
    const there = still ? Number(way > .5) : smooth(way), home = still ? Number(back > .4) : smooth(back);
    this.lean(home > .5 ? ballStart(this.pos) : crash < 0 ? x : x * .5, passed);
    const shake = still || crash < 0 ? 0 : .018 * result.fallen.length / 10 * Math.exp(-crash * 7) * Math.sin(crash * 70);
    this.aimCamera(there * (1 - home), still || crash < 0 ? 0 : .4 * (1 - Math.exp(-crash * 1.6)) * (1 - home), shake);
  }
  private spin(x: number, h: number, z: number) {
    const { ball } = this, dx = x - ball.x, dz = z - ball.z, way = Math.hypot(dx, dz);
    if (way > 1e-5) ball.turn.premultiply(new Quaternion().setFromAxisAngle(new Vector3(dz / way, 0, -dx / way), way / R));
    ball.x = x; ball.h = h; ball.z = z;
  }
}
