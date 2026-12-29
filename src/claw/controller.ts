import { CLAW_RULES } from "../../shared/balance";
import { DOLL_COUNT, MACHINE, CLAW, FPS, moveClaw, planDescent, type Board, type SimulationFrame } from "../../shared/claw-physics";
import { GRADED, GRADES, gradeOf } from "../../shared/dolls";
import type { ClawPlayInput, ClawResult, ClawState } from "../../shared/types";
import type { useClaw } from "../claw-state";
import { refusedByServer } from "../api";
import { reduced } from "../motion";
import { createRenderer, type RenderScene } from "./render";
import { createSound } from "./sound";
import { createReplayBuilder } from "./replay";

export type ClawMode = "idle" | "ready" | "descending" | "waiting" | "playing" | "result";
export interface MachineView {
  mode: ClawMode; status: string; timer: number; x: number; dolls: number;
  /** How many dolls of each grade are left, from common to legendary. null while no doll has a grade. */
  grades: number[] | null;
  now: number; flashing: boolean; insertion: number;
  result: ClawResult | null; replayMessage: string;
  held: Direction[];
}
type Client = ReturnType<typeof useClaw>;
type Direction = "left" | "right";
const refilledStatus = `새 인형 ${DOLL_COUNT}개를 채웠어요`;
const initialStatus = `시작하면 ${CLAW_RULES.controlDurationMs / 1000}초 동안 집게를 움직일 수 있어요`;
export const initialView = (): MachineView => ({ mode: "idle", status: initialStatus, timer: CLAW_RULES.controlDurationMs / 1000,
  x: MACHINE.home, dolls: 0, grades: null, now: Date.now(), flashing: false, insertion: 0, result: null, replayMessage: "", held: [] });

