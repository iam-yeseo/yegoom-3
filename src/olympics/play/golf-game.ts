import {
  GOLF, GOLF_FRAME_DT, golfInput, lieAt, reachOf,
  type Club, type GolfGame, type GolfInput, type GolfShot, type HoleScore, type Spot,
} from "../../../shared/olympics/golf";
import { clamp } from "../../../shared/olympics/math";
import type { ArcadeSound } from "../../arcade/sound";
import { GolfScene, type GolfFrame } from "./golf-scene";
import { STAGE, mix, type Dot } from "./stage";

export type GolfMode = "loading" | "ready" | "moving" | "result" | "over";
export interface GolfCallbacks {
  onMode(mode: GolfMode): void;
  onCamera(overview: boolean): void;
  onReady(club: Club): void;
  onMeter(power: number, metres: number): void;
  onView(cup: Dot, yaw: number, heading: number, point: Spot, reach: number): void;
  onHit(input: GolfInput): void;
  onResult(shot: GolfShot, finished: HoleScore | null): void;
}
interface Run {
  shot: GolfShot; finished: HoleScore | null; elapsed: number; arrival: number;
  contacts: number; end: number; pause: number; fired: boolean;
}

const BACKSWING = 190, HALF_CYCLE = 1390, DROP_MS = 380;
const frameMs = (putt: boolean) => GOLF_FRAME_DT * (putt ? 1480 : 1680);
const angleOf = (from: Spot, to: Spot) => Math.atan2(to.x - from.x, from.y - to.y);
const angleDelta = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const gap = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y);
const zoom = (d: number) => clamp(.223 + d / 110, .25, 1);
const between = (a: Spot, b: Spot, t: number) => ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t) });

function suggest(game: GolfGame, left: number): Club {
  if (game.lie === "green" && left < 31) return "putter";
  const choices: Club[] = ["iron", "wood", "driver"];
  return choices.find(c => reachOf(game.lie, 100, c) >= left)
    ?? choices.sort((a, b) => reachOf(game.lie, 100, b) - reachOf(game.lie, 100, a))[0]!;
}

export class GolfCourse {
  private readonly input = new AbortController();
  private observer?: ResizeObserver;
  private frame = 0;
  private enabled = false;
  private scene: GolfScene;
  private pose!: GolfFrame;
  private run: Run | null = null;
  private pointerStart: { id: number; x: number; y: number; yaw: number; onBall: boolean } | null = null;
  private clock = 0;
  private tickAt: number | null = null;
  private loaded = -1;
  private cupYaw = 0;

  constructor(canvas: HTMLCanvasElement, private sound: ArcadeSound, private events: GolfCallbacks, private game: GolfGame) {
    this.scene = new GolfScene(canvas);
    try {
      this.prepare();
      this.bindAim(canvas);
      const resize = () => {
        this.scene.resize(canvas.clientWidth);
        if (!this.enabled) this.render();
      };
      resize();
      if (typeof ResizeObserver !== "undefined") {
        this.observer = new ResizeObserver(resize);
        this.observer.observe(canvas);
      }
    } catch (e) { this.destroy(); throw e; }
  }
  destroy() {
    this.setEnabled(false);
    this.input.abort();
    this.observer?.disconnect();
    this.scene.dispose();
  }
  setEnabled(value: boolean) {
    if (this.enabled === value || this.input.signal.aborted) return;
    this.enabled = value;
    this.tickAt = null;
    if (value) this.frame = requestAnimationFrame(this.tick);
    else { cancelAnimationFrame(this.frame); this.dropped(); }
  }
  private tick = (now: number) => {
    if (!this.enabled) return;
    const moving = this.advance(now);
    this.render();
    if (moving && this.enabled) this.frame = requestAnimationFrame(this.tick);
  };
  private bindAim(canvas: HTMLCanvasElement) {
    const options = { signal: this.input.signal };
    const point = (event: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      return { x: (event.clientX - box.left) * STAGE.width / (box.width || 1),
        y: (event.clientY - box.top) * STAGE.height / (box.height || 1) };
    };
    canvas.addEventListener("pointerdown", event => {
      if (!this.enabled || !this.pose.ready || !event.isPrimary || event.button !== 0) return;
      event.preventDefault();
      this.sound.activate();
      const at = point(event), ground = this.scene.overview && this.scene.ground(at);
      this.pointerStart = { id: event.pointerId, ...at, yaw: this.pose.yawAim, onBall: !!ground && gap(ground, this.pose.point) < 23 };
      if (canvas.hasPointerCapture(event.pointerId) === false) {
        try { canvas.setPointerCapture(event.pointerId); } catch { /* Synthetic pointer. */ }
      }
    }, options);
    canvas.addEventListener("pointermove", event => {
      if (this.pointerStart?.id === event.pointerId) this.dragged(point(event));
    }, options);
    canvas.addEventListener("pointerup", event => {
      if (this.pointerStart?.id === event.pointerId) this.released(point(event));
    }, options);
    const cancel = (event: PointerEvent) => { if (this.pointerStart?.id === event.pointerId) this.dropped(); };
    canvas.addEventListener("pointercancel", cancel, options);
    canvas.addEventListener("lostpointercapture", cancel, options);
    canvas.addEventListener("contextmenu", event => event.preventDefault(), options);
  }

