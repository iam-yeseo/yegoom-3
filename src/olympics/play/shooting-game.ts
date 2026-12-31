import { HOLD, HOLD_EVERY, HOLD_FELT, SHOOTING, SHOOTING_TOTAL, clampGun, handOf, shootAt, takenUpAt, type GunInput, type GunResult, type Hand } from "../../../shared/olympics/shooting";
import type { ArcadeSound } from "../../arcade/sound";
import { reduced } from "../../motion";
import { PX, ShootingScene, type GunPose, type View } from "./shooting-scene";
import { FingerStage, STAGE, between, mix, type Dot } from "./stage";

export type ShootingMode = "loading" | "count" | "live" | "change" | "over";
/** The breath: free to be held, held now, or being caught again. */
export type Breath = "free" | "held" | "caught";
export interface ShootingCallbacks {
  onMode(mode: ShootingMode): void;
  /** "시작!": the clock of the inputs runs from this performance.now(). */
  onStart(at: number): void;
  onShot(input: GunInput, result: GunResult): void;
  /** Whether the next pellet is in and the gun lies still again. */
  onLoaded(loaded: boolean): void;
  onBreath(breath: Breath): void;
  /** The range did not arrive, or cannot be shown. */
  onError(): void;
}
/** From the open door to "시작!" (s). */
const COUNT = 2.6, ENTER = { from: .35, takes: 1.65 }, RAISE = { from: 1.3, takes: .8 };
/** After a shot: the pellet's way, the kick, and the way to where the gun rests next (s). */
const FLIGHT = .065, KICK = { up: .035, fade: .11 }, SETTLE = { from: 0, takes: .6 };
/** A full sheet, counted from its last shot (s). The rules give it SHOOTING.changeMs. */
const CHANGE = { says: .75, lower: { from: .6, takes: .4 }, near: { from: .7, takes: .9 }, out: { from: 2.65, takes: .32 }, swap: 2.98, in: { from: 3, takes: .32 }, away: { from: 3.32, takes: .7 }, raise: { from: 3.8, takes: .6 } };
/** The last sheet stays in front of the eyes until the game says goodbye (s). */
const END = 3;
/** Millimetres on the sheet for a stage pixel of the finger: a little finer than the picture itself. */
const FEEL = .75 / PX;
/** How far the hand may stray, so that the pistol stays in the picture (mm). */
const REACH = 130;
/** Arrow keys (mm/s). */
const KEYS: Record<string, Dot> = { ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: 1 }, ArrowDown: { x: 0, y: -1 } }, KEY_SPEED = 48;
/** A shake of a millimetre on the sheet turns the pistol this much between its two sights (rad), larger than life. */
const LOOSE = .0008;
const smooth = (share: number) => share * share * (3 - 2 * share);
const part = (at: number, { from, takes }: { from: number; takes: number }) => smooth(between((at - from) / takes, 0, 1));

/** 사격 in the first person. The judge (shared/olympics/shooting.ts) knows how the hand
 * moves; this shows that hand, lets a finger lead it, and fires what is seen. */
export class ShootingRange extends FingerStage {
  protected anyFinger = true;
  private mode: ShootingMode = "loading";
  private hand: Hand;
  private opened = 0;
  private start = 0;
  /** Where the player holds the gun, before the body and the last kick move it (mm). */
  private held: Dot = { x: 0, y: 0 };
  private count = 0;
  /** When the last shot left, on the clock of the inputs. */
  private previous = 0;
  private fired: { at: number; from: Dot; result: GunResult; landed: boolean } | null = null;
  /** The last picture: a shot is judged by what was on the screen. */
  private shown: { t: number; x: number; y: number; aim: Dot } | null = null;
  private sheets = 0;
  private loaded = false;
  /** When the last breath was drawn to be held, on the clock of the inputs. */
  private drawn = -Infinity;
  private breath: Breath = "free";
  private grip: Dot | null = null;
  private mouse: Dot | null = null;
  private keys = new Set<string>();
  private last = 0;
  private readonly scene: ShootingScene;
  private readonly pose: GunPose = { x: 0, y: 0, yaw: 0, pitch: 0, up: 0, kick: 0 };
  private readonly view: View = { sheet: 0, hall: 1, x: 0, y: 0 };

