import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { CLAW_RULES, DOLL_GRADES } from "../../shared/balance";
import { DOLLS, GRADED, GRADES } from "../../shared/dolls";
import type { User } from "../../shared/types";
import { useClaw } from "../claw-state";
import { BottomBar } from "../components/BottomBar";
import { InfoRow } from "../components/Page";
import { SettingRow } from "../components/SettingSheet";
import { Chevron, Toolbar } from "../components/UI";
import { toast } from "../motion";
import { ClawController, initialView } from "../claw/controller";
import { COMPACT, Stars, useMedia } from "../claw/Grade";
import { ResultDialog } from "../claw/ResultDialog";
import { GradedRules, PlainRules } from "../claw/Rules";
import { CLAW_MUSIC, CLAW_SOUND } from "../claw/sound";
import { useGameMusic } from "../audio/game-music";
import "../claw/claw.css";

/** These clock labels change without rerendering an otherwise resting machine. */
function useLabelClock(update: () => void) {
  useLayoutEffect(() => {
    update();
    const timer = window.setInterval(() => { if (!document.hidden) update(); }, 1000);
    document.addEventListener("visibilitychange", update);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", update); };
  }, [update]);
}
/** Counts down the rest between two plays on its own label. */
const PrimaryButton = memo(function PrimaryButton({ mode, label, disabled, pending, nextPlayAt, now, onActivate }: {
  mode: string; label: string; disabled: boolean; pending: boolean; nextPlayAt: number;
  now: () => number; onActivate: () => void;
}) {
  const button = useRef<HTMLButtonElement>(null), text = useRef<HTMLSpanElement>(null);
  const rest = useCallback((time: number) => mode === "idle" && !pending ? Math.max(0, nextPlayAt - time) : 0, [mode, pending, nextPlayAt]);
  const words = useCallback((cooling: number) => cooling > 0 ? `${Math.ceil(cooling / 1000)}초 뒤 다시` : label, [label]);
  const update = useCallback(() => {
    if (document.hidden) return;
    const cooling = rest(now()), next = words(cooling);
    if (button.current) button.current.disabled = disabled || cooling > 0;
    if (text.current && text.current.textContent !== next) text.current.textContent = next;
  }, [disabled, now, rest, words]);
  useLabelClock(update);
  return <button ref={button} className="primary-button claw-drop" type="button"
    aria-label={label} disabled={disabled} onClick={onActivate} data-notouchfx data-nopress><span ref={text}>{words(rest(now()))}</span></button>;
});