  private prepare() {
    const { hole, course, ball, lie } = this.game;
    if (hole !== this.loaded) {
      this.scene.load(course[hole]!);
      this.loaded = hole;
    }
    const cup = course[hole]!.cup, left = gap(ball, cup);
    const club = suggest(this.game, left);
    this.cupYaw = angleOf(ball, cup);
    this.scene.overview = left > 36;
    this.events.onCamera(this.scene.overview);
    this.pose = { point: ball, from: ball, yawAim: this.cupYaw, yaw: this.cupYaw, height: 0, scale: zoom(left), range: reachOf(lie, 100, club), club,
      ready: !this.game.over, power: 1, swing: 1, sunk: false, roll: 0, drop: 0, left, seconds: 0, tracking: false };
    this.run = null;
    this.clock = 0;
    this.tickAt = null;
    this.events.onReady(club);
    this.meter();
    this.events.onMode(this.game.over ? "over" : "ready");
  }
  pick(club: Club) {
    if (!this.enabled || !this.pose.ready) return;
    this.sound.activate(); this.sound.play("touch", { vary: true });
    this.pose.club = club;
    this.pose.range = reachOf(this.game.lie, 100, club);
    this.events.onReady(club);
    this.meter();
  }
  private dragged(at: Dot) {
    if (!this.pointerStart || !this.pose.ready) return;
    if (this.pointerStart.onBall) {
      const point = this.scene.ground(at);
      if (point) this.aimAt(point);
      return;
    }
    const dx = at.x - this.pointerStart.x;
    // Slow near the finger for fine aiming. Larger sweeps turn the camera too.
    this.aim(this.pointerStart.yaw + dx * (.0027 + .000021 * Math.abs(dx)));
  }
  private released(at: Dot) {
    if (this.scene.overview && this.pointerStart && gap(at, this.pointerStart) < 6) {
      const point = this.scene.ground(at);
      if (point) this.aimAt(point);
    } else this.dragged(at);
    this.dropped();
  }
  private dropped() { this.pointerStart = null; }
  aimAtCup() { if (this.enabled && this.pose.ready) this.aim(this.cupYaw); }
  aimAt(point: Spot) {
    if (this.enabled && this.pose.ready && gap(this.pose.point, point) > 1) this.aim(angleOf(this.pose.point, point));
  }
  toggleCamera() {
    if (!this.enabled || !this.pose.ready) return;
    this.dropped();
    this.scene.overview = !this.scene.overview;
    this.events.onCamera(this.scene.overview);
  }
  private aim(yaw: number) {
    this.pose.yawAim = yaw;
    this.pose.yaw = yaw - clamp(angleDelta(yaw, this.cupYaw), -.24, .24) * .74;
  }
  swing() {
    const p = this.pose;
    if (!this.enabled || !p.ready) return;
    this.dropped(); this.sound.activate();
    p.ready = false; p.swing = 0;
    // Commit exactly the power on screen, even on a slow device.
    const input = golfInput(Math.sin(p.yawAim), -Math.cos(p.yawAim), p.power, p.club);
    const before = this.game.scores.length, shot = this.game.hit(input);
    const finished = this.game.scores[before] ?? null;
    // The last sample on a made shot is the cup centre. Animate the path
    // from the lip to that point and down into the liner separately.
    const last = shot.roll.length - (shot.holed ? 2 : 1);
    const arrival = BACKSWING + 1000 * (shot.flight?.seconds ?? 0) + last * frameMs(shot.putt);
    const end = arrival + (shot.holed ? DROP_MS : 0);
    const pause = Math.max(GOLF.shotMs + 40 - end, finished ? 1300 : 520);
    this.run = { shot, finished, elapsed: 0, arrival, end, pause, contacts: 0, fired: false };
    this.tickAt = null;
    this.events.onMode("moving");
    this.events.onHit(input);
  }