  constructor(canvas: HTMLCanvasElement, sound: ArcadeSound, private callbacks: ShootingCallbacks, seed: number) {
    const scene = new ShootingScene(canvas);
    super(canvas, sound);
    this.scene = scene; this.hand = handOf(seed);
    canvas.addEventListener("pointerdown", this.otherButton);
    canvas.addEventListener("pointermove", this.hover);
    canvas.addEventListener("pointerleave", this.unhover);
    window.addEventListener("keydown", this.keyDown);
    window.addEventListener("keyup", this.keyUp);
    scene.ready.then(() => { if (!this.destroyed) this.begin(); }, () => { if (!this.destroyed) this.callbacks.onError(); });
  }
  destroy() {
    this.canvas.removeEventListener("pointerdown", this.otherButton);
    this.canvas.removeEventListener("pointermove", this.hover);
    this.canvas.removeEventListener("pointerleave", this.unhover);
    window.removeEventListener("keydown", this.keyDown);
    window.removeEventListener("keyup", this.keyUp);
    super.destroy(); this.scene.dispose();
  }
  /** Another round on the same range. */
  restart(seed: number) { this.hand = handOf(seed); if (this.mode !== "loading") this.begin(); }
  private begin() {
    this.opened = performance.now(); this.count = this.previous = this.sheets = 0; this.fired = this.shown = null; this.held = { x: 0, y: 0 }; this.drawn = -Infinity;
    this.scene.newSheet(0); this.load(false); this.breathing("free"); this.setMode("count"); this.sound.play("curtain"); this.wake();
  }
  private setMode(mode: ShootingMode) { if (this.mode !== mode) { this.mode = mode; this.callbacks.onMode(mode); } }
  private load(loaded: boolean) { if (this.loaded !== loaded) { this.loaded = loaded; this.callbacks.onLoaded(loaded); } }

  private breathing(breath: Breath) { if (this.breath !== breath) { this.breath = breath; this.callbacks.onBreath(breath); } }

  // ── The hand ──
  private get aiming() { return this.enabled && (this.mode === "count" || this.mode === "live"); }
  private lead(x: number, y: number) {
    if (!this.aiming) return;
    this.held = { x: between(this.held.x + x, -REACH, REACH), y: between(this.held.y + y, -REACH, REACH) };
  }
  protected pressed(at: Dot, event: PointerEvent) {
    // A mouse leads the gun by itself and fires with its button; a finger drags it, and the button below fires.
    if (event.pointerType === "mouse") { this.fire(); return false; }
    this.grip = at; return true;
  }
  protected dragged(at: Dot) { if (this.grip) this.lead((at.x - this.grip.x) * FEEL, (this.grip.y - at.y) * FEEL); this.grip = at; }
  protected released() { this.grip = null; }
  protected dropped() { this.grip = null; }
  protected enabledChanged(value: boolean) { if (!value) { this.keys.clear(); this.mouse = null; } }
  private hover = (event: PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    const scale = STAGE.width / (this.canvas.clientWidth || STAGE.width), at = { x: event.clientX * scale, y: event.clientY * scale };
    if (this.mouse) this.lead((at.x - this.mouse.x) * FEEL, (this.mouse.y - at.y) * FEEL);
    this.mouse = at;
    // A button pressed while the other one is still down arrives as a move, not as a press.
    if (event.button === 0 && event.buttons & 1) this.fire(); else if (event.button === 2 && event.buttons & 2) this.breathe();
  };
  private unhover = () => { this.mouse = null; };
  /** The other button of a mouse holds the breath. */
  private otherButton = (event: PointerEvent) => { if (event.pointerType === "mouse" && event.button === 2) this.breathe(); };
  private keyDown = (event: KeyboardEvent) => {
    if (!this.enabled || document.querySelector("dialog[open]")) return;
    if (KEYS[event.key]) { event.preventDefault(); this.keys.add(event.key); return; }
    // By its place on the keyboard: the same key while Korean is typed.
    if (event.code === "KeyB" && !event.metaKey && !event.ctrlKey && !event.altKey) { event.preventDefault(); if (!event.repeat) this.breathe(); return; }
    if (event.key !== " " && event.key !== "Enter") return;
    // The sound switch and the way out keep their own keys.
    if (event.target instanceof HTMLElement && event.target.closest("button, a") && !event.target.closest("[data-trigger]")) return;
    event.preventDefault();
    if (!event.repeat) this.fire();
  };
  private keyUp = (event: KeyboardEvent) => { this.keys.delete(event.key); };

  /** 숨 참기: for two seconds the gun hardly moves; then the breath has to be caught. */
  breathe() {
    const { shown } = this;
    if (!this.enabled || this.mode !== "live" || !shown || this.count === SHOOTING_TOTAL) return;
    // Not on the way to a new sheet, nor before the last breath is caught: the judge asks for the same.
    if (shown.t < takenUpAt(this.count, this.previous) || shown.t < this.drawn + HOLD_EVERY) return;
    this.sound.activate(); this.sound.vibrate(12);
    this.drawn = shown.t; this.breathing("held");
    this.wake();
  }

  /** One pull, one pellet, at what the last picture showed. */
  fire() {
    const { shown } = this;
    if (!this.enabled || this.mode !== "live" || !this.loaded || !shown) return;
    this.sound.activate();
    const input: GunInput = { x: clampGun(shown.x), y: clampGun(shown.y), t: shown.t, ...(shown.t - this.drawn <= HOLD_FELT ? { b: this.drawn } : null) }, result = shootAt(this.hand, input, this.count, this.previous), rest = this.hand.rest(this.count);
    // The hand stays where the last correction took it: only the next kick has to be made good.
    this.held = { x: this.held.x + rest.x, y: this.held.y + rest.y };
    this.fired = { at: input.t, from: shown.aim, result, landed: false };
    this.previous = input.t; this.count++;
    this.load(false);
    this.sound.play("cork", { vary: true }); this.sound.vibrate(24);
    this.callbacks.onShot(input, result);
    this.wake();
  }
  private land() {
    const { fired } = this;
    if (!fired || fired.landed) return;
    fired.landed = true;
    const { x, y } = fired.result, edge = SHOOTING.sheet / 2;
    if (Math.abs(x) < edge && Math.abs(y) < edge) { this.scene.punch(x, y); this.sound.play("paper", { vary: true }); }
  }