export function Claw({ user, onBack, onBook, onShow }: {
  user: User; onBack: () => void;
  /** To the collection of dolls. */
  onBook: () => void;
  /** To the player's room, to put a doll on show there. */
  onShow: (doll: number) => void;
}) {
  const game = useClaw();
  const latest = useRef(game); latest.current = game;
  // Child layout effects run before controller.sync(). Establish the clock from
  // the latest response during this render so the first label is server-based.
  const clock = useRef({ state: game.state, offset: game.state ? game.state.serverNow - Date.now() : 0 });
  if (clock.current.state !== game.state) {
    clock.current = { state: game.state, offset: game.state ? game.state.serverNow - Date.now() : 0 };
  }
  const canvas = useRef<HTMLCanvasElement>(null);
  const controller = useRef<ClawController | null>(null);
  const [view, setView] = useState(initialView);
  const [localError, setLocalError] = useState("");
  const [buying, setBuying] = useState(false);
  const purchaseLock = useRef(false);
  const serverNow = useCallback(() => Date.now() + clock.current.offset, []);
  const activate = useCallback(() => controller.current?.primary(), []);
  const sound = useGameMusic(CLAW_SOUND, CLAW_MUSIC);
  const [rules, setRules] = useState(false), compact = useMedia(COMPACT);
  useEffect(() => {
    let runtime: ClawController;
    try { runtime = new ClawController(canvas.current!, () => latest.current, setView); controller.current = runtime; }
    catch (error) { setLocalError(error instanceof Error ? error.message : "기계를 표시하지 못했어요."); return; }
    void latest.current.load().catch(() => {});
    void latest.current.loadCollection();
    const release = () => runtime.releaseAll();
    const visibility = () => { release(); if (!document.hidden && runtime.idle) void latest.current.load().catch(() => {}); };
    const keydown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (document.querySelector("dialog:modal") || target?.closest("input,textarea,select,[contenteditable]")) return;
      const direction = event.key === "ArrowLeft" ? "left" : event.key === "ArrowRight" ? "right" : null;
      if (direction) { event.preventDefault(); if (!event.repeat) runtime.press(direction); }
      if (event.code === "Space" && target?.tagName !== "BUTTON" && target?.tagName !== "SUMMARY") { event.preventDefault(); if (!event.repeat) runtime.primary(); }
    };
    const keyup = (event: KeyboardEvent) => { if (event.key === "ArrowLeft") runtime.release("left"); if (event.key === "ArrowRight") runtime.release("right"); };
    window.addEventListener("keydown", keydown); window.addEventListener("keyup", keyup); window.addEventListener("blur", release);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      runtime.destroy(); controller.current = null;
      window.removeEventListener("keydown", keydown); window.removeEventListener("keyup", keyup); window.removeEventListener("blur", release);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);
  useEffect(() => { controller.current?.setMuted(sound.muted); }, [sound.muted]);
  useEffect(() => { controller.current?.sync(); }, [game.state, game.pendingPlay, game.error]);
  // Position is descriptive canvas metadata, so moving it need not rerender the
  // controls. A resting machine has neither this timer nor React clock updates.
  useEffect(() => {
    const update = () => {
      if (document.hidden || !canvas.current || !controller.current) return;
      const label = `왼쪽에 배출구, 오른쪽에 인형 ${view.dolls}개가 쌓인 인형뽑기 기계. 집게 위치는 왼쪽에서 ${Math.round(controller.current.position * 100)}퍼센트입니다.`;
      if (canvas.current.getAttribute("aria-label") !== label) canvas.current.setAttribute("aria-label", label);
    };
    update();
    if (view.mode === "idle" || view.mode === "result") return;
    const timer = window.setInterval(update, 100);
    return () => clearInterval(timer);
  }, [view.mode, view.dolls]);
  /** The result is settled before the player goes elsewhere from it. */
  function leave(to: () => void) { controller.current?.finish(); to(); }
  const met = game.collection ? DOLLS.filter(doll => (game.collection!.counts[doll.id] ?? 0) > 0).length : null;
  const state = game.state;
  const admin = user.role === "admin" || state?.isAdmin;
  const idle = view.mode === "idle";
  const primaryLabel = view.mode === "ready" ? "집게 내리기" : view.mode === "descending" ? "멈추기" : !idle ? "뽑는 중…" : game.pendingPlay ? "결과 확인" : admin ? "테스트 시작" : "뽑기 시작";
  const primaryDisabled = Boolean((!state && !game.pendingPlay) || game.busy || buying || game.pendingPurchase || localError || (idle ? !game.pendingPlay && ((!admin && (state?.coins ?? 0) < 1) || game.loading) : !["ready", "descending"].includes(view.mode)));
  const buyDisabled = Boolean(admin || !state || !idle || game.busy || game.loading || buying || game.pendingPlay || game.pendingPurchase);
  async function buy(quantity: number) {
    if (purchaseLock.current || !idle || admin) return;
    purchaseLock.current = true; setBuying(true);
    try { await game.buy(quantity); toast(`뽑기 ${quantity}회를 샀어요`); } catch { /* Provider exposes a recoverable error. */ }
    finally { purchaseLock.current = false; setBuying(false); }
  }
  function hold(direction: "left" | "right", event: ReactPointerEvent<HTMLButtonElement>) {
    if (event.currentTarget.disabled || !event.isPrimary || event.button !== 0) return;
    event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); controller.current?.press(direction);
  }
  const arrow = (direction: "left" | "right") => <button className={`secondary-button claw-arrow ${view.held.includes(direction) ? "is-held" : ""}`} type="button"
    aria-label={`집게 ${direction === "left" ? "왼쪽" : "오른쪽"}으로 이동`} disabled={view.mode !== "ready"} onPointerDown={event => hold(direction, event)}
    onPointerUp={() => controller.current?.release(direction)} onPointerCancel={() => controller.current?.release(direction)}
    onLostPointerCapture={() => controller.current?.release(direction)} data-notouchfx data-nopress><Chevron direction={direction} size={22} width={3} /></button>;
  return <section className="page claw-page" data-tone="sky">
    <Toolbar title="캐릭터 뽑기" onBack={onBack} gold={user.gold} />
    <div className="page-body">
      <section className="claw-wallet card tab-card" aria-label={admin ? "운영자 테스트" : "남은 횟수"}>
        <div className="claw-wallet-heading">
          {admin ? <div><strong>무제한 테스트</strong><p>횟수를 쓰지 않고, 점수·골드 보상도 없어요.</p></div>
            : <><div><strong>남은 횟수</strong><p>산 횟수는 사라지지 않아요</p></div><b>{state ? `${state.coins}회` : "—"}</b></>}
        </div>
        {admin ? <label className="claw-admin-force"><input type="checkbox" checked={game.pendingPlay?.input.forceStrong ?? game.forceStrong} onChange={event => game.setForceStrong(event.target.checked)} disabled={!state || !idle || game.busy || game.loading || Boolean(game.pendingPlay)} />이번 판 강집게로</label> : <>
          <div className="claw-packs">{CLAW_RULES.packs.map(pack => <button type="button" className="secondary-button" key={pack.plays} aria-label={`${pack.plays}회 사기 · ${pack.gold.toLocaleString("ko-KR")}G`}
            disabled={buyDisabled || user.gold < pack.gold} onClick={() => void buy(pack.plays)}>{pack.plays}회<small>{pack.gold.toLocaleString("ko-KR")}G</small></button>)}</div>
          {game.pendingPurchase && <button className="text-button" disabled={game.busy || buying || !idle} onClick={() => void buy(game.pendingPurchase!.input.quantity)}>구매 결과 확인</button>}
        </>}
      </section>
      {(game.error || localError) && <div className="claw-error"><p className="form-message error" role="alert">{localError || game.error}</p>{!game.pendingPlay && !game.pendingPurchase && <button className="text-button" disabled={game.loading || game.busy || !idle} onClick={() => void game.load().catch(() => {})}>기계 다시 확인</button>}</div>}
      <section className={`claw-cabinet ${view.flashing ? "is-celebrating" : ""}`} aria-label="캐릭터 뽑기 기계" data-state={view.mode}>
        <div className="claw-sign"><strong>예굼 인형뽑기</strong>
          {idle && !game.busy && <button type="button" className="claw-book" onClick={onBook} aria-label={met === null ? "인형 도감" : `인형 도감, ${DOLLS.length}종 가운데 ${met}종을 모았어요`}>
            <span>도감 {met !== null && <b>{met}/{DOLLS.length}</b>}</span></button>}
          <span className="claw-timer" role="timer" aria-label="남은 시간(초)"><b className={view.mode === "ready" && view.timer <= 5 ? "is-urgent" : ""}>{idle || view.mode === "ready" ? `${view.timer}초` : "--"}</b>
            {view.insertion > 0 && <i key={view.insertion} aria-hidden="true" />}</span></div>
        <div className="claw-glass" data-notouchfx><div className="claw-glass-meta">인형 {view.dolls}개</div><canvas ref={canvas} width={600} height={420} role="img" aria-label={`왼쪽에 배출구, 오른쪽에 인형 ${view.dolls}개가 쌓인 인형뽑기 기계. 집게 위치는 왼쪽에서 ${Math.round(view.x * 100)}퍼센트입니다.`} data-notouchfx /></div>
        {view.grades && <ul className="claw-grades" aria-label="기계에 남은 인형">{GRADES.map((grade, i) => <li key={grade} data-grade={grade} className={view.grades![i] ? undefined : "is-out"}>
          <Stars grade={compact ? 1 : grade} size={9} />{DOLL_GRADES[grade].name} {view.grades![i]}</li>)}</ul>}
      </section>
      <section className="card setting-list claw-guide" aria-label="도움말과 설정">
        {GRADED ? <SettingRow label="게임 규칙과 확률" disabled={!idle || game.busy} onClick={() => setRules(true)} />
          : <InfoRow label="게임 규칙과 보상"><PlainRules admin={Boolean(admin)} /></InfoRow>}
        <SettingRow label="소리" value={sound.muted ? "꺼짐" : "켜짐"} onClick={sound.toggle} />
      </section>
    </div>
    <BottomBar label="집게 조종" className="claw-console" note={<span className="claw-status" role="status" aria-live="polite">{view.status}</span>}>
      {arrow("left")}
      <PrimaryButton mode={view.mode} label={primaryLabel} disabled={primaryDisabled} pending={Boolean(game.pendingPlay)} nextPlayAt={state?.nextPlayAt ?? 0} now={serverNow} onActivate={activate} />
      {arrow("right")}
    </BottomBar>
    {rules && <GradedRules admin={Boolean(admin)} onClose={() => setRules(false)} />}
    {view.result && <ResultDialog key={view.result.requestId} result={view.result} message={view.replayMessage} admin={user.role === "admin"} quiet={Boolean(game.pendingPlay?.shown)}
      onShown={game.showPlay} onClose={() => controller.current?.finish()} onBook={() => leave(onBook)} onShow={admin ? undefined : doll => leave(() => onShow(doll))} />}
  </section>;
}