  private meter() {
    const p = this.pose;
    p.power = Math.max(1, Math.round(100 * (1 - Math.abs(this.clock / HALF_CYCLE - 1))));
    this.events.onMeter(p.power, p.range * p.power / 100);
  }
  private advance(now: number) {
    if (!this.enabled || (!this.pose.ready && !this.run)) return false;
    const dt = this.tickAt === null ? 0 : Math.min(115, now - this.tickAt);
    this.tickAt = now;
    if (this.run) this.animate(this.run, dt);
    else {
      this.pose.seconds += dt / 1000;
      this.clock = (this.clock + dt) % (2 * HALF_CYCLE);
      this.meter();
    }
    return true;
  }
  private animate(run: Run, dt: number) {
    const { shot, finished, arrival, end, pause } = run, p = this.pose;
    const prev = run.elapsed;
    run.elapsed += dt;
    p.swing = Math.min(1, run.elapsed / BACKSWING);
    if (run.elapsed < BACKSWING) return;
    if (!run.fired) {
      run.fired = true;
      this.sound.play(shot.putt ? "putt" : "swing", { vary: true });
      this.sound.vibrate(10);
    }
    const t = (run.elapsed - BACKSWING) / 1000;
    // Cut from the course map to a low tracking shot before touchdown.
    if (shot.flight && shot.bounces.length && t >= shot.flight.seconds * .66) {
      if (this.scene.overview) {
        this.scene.overview = false;
        this.events.onCamera(false);
      }
      const progress = clamp((t / shot.flight.seconds - .66) / .34, 0, 1);
      const landingZoom = .29 + .19 * shot.flight.height / 33;
      p.scale = mix(zoom(p.left), landingZoom, progress * progress * (3 - 2 * progress));
    }
    if (shot.flight && t < shot.flight.seconds) {
      const f = t / shot.flight.seconds;
      p.point = between(shot.from, shot.flight.to, f);
      p.height = 4 * f * (1 - f) * shot.flight.height;
      return;
    }
    p.tracking = !shot.putt;
    const index = clamp((t - (shot.flight?.seconds ?? 0)) * 1000 / frameMs(shot.putt), 0, shot.roll.length - 1);
    while (!shot.putt && run.contacts <= shot.bounces.length) {
      const contact = run.contacts ? shot.bounces[run.contacts - 1]!.end : 0;
      if (index < contact) break;
      const lie = lieAt(this.game.course[this.loaded]!, shot.roll[contact]!);
      if (lie !== "water" && !(shot.out && contact === shot.roll.length - 1)) {
        this.sound.play(lie === "sand" ? "sand" : "land", { vary: true, gain: [1, .65, .38, .2][run.contacts] });
      }
      run.contacts++;
    }
    p.height = 0;
    if (shot.holed && run.elapsed >= arrival) {
      const falling = clamp((run.elapsed - arrival) / DROP_MS, 0, 1);
      p.point = between(shot.roll.at(-2)!, shot.to, 1 - (1 - falling) ** 3);
      p.drop = falling * falling;
    } else {
      p.point = between(shot.roll[Math.floor(index)]!, shot.roll[Math.ceil(index)]!, index % 1);
      const arc = shot.bounces[run.contacts - 1];
      if (arc) {
        const f = (index - arc.start) / (arc.end - arc.start);
        p.height = 4 * f * (1 - f) * arc.height;
      }
    }
    p.roll = gap(shot.roll[0]!, p.point);
    if (run.elapsed < end) return;
    if (prev < end) {
      p.sunk = shot.holed || shot.splash || !!shot.out;
      if (shot.out) this.sound.sad();
      if (shot.splash) { this.sound.play("splash"); this.sound.sad(); }
      if (shot.holed) { this.sound.play("cup"); this.sound.cheer(finished!.strokes < this.game.course[this.loaded]!.par ? 2 : 1); }
      this.events.onMode("result");
      this.events.onResult(shot, finished);
    }
    if (run.elapsed >= end + pause) {
      if (this.game.over) { this.run = null; this.events.onMode("over"); }
      else this.prepare();
    }
  }
  private render() {
    const p = this.pose;
    const cup = this.scene.draw(p);
    this.events.onView(cup, cup.yaw, p.yawAim, p.point, p.range * p.power / 100);
  }
}