/** The original control timing and deterministic replay, with a disposable lifecycle. */
export class ClawController {
  private renderer: ReturnType<typeof createRenderer>;
  private sound = createSound();
  private replayBuilder = createReplayBuilder();
  private held = new Set<Direction>();
  private mode: ClawMode = "idle";
  private status = initialStatus;
  private state: ClawState | null = null;
  private clockOffset = 0;
  private deadline = 0;
  private lastTick = CLAW_RULES.controlDurationMs / 1000;
  private lastFrame = 0;
  private frameId = 0;
  private dirty = true;
  private lastView: MachineView | null = null;
  private flashPhase = false;
  private alive = true;
  private insertion = 0;
  private forceStrong = false;
  private result: ClawResult | null = null;
  private replayMessage = "";
  private descent: { board: Board; x: number; bottom: number; stop: boolean; version: number } | null = null;
  private replay: { frames: SimulationFrame[]; index: number; playhead: number; previous: SimulationFrame | null; last: number; result: ClawResult } | null = null;
  private scene: RenderScene = { mode: "idle", board: null, view: { dolls: [], held: null, chute: [] }, prizeFlashUntil: 0,
    claw: { x: MACHINE.home, y: CLAW.top, closed: 0, velocity: 0, swing: 0, swingVelocity: 0 } };
  constructor(canvas: HTMLCanvasElement, private client: () => Client, private update: (view: MachineView) => void) {
    this.renderer = createRenderer(canvas, () => { this.dirty = true; this.wake(); });
    this.replayBuilder.warm();
    this.sound.activate();
    const initial = client().pendingPlay?.board ?? client().state?.board;
    if (initial) this.setScene(initial);
    this.sync();
    this.notify();
    document.addEventListener("visibilitychange", this.visibility);
    this.wake();
  }
  private now = () => Date.now() + this.clockOffset;
  private setScene(board: Board) {
    this.scene.board = board;
    this.scene.view = { dolls: board.map(doll => ({ ...doll, x: doll.x * MACHINE.width, y: doll.y * MACHINE.height })), held: null, chute: [] };
    this.dirty = true;
    this.wake();
  }
  sync() {
    const current = this.client().state;
    if (current && current !== this.state) {
      this.clockOffset = current.serverNow - Date.now();
      this.state = current;
      if (this.mode === "idle" && !this.client().pendingPlay) this.setScene(current.board);
    }
    this.notify();
  }
  get idle() { return this.mode === "idle"; }
  get serverNow() { return this.now(); }
  get position() { return this.scene.claw.x; }
  private grades(): number[] | null {
    if (!GRADED) return null;
    const { dolls, held } = this.scene.view, left = GRADES.map(() => 0);
    for (const doll of held ? [...dolls, held] : dolls) { const grade = gradeOf(doll.type); if (grade) left[grade - 1]!++; }
    return left;
  }
  private notify() {
    if (!this.alive) return;
    const client = this.client();
    const status = this.mode === "idle" ? client.pendingPlay ? "같은 시도의 결과를 다시 확인해 주세요. 횟수는 한 번만 써요."
      : this.state?.isAdmin ? "운영자 테스트는 횟수 제한이 없어요. 점수와 골드 보상은 없어요."
      : this.state && this.state.coins < 1 ? "남은 횟수가 없어요. 위에서 횟수를 살 수 있어요." : this.status : this.status;
    const next: MachineView = { mode: this.mode, status, timer: this.mode === "ready" ? Math.max(0, Math.ceil((this.deadline - performance.now()) / 1000)) : CLAW_RULES.controlDurationMs / 1000,
      x: this.scene.claw.x, dolls: this.scene.view.dolls.length + Number(Boolean(this.scene.view.held)), grades: this.grades(),
      now: this.now(), flashing: !reduced() && performance.now() < this.scene.prizeFlashUntil, insertion: this.insertion,
      result: this.result, replayMessage: this.replayMessage, held: [...this.held] };
    const previous = this.lastView;
    // The screen's small DOM clocks and canvas description read serverNow and
    // position directly. Neither wall-clock time nor carriage motion requires a
    // React commit of the whole machine. Countdown state changes once a second.
    if (previous && previous.mode === next.mode && previous.status === next.status && previous.timer === next.timer
      && previous.dolls === next.dolls && previous.grades?.join() === next.grades?.join() && previous.flashing === next.flashing
      && previous.insertion === next.insertion && previous.result === next.result && previous.replayMessage === next.replayMessage
      && previous.held.length === next.held.length && previous.held.every((key, index) => key === next.held[index])) return;
    this.lastView = next;
    this.update(next);
  }
  private setStatus(message: string) { this.status = message; this.notify(); }
  private setMode(mode: ClawMode) { this.mode = mode; this.scene.mode = mode; this.dirty = true; this.notify(); this.wake(); }
  press(key: Direction) {
    if (this.mode !== "ready" || this.held.has(key)) return;
    this.held.add(key); this.sound.motor("side"); this.notify();
  }
  release(key: Direction) {
    if (!this.held.delete(key)) return;
    if (!this.held.size && this.mode === "ready") this.sound.motor(null);
    this.notify();
  }
  releaseAll() { this.release("left"); this.release("right"); }
  setMuted(value: boolean) { this.sound.setMuted(value); }
  primary() {
    const client = this.client();
    if (client.busy || client.pendingPurchase) return;
    if (this.mode === "descending" && this.descent) { this.descent.stop = true; this.sound.clack(); return; }
    if (this.mode === "ready") { this.startDescent(); return; }
    if (this.mode !== "idle") return;
    if (client.pendingPlay) { void this.submit(null, client.pendingPlay.board); return; }
    if (!this.state || (!this.state.isAdmin && this.state.coins < 1) || this.state.nextPlayAt > this.now() || client.loading) return;
    this.forceStrong = Boolean(this.state.isAdmin && client.forceStrong);
    this.deadline = performance.now() + CLAW_RULES.controlDurationMs;
    this.lastTick = CLAW_RULES.controlDurationMs / 1000;
    this.replayMessage = "";
    this.insertion++;
    this.sound.coin(); this.sound.buzz(20);
    this.setStatus(`${CLAW_RULES.controlDurationMs / 1000}초 안에 오른쪽으로 옮겨 친구를 골라요!`);
    this.setMode("ready");
  }
  private startDescent() {
    if (this.mode !== "ready" || !this.state) return;
    this.releaseAll();
    const claw = this.scene.claw;
    claw.velocity = 0;
    const x = Number(claw.x.toFixed(6)); claw.x = x;
    const board = this.state.board.map(doll => ({ ...doll }));
    this.descent = { board, x, bottom: planDescent(board, x).bottom, stop: false, version: this.state.version };
    this.sound.motor("down");
    this.setStatus("집게가 내려가요… 한 번 더 누르면 그 자리에서 멈춰요!");
    this.setMode("descending");
  }
  private async submit(input: ClawPlayInput | null, board: Board) {
    this.setMode("waiting");
    this.setStatus("집게를 오므리고 있어요…");
    try {
      const response = input ? await this.client().play(input) : await this.client().retryPlay();
      if (!this.alive) return;
      if (!response.result) throw new Error("뽑기 결과를 다시 확인해 주세요.");
      this.sync();
      const result = response.result;
      // The machine that takes over afterwards can hold dolls which this one did not.
      this.renderer.prepare(response.board);
      // A replay failure must never hide a result that the server already saved.
      try {
        const frames = await this.replayBuilder.build(board, result, response.board);
        if (!this.alive) return;
        const index = Math.max(0, frames.findIndex(frame => frame.phase !== "descend"));
        this.replay = { frames, index, playhead: index, previous: null, last: performance.now(), result };
        this.setMode("playing");
      } catch (error) {
        if (!this.alive) return;
        console.warn("뽑기 재생을 확인하지 못해 저장된 결과를 보여 줘요.", error);
        this.replayMessage = "재생을 확인하지 못해 저장된 결과를 보여 드려요.";
        this.showResult(result);
      }
    } catch (error) {
      if (!this.alive) return;
      this.sound.stop();
      this.setStatus(this.client().pendingPlay ? "연결이 잠시 끊겼어요. 같은 시도의 결과를 다시 확인해 주세요." : "기계를 다시 확인해 주세요.");
      this.setMode("idle");
      if (!this.client().pendingPlay || this.client().preview || refusedByServer(error, input === null)) { this.resetArm(); void this.client().load(); }
    }
  }
  private apply(frame: SimulationFrame) {
    Object.assign(this.scene.claw, { x: frame.cx / MACHINE.width, y: frame.cy, closed: frame.closed, swing: frame.swing });
    this.scene.view = { dolls: frame.dolls, held: frame.held, chute: frame.chute };
    this.dirty = true;
  }
  private cue(before: SimulationFrame | null, frame: SimulationFrame, result: ClawResult) {
    if (!before) return;
    if (frame.phase !== before.phase) {
      if (frame.phase === "lift") { this.sound.motor("up"); this.setStatus(frame.held ? "잡았다! 조금만 더 힘내…" : "빈 집게가 올라가요…"); }
      if (frame.phase === "carry") { this.sound.motor("side"); if (frame.held) this.setStatus("꼭대기 도착! 배출구로 옮기는 중…"); }
      if (frame.phase === "release") { this.sound.motor(null); this.sound.clack(); }
    }
    if (before.closed < .5 && frame.closed >= .5 && frame.phase === "close") { this.sound.clack(); this.sound.buzz(15); }
    if (before.held && !frame.held && frame.phase !== "release") {
      this.sound.slip(); this.sound.buzz([10, 30, 10]);
      this.setStatus(frame.phase === "close" || frame.phase === "lift" ? "앗, 들어 올리다 미끄러졌어요!"
        : frame.cx < MACHINE.width * .35 ? "아깝다! 배출구가 코앞이었는데…" : "툭! 옮기다가 떨어졌어요.");
    }
    if (frame.chute.length > before.chute.length) {
      this.sound.prize(); this.sound.buzz([30, 40, 60]);
      this.scene.prizeFlashUntil = performance.now() + 1200;
      this.setStatus(result.prizes.length > 1 ? "하나 더 굴러 들어갔어요! 덤이다!" : "배출구로 쏙! 내 인형이 됐어요!");
    }
  }
  private showResult(result: ClawResult) {
    this.replay = null; this.result = result;
    this.sound.stop();
    if (!result.prizes.length) this.sound.sad();
    this.setMode("result");
  }
  finish() {
    if (this.mode !== "result") return;
    const refilled = this.result?.cleared;
    this.client().completePlay();
    this.result = null; this.scene.prizeFlashUntil = 0;
    this.resetArm();
    if (this.state) this.setScene(this.state.board);
    this.replayMessage = ""; this.status = refilled ? refilledStatus : initialStatus;
    this.setMode("idle");
    void this.client().load();
  }
  private resetArm() {
    Object.assign(this.scene.claw, { x: MACHINE.home, y: CLAW.top, closed: 0, velocity: 0, swing: 0, swingVelocity: 0 });
    this.dirty = true;
    this.wake();
  }
  private wake() {
    if (this.alive && !document.hidden && !this.frameId) {
      // The old continuous loop already had a previous frame when control
      // began. Preserve that first elapsed step when waking a sleeping loop,
      // while excluding time spent hidden or settled.
      if (!this.lastFrame) this.lastFrame = performance.now();
      this.frameId = requestAnimationFrame(this.frame);
    }
  }
  private visibility = () => {
    if (document.hidden) {
      this.releaseAll();
      cancelAnimationFrame(this.frameId);
      this.frameId = 0;
    } else {
      this.lastFrame = 0;
      if (this.replay) this.replay.last = performance.now();
      this.dirty = true;
      this.notify();
      this.wake();
    }
  };
  private frame = (time: number) => {
    this.frameId = 0;
    if (!this.alive || document.hidden) return;
    const dt = Math.max(0, Math.min((time - (this.lastFrame || time)) / 1000, 1 / 30));
    this.lastFrame = Math.max(this.lastFrame, time);
    const claw = this.scene.claw;
    const previous = { x: claw.x, y: claw.y, closed: claw.closed, swing: claw.swing };
    if (this.mode === "ready") {
      const previousVelocity = claw.velocity;
      Object.assign(claw, moveClaw(claw, Number(this.held.has("right")) - Number(this.held.has("left")), dt));
      claw.swingVelocity += (claw.velocity - previousVelocity) * 5;
      const left = Math.ceil((this.deadline - performance.now()) / 1000);
      if (left !== this.lastTick && left <= 5 && left > 0) this.sound.tick(left <= 3);
      this.lastTick = left;
      if (performance.now() >= this.deadline) { this.setStatus("시간 끝! 집게가 그 자리에서 내려가요."); this.startDescent(); }
    }
    if (this.mode === "descending" && this.descent) {
      const descent = this.descent;
      if (!descent.stop && claw.y < descent.bottom) claw.y = Math.min(descent.bottom, claw.y + CLAW.descend * dt * (reduced() ? 2 : 1));
      if (descent.stop || claw.y >= descent.bottom) {
        const stop = claw.y < descent.bottom ? Number(claw.y.toFixed(2)) : null;
        if (stop !== null) claw.y = stop;
        this.sound.motor(null); this.descent = null;
        void this.submit({ requestId: crypto.randomUUID(), version: descent.version, x: descent.x, stop, ...(this.state?.isAdmin ? { forceStrong: this.forceStrong } : {}) }, descent.board);
      }
    }
    if (this.mode === "playing" && this.replay) {
      const replay = this.replay;
      if (replay.index >= replay.frames.length) this.showResult(replay.result);
      else {
        const frame = replay.frames[replay.index];
        if (frame !== replay.previous) { this.cue(replay.previous, frame, replay.result); this.apply(frame); replay.previous = frame; }
        // A newly scheduled rAF can carry an earlier frame timestamp than the
        // worker reply's performance.now(). Never rewind its zero-based index.
        const step = Math.max(0, Math.min((time - replay.last) / 1000, 1 / 20));
        replay.last = Math.max(replay.last, time);
        const speed = reduced() ? 2 : frame.chute.length && frame.phase !== "carry" ? .55 : 1;
        replay.playhead += step * FPS * speed; replay.index = Math.floor(replay.playhead);
      }
    } else {
      claw.swingVelocity += (-35 * claw.swing - 5 * claw.swingVelocity) * dt;
      claw.swing = Math.max(-.22, Math.min(.22, claw.swing + claw.swingVelocity * dt));
      if (reduced() || Math.abs(claw.swing) < .0001 && Math.abs(claw.swingVelocity) < .0001) {
        claw.swing = 0; claw.swingVelocity = 0;
      }
    }
    const active = ["ready", "descending", "playing"].includes(this.mode);
    const swinging = !reduced() && (claw.swing !== 0 || claw.swingVelocity !== 0);
    const flashing = !reduced() && time < this.scene.prizeFlashUntil;
    const phase = flashing && Math.floor(time / 120) % 2 === 0;
    if (active || previous.x !== claw.x || previous.y !== claw.y || previous.closed !== claw.closed
      || previous.swing !== claw.swing || phase !== this.flashPhase) this.dirty = true;
    this.flashPhase = phase;
    if (this.dirty) { this.renderer.draw(time, this.scene); this.dirty = false; }
    this.notify();
    if (active || swinging || flashing) this.wake();
    else this.lastFrame = 0;
  };
  destroy() {
    this.alive = false;
    cancelAnimationFrame(this.frameId);
    document.removeEventListener("visibilitychange", this.visibility);
    this.replayBuilder.destroy();
    this.renderer.destroy(); this.sound.dispose(); this.held.clear();
  }
}