  protected advance(now: number): boolean {
    const passed = Math.min(.05, Math.max(0, now - this.last) / 1000);
    this.last = now;
    if (this.mode === "loading") return false;
    if (this.mode === "count" && now - this.opened >= COUNT * 1000) {
      this.start = Math.round(now); this.sound.play("whistle"); this.setMode("live"); this.callbacks.onStart(this.start);
    }
    for (const key of this.keys) this.lead(KEYS[key]!.x * KEY_SPEED * passed, KEYS[key]!.y * KEY_SPEED * passed);
    if (this.mode === "count") return true;
    const t = Math.round(now - this.start), { fired } = this, since = fired ? (t - fired.at) / 1000 : Infinity;
    if (since >= FLIGHT) this.land();
    this.breathing(t < this.drawn + HOLD.draw + HOLD.still ? "held" : t < this.drawn + HOLD_EVERY ? "caught" : "free");
    const full = this.count > 0 && this.count % SHOOTING.shots === 0, done = this.count === SHOOTING_TOTAL;
    if (full && this.mode === "live" && since >= CHANGE.says && this.sheets < this.count / SHOOTING.shots) { this.setMode("change"); this.sound.play("curtain"); }
    if (done) { if (since >= END) this.setMode("over"); return this.mode !== "over" || since < END + 1; }
    if (full && this.sheets < this.count / SHOOTING.shots && since >= CHANGE.swap) {
      this.sheets = this.count / SHOOTING.shots; this.scene.newSheet(this.sheets); this.held = { x: 0, y: 0 };
    }
    if (this.mode === "change" && since * 1000 >= SHOOTING.changeMs) this.setMode("live");
    if (this.mode === "live" && !this.loaded && t >= takenUpAt(this.count, this.previous) + SHOOTING.reloadMs) { this.load(true); this.sound.play("tick"); }
    return true;
  }

  protected render(now: number) {
    if (this.mode === "loading") return;
    const { scene, pose, view, hand, fired, held } = this, calm = reduced();
    const counting = this.mode === "count", open = (now - this.opened) / 1000, t = counting ? Math.round(now - this.opened - COUNT * 1000) : Math.round(now - this.start);
    const since = fired ? (t - fired.at) / 1000 : Infinity, done = this.count === SHOOTING_TOTAL, changing = !!fired && this.count % SHOOTING.shots === 0;
    const up = takenUpAt(this.count, this.previous), sway = hand.sway(t, Math.max(0, t - up), t - this.drawn), rest = done ? { x: 0, y: 0 } : hand.rest(this.count);
    // Where the gun points: straight after a shot it still comes over from the last place.
    const aim = { x: held.x + sway.x + rest.x, y: held.y + sway.y + rest.y }, settled = part(since, SETTLE);
    if (fired && settled < 1 && !(changing && since > CHANGE.lower.from + CHANGE.lower.takes)) { aim.x = mix(fired.from.x, aim.x, settled); aim.y = mix(fired.from.y, aim.y, settled); }
    this.shown = { t, x: held.x, y: held.y, aim };

    const kick = since < KICK.up ? since / KICK.up : Math.exp((KICK.up - since) / KICK.fade);
    pose.x = aim.x; pose.y = aim.y; pose.yaw = -sway.shake.x * LOOSE; pose.pitch = -sway.shake.y * LOOSE;
    pose.kick = kick > .01 ? kick * (calm ? .35 : 1) : 0;
    let near = 0, aside = 0; pose.up = counting ? part(open, RAISE) : 1;
    if (changing) {
      near = part(since, CHANGE.near); pose.up = 1 - part(since, CHANGE.lower);
      if (!done) {
        near -= part(since, CHANGE.away); pose.up += part(since, CHANGE.raise);
        aside = since < CHANGE.swap ? part(since, CHANGE.out) : part(since, CHANGE.in) - 1;
      }
      if (calm) { near = near > .5 ? 1 : 0; aside = 0; }
    }
    view.hall = counting && !calm ? 1 - part(open, ENTER) : 0;
    view.sheet = near;
    // The head rides on the same body as the hand, only less.
    view.x = sway.x * .12; view.y = sway.y * .12 + pose.kick * 5;
    scene.look(view);
    const hit = since - FLIGHT, flutter = !calm && hit > 0 && hit < .7 ? Math.sin(hit * 34) * Math.exp(-hit * 7) * .07 : 0;
    scene.setSheet(near, aside, flutter);
    const mark = fired?.landed && hit < 1 && aside === 0 && !(changing && since >= CHANGE.swap) ? fired.result : null;
    scene.setMark(mark, between(hit, 0, 1));
    scene.setPuff(calm ? 1 : between(since / .38, 0, 1));
    scene.setGun(pose);
    scene.render();
  }
  protected resize() { this.scene.resize(); }
}
