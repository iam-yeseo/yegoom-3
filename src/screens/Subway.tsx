import { GameMotion } from "../components/GameMotion";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { SUBWAY_RULES, subwayGold } from "../../shared/balance";
import { EB_NOTCH, SUBWAY_NOTCHES, SUBWAY_TICK_MS, subwayCourse, subwayErrorLabel, type SubwayCourse, type SubwayInput, type SubwayResult } from "../../shared/subway-engine";
import type { LedgerEntry, SubwayFinishInput, SubwayFinishResponse, SubwayKind, SubwayRunInput, SubwayState, SubwaySummary, User } from "../../shared/types";
import { pendingStart } from "../arcade/pending-start";
import { api, ApiFailure } from "../api";
import { PlayShell, QuitDialog, ResultDialog, type RecordStatus } from "../components/PlayShell";
import { Avatar, Toolbar, useDisplayNameLookup } from "../components/UI";
import { SUBWAY_ART, LINE_COLORS, STAGE } from "../subway/art";
import type { SubwayController, SubwayHud, SubwayMode } from "../subway/controller";
import { previewSubwayEngine } from "../subway/preview";
import { createSubwaySound, type SubwaySound } from "../subway/sound";
import { subwayHour, subwayStopLabel } from "../subway/summary";
import { SoundIcon } from "../components/SoundIcon";
import "../subway/subway.css";

const { tiers, otherGold, graceMs } = SUBWAY_RULES;
/** What the player reads when the train stands: how it went, with a small joke. */
export function stopCopy(kind: SubwayKind, errorCm: number): { title: string; detail: string } {
  const off = Math.abs(errorCm);
  if (kind === "pass") return { title: "무정차 통과", detail: "이번 역은 그냥 지나갔어요. 원래 서는 역이었대요." };
  if (off === 0) return { title: "초속 0cm, 오차 0cm!", detail: "스크린도어가 기립박수를 쳤어요. 문은 원래 서 있긴 해요." };
  if (off <= 10) return { title: "정위치 정차!", detail: "승객들이 아무 일 없다는 듯 내렸어요. 기관사에겐 그게 최고의 칭찬이에요." };
  if (off <= 30) return { title: "거의 정위치!", detail: "발자국 스티커와 살짝 어긋났어요. 다들 반 걸음 옆으로 탔대요." };
  if (off <= 100) return { title: "조금 어긋났어요", detail: "문이 한 뼘쯤 옆에서 열렸어요. 승객들이 게걸음을 배웠어요." };
  if (off <= 300) return { title: "많이 어긋났어요", detail: "승객들이 문을 찾아 단체로 이동했어요. 오늘 걸음 수는 채웠대요." };
  return errorCm > 0 ? { title: "한참 지나쳤어요", detail: "첫 칸 문이 터널 벽과 인사했어요. 벽은 타지 않았어요." }
    : { title: "한참 못 미쳤어요", detail: "여기서 내리시면 선로예요. 다들 조금만 더 걸어 주세요." };
}
/** Which result picture fits (null until the drawings arrive). */
const stopArt = (kind: SubwayKind, errorCm: number) =>
  kind === "pass" || Math.abs(errorCm) > 300 ? SUBWAY_ART.resultOops : Math.abs(errorCm) <= 10 ? SUBWAY_ART.resultPerfect : SUBWAY_ART.resultGood;
const gradeText = (grade: number) => (grade > 0 ? `오르막 ${grade}‰` : grade < 0 ? `내리막 ${-grade}‰` : "평지");

interface Source {
  load(): Promise<SubwayState>;
  start(input: SubwayRunInput): Promise<SubwayState>;
  finish(input: SubwayFinishInput): Promise<SubwayFinishResponse>;
}
/** A finished run is kept on the device until the server has it, so a reload or
 * lost response re-sends it. Leaving mid-run keeps nothing, and that run ends unfinished. */
const pendingKey = (userId: string) => `yegoom3:subway:finish:${userId}`;
function readPending(userId: string): SubwayFinishInput | null {
  try { const value = JSON.parse(localStorage.getItem(pendingKey(userId)) ?? "null"); return typeof value?.runId === "string" && Array.isArray(value.inputs) ? value : null; } catch { return null; }
}
function writePending(userId: string, value: SubwayFinishInput | null) {
  try { if (value) localStorage.setItem(pendingKey(userId), JSON.stringify(value)); else localStorage.removeItem(pendingKey(userId)); } catch { /* Memory still holds it. */ }
}
/** Answers that mean the run can never be recorded as sent; anything else is retried. */
const finalRefusal = (error: unknown) => error instanceof ApiFailure && (error.status === 400 || error.status === 403 || error.status === 404 || error.status === 409);
interface Result { runId: string; kind: SubwayKind; errorCm: number; gold: number; status: RecordStatus; message: string }

export function Subway({ user, onBack, demo = false, transact, onSummary, onPreviewChange, onRevealed }: {
  user: User; onBack: () => void; demo?: boolean;
  /** Runs a write and refreshes balances afterwards (signed in only). */
  transact?: <T>(action: () => Promise<T>) => Promise<T>;
  onSummary?: (summary: SubwaySummary) => void;
  onPreviewChange?: (summary: SubwaySummary, gold: number, ledger: LedgerEntry[]) => void;
  /** A recorded reward is now visible: refresh balances (signed in only). */
  onRevealed?: () => void;
}) {
  const [state, setState] = useState<SubwayState | null>(null);
  const [loadError, setLoadError] = useState("");
  const startReceipt = useMemo(() => pendingStart("subway", user.id, demo), [demo, user.id]);
  const [starting, setStarting] = useState(false);
  /** The run being driven right now, held only in memory. */
  const [playing, setPlaying] = useState<{ attempt: ReturnType<typeof startReceipt.begin>; course: SubwayCourse } | null>(null);
  const confirmedRun = useRef<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  /** The outside view has played: the result may be shown. */
  const [revealed, setRevealed] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState("");
  const [visible, setVisible] = useState(!document.hidden);
  const pending = useRef<SubwayFinishInput | null>(null);
  const admin = user.role === "admin";
  const name = useDisplayNameLookup();

  const props = useRef({ transact, onSummary, onPreviewChange, onRevealed });
  props.current = { transact, onSummary, onPreviewChange, onRevealed };
  const notify = useCallback((next: SubwayState) => {
    const summary: SubwaySummary = { available: next.available, played: next.played, completed: next.completed, kind: next.kind, errorCm: next.errorCm, gold: next.gold,
      nextSlotAt: next.nextSlotAt, serverNow: next.serverNow, isAdmin: next.isAdmin };
    if (demo) { const engine = previewSubwayEngine(user.username, admin); props.current.onPreviewChange?.(summary, engine.gold, [...engine.ledger]); }
    else props.current.onSummary?.(summary);
  }, [demo, user.username, admin]);
  const source = useMemo<Source>(() => {
    if (demo) {
      const engine = previewSubwayEngine(user.username, admin);
      return { load: () => engine.load(), start: input => engine.start(input), finish: input => engine.finish(input) };
    }
    const write = <T,>(action: () => Promise<T>) => (props.current.transact ?? (next => next()))(action) as Promise<T>;
    return { load: () => api.subway(), start: input => write(() => api.startSubwayRun(input)), finish: input => write(() => api.finishSubwayRun(input)) };
  }, [demo, user.username, admin]);
  const sourceRef = useRef(source); sourceRef.current = source;
  const apply = useCallback((next: SubwayState) => { setState(next); notify(next); }, [notify]);

  const send = useCallback(async (input: SubwayFinishInput) => {
    pending.current = input; writePending(user.id, input);
    setSyncing(true); setSyncError("");
    setResult(current => current && current.runId === input.runId ? { ...current, status: "saving" } : current);
    try {
      const response = await sourceRef.current.finish(input);
      pending.current = null; writePending(user.id, null);
      apply(response);
      setResult(current => current && current.runId === input.runId
        ? { ...current, kind: response.run.kind ?? current.kind, errorCm: response.run.errorCm ?? current.errorCm, gold: response.run.gold, status: "saved" } : current);
      if (!demo) props.current.onRevealed?.();
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : "기록을 보내지 못했어요.";
      if (finalRefusal(failure)) {
        pending.current = null; writePending(user.id, null);
        setResult(current => current && current.runId === input.runId ? { ...current, status: "refused", message } : current);
        setSyncError(message);
        void sourceRef.current.load().then(apply).catch(() => {});
      } else {
        setResult(current => current && current.runId === input.runId ? { ...current, status: "retry" } : current);
        setSyncError("운행 기록을 보내지 못했어요. 다시 보내기를 눌러 주세요.");
      }
    } finally { setSyncing(false); }
  }, [user.id, apply, demo]);
  const load = useCallback(async () => {
    if (pending.current) return;
    try {
      const next = await sourceRef.current.load();
      apply(next);
      // A run finished just before a reload is sent before anything else.
      const saved = readPending(user.id);
      if (saved && next.current && saved.runId === next.current.id && !next.current.completed && !next.current.finished) void send(saved);
      else if (saved) writePending(user.id, null);
    } catch (failure) { setLoadError(failure instanceof Error ? failure.message : "운행 기록을 불러오지 못했어요."); }
  }, [apply, send, user.id]);

  useEffect(() => {
    const visibility = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", visibility);
    return () => document.removeEventListener("visibilitychange", visibility);
  }, []);
  // Entry, returning to the page and the next hour are the only reads (no polling).
  useEffect(() => { if (visible && !playing) void load(); }, [visible, load, playing]);
  useEffect(() => {
    if (!state || playing) return;
    const wait = state.nextSlotAt - state.serverNow;
    if (!(wait > 0) || wait > 2 * 3_600_000) return;
    const timer = window.setTimeout(() => { if (!document.hidden) void load(); }, wait + 1000);
    return () => clearTimeout(timer);
  }, [state, load, playing]);

  function start() {
    if (starting || !state) return;
    const attempt = startReceipt.begin(state);
    setStarting(true); setLoadError(""); setSyncError(""); setRevealed(false);
    confirmedRun.current = null;
    setPlaying({ attempt, course: subwayCourse(attempt.expectedSlot) });
  }
  async function confirmStart(attempt: ReturnType<typeof startReceipt.begin>) {
    let next: SubwayState;
    try { next = await source.start(attempt); } catch (error) {
      if (finalRefusal(error)) startReceipt.clear(attempt.requestId);
      throw error;
    }
    const run = next.current;
    if (!run || run.requestId !== attempt.requestId || run.slot !== attempt.expectedSlot || run.completed || run.finished) {
      startReceipt.clear(attempt.requestId);
      throw new Error("이번 운행을 시작할 수 없어요. 최신 기록을 확인해 주세요.");
    }
    return { state: next, runId: run.id };
  }
  function stopped(runId: string, outcome: SubwayResult, inputs: SubwayInput[]) {
    setResult({ runId, kind: outcome.kind, errorCm: outcome.errorCm, gold: subwayGold(outcome.kind, outcome.errorCm), status: "saving", message: "" });
    void send({ runId, inputs });
  }
  function quit() { setStarting(false); setPlaying(null); void load(); }

  const run = state?.current ?? null;
  const unfinished = !!run && !run.completed && !pending.current && !playing;
  const copy = result ? stopCopy(result.kind, result.errorCm) : null;
  return <section className="subway-page">
    <Toolbar title="초속 0cm" onBack={onBack} gold={user.gold} />
    <RunPanel recovering={startReceipt.recoverable(state)} state={state} admin={admin} unfinished={unfinished} starting={starting} error={loadError} onStart={() => void start()} />
    {(syncing || syncError) && <div className="subway-sync card" role={syncError ? "alert" : "status"}>
      {syncError ? <><span>{syncError}</span>{pending.current && <button type="button" className="text-button" onClick={() => pending.current && void send(pending.current)}>다시 보내기</button>}</> : <span>운행 기록을 보내는 중…</span>}
    </div>}
    {state && <TodayBoard state={state} me={user.username} name={name} />}
    <details className="subway-guide card"><summary>게임 방법 &amp; 보상</summary><ol>
      <li>[출발하기]를 누르면 열차가 터널을 달리다가 역이 보여요. 운전실에서 제동 핸들만 조작해요.</li>
      <li>제동은 N(풀림) → B1 ~ B7 → EB(비상제동) 순서로 강해져요. 아래 단수를 바로 누르거나 [풀기]·[제동] 버튼으로 한 단씩 움직여요.</li>
      <li>PC에서는 방향키로도 돼요. ↑는 제동을 한 단 강하게, ↓는 한 단 풀기, 스페이스 바는 비상제동이에요.</li>
      <li>제동은 핸들을 움직인 뒤 조금 늦게 따라와요. 내리막에서는 덜 듣고 오르막에서는 더 잘 들어요.</li>
      <li>열차 앞머리를 노란 정지선에 맞춰 세워요. 다시 출발할 수는 없으니, 서는 순간이 곧 기록이에요.</li>
      <li>제한 시간이 지나면 비상제동이 자동으로 걸려요. 느릿느릿 기어가는 건 승객들이 싫어해요.</li>
    </ol>
    <RewardTable />
    <p>연습 모드는 없어요. 한국 시간으로 매시 정각에 열차가 한 대씩 와요. 출발하면 그 시간의 기회를 쓴 거예요. 역·진입 속도·거리·경사는 시간마다 바뀌고, 같은 시간에는 모두 같은 구간을 달려요. 이 게임은 점수 없이 골드만 받아요. <strong>중간에 나가면 그 운행은 미완료로 끝나고</strong> 골드를 받지 못해요. 다른 앱을 잠깐 봤다 오는 건 괜찮아요(멈춘 자리에서 다시 달려요). 늦게 출발했다면 시간이 끝난 뒤 {graceMs / 60_000}분 안에 마치면 돼요. 밤 11시 50분부터 자정까지는 출발할 수 없어요.</p></details>
    {playing && <SubwayPlay key={playing.attempt.requestId} course={playing.course}
      onReady={() => confirmStart(playing.attempt)}
      onStarted={receipt => {
        apply(receipt.state); confirmedRun.current = receipt.runId;
        startReceipt.clear(playing.attempt.requestId); setStarting(false);
      }}
      onStartError={message => { setPlaying(null); setStarting(false); setLoadError(message); }}
      onStop={(outcome, inputs) => { if (confirmedRun.current) stopped(confirmedRun.current, outcome, inputs); }} onFinish={() => setRevealed(true)} onQuit={quit} />}
    {result && revealed && copy && <ResultDialog title={copy.title}
      art={<GameMotion key={result.runId} name={result.kind === "pass" ? "subway-pass" : "subway-stop"} className="play-result-motion" />}
      lines={<>
        <strong>{result.kind === "pass" ? "" : `정지위치 ${subwayErrorLabel(result.errorCm)} · `}+{result.gold.toLocaleString("ko-KR")}G</strong>
        <span>{copy.detail}</span>
      </>}
      status={result.status} message={result.message} onRetry={() => pending.current && void send(pending.current)}
      onClose={() => { setResult(null); setPlaying(null); }} />}
  </section>;
}

function RewardTable() {
  return <table className="subway-rewards"><tbody>
    {tiers.map((tier, index) => <tr key={tier.maxCm}>
      <th>{tier.maxCm === 0 ? "0cm" : `${(tiers[index - 1]?.maxCm ?? 0) + 1}~${tier.maxCm}cm`}</th><td>{tier.gold.toLocaleString("ko-KR")}G</td>
    </tr>)}
    <tr><th>그 외 · 무정차 통과</th><td>{otherGold}G</td></tr>
  </tbody></table>;
}

/** Numbers on the driver's desk, written straight to the page every frame. */
function distanceText(remaining: number): string {
  const off = Math.abs(remaining);
  return off >= 100 ? String(Math.round(off)) : off.toFixed(1);
}

/** The full-screen run: the driver's view, the desk and the brake handle below.
 * Nothing leaves the device until the train stands; then the whole record is handed over. */
function SubwayPlay({ course, onReady, onStarted, onStartError, onStop, onFinish, onQuit }: {
  onReady: () => Promise<{ state: SubwayState; runId: string }>;
  onStarted: (receipt: { state: SubwayState; runId: string }) => void; onStartError: (message: string) => void;
  course: SubwayCourse; onStop: (result: SubwayResult, inputs: SubwayInput[]) => void; onFinish: () => void; onQuit: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const controller = useRef<SubwayController | null>(null);
  const sound = useRef<SubwaySound | null>(null);
  const speed = useRef<HTMLElement>(null), distance = useRef<HTMLElement>(null), distanceLabel = useRef<HTMLElement>(null);
  const time = useRef<HTMLElement>(null), brake = useRef<HTMLElement>(null);
  const startCallbacks = useRef({ onReady, onStarted, onStartError }); startCallbacks.current = { onReady, onStarted, onStartError };
  const stopRef = useRef(onStop); stopRef.current = onStop;
  const finishRef = useRef(onFinish); finishRef.current = onFinish;
  const [mode, setMode] = useState<SubwayMode>("idle");
  const [notch, setNotch] = useState(0);
  const [forced, setForced] = useState(false);
  const [resumed, setResumed] = useState(false);
  const [outcome, setOutcome] = useState<SubwayResult | null>(null);
  const [muted, setMuted] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const confirmingRef = useRef(confirming); confirmingRef.current = confirming;

  useEffect(() => {
    const effects = createSubwaySound();
    sound.current = effects; setMuted(effects.muted);
    const write = (element: HTMLElement | null, text: string) => {
      if (element && element.textContent !== text) element.textContent = text;
    };
    const hud = (next: SubwayHud) => {
      write(speed.current, String(Math.round(next.speedKmh)));
      write(distance.current, distanceText(next.remaining));
      write(distanceLabel.current, next.remaining < -0.05 ? "정지위치 지남" : "정지위치까지");
      write(time.current, next.timeLeft.toFixed(1));
      if (time.current && time.current.classList.contains("is-low") !== (next.timeLeft < 5))
        time.current.classList.toggle("is-low", next.timeLeft < 5);
      const pressure = `scaleX(${Number(Math.max(0, Math.min(1, next.brake)).toFixed(3))})`;
      if (brake.current && brake.current.style.transform !== pressure) brake.current.style.transform = pressure;
    };
    let live = true;
    let runtime: SubwayController | undefined;
    async function prepare() {
      try {
        const { SubwayController } = await import("../subway/controller");
        if (!live) return;
        runtime = new SubwayController(canvas.current!, course, effects, {
          onState: next => { setMode(next.mode); setNotch(next.forced ? EB_NOTCH : next.notch); setForced(next.forced); },
          onHud: hud,
          onStop: (result, inputs) => { setOutcome(result); stopRef.current(result, inputs); },
          onFinish: () => finishRef.current(),
        });
      } catch {
        if (live) startCallbacks.current.onStartError("이 기기에서는 3D 화면을 표시할 수 없어서 출발하지 못했어요.");
        return;
      }
      controller.current = runtime;
      try {
        const receipt = await startCallbacks.current.onReady();
        if (!live) return;
        startCallbacks.current.onStarted(receipt);
      } catch (failure) {
        if (live) startCallbacks.current.onStartError(failure instanceof Error ? failure.message : "출발하지 못했어요.");
        return;
      }
      runtime.run();
      if (document.hidden) runtime.pause();
    }
    void prepare();
    // Another app for a moment: the train freezes, then rolls on from the same spot.
    const visibility = () => {
      if (document.hidden) runtime?.pause();
      else if (!confirmingRef.current) { setResumed(true); runtime?.resume(); }
    };
    document.addEventListener("visibilitychange", visibility);
    const key = (event: KeyboardEvent) => {
      if (event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
      // ↑ pushes the handle toward the emergency brake, ↓ pulls it back toward N.
      const delta = event.key === "ArrowUp" ? 1 : event.key === "ArrowDown" ? -1 : 0;
      const emergency = event.code === "Space" && !(event.target instanceof HTMLButtonElement);
      if (!delta && !emergency) return;
      event.preventDefault();
      if (emergency) runtime?.setNotch(EB_NOTCH, event.timeStamp); else runtime?.stepNotch(delta, event.timeStamp);
    };
    window.addEventListener("keydown", key);
    return () => { live = false; runtime?.destroy(); effects.dispose(); controller.current = null; document.removeEventListener("visibilitychange", visibility); window.removeEventListener("keydown", key); };
  }, [course]);
  function askQuit() {
    if (mode === "idle") { onQuit(); return; }
    // Once the train stands its record is on the way: leaving just shows the result.
    if (controller.current?.current === "stopped" || controller.current?.current === "done") { finishRef.current(); return; }
    if (!controller.current) { onQuit(); return; }
    controller.current.pause(); setConfirming(true);
  }
  function stay() { setConfirming(false); setResumed(true); controller.current?.resume(); }
  function toggleSound() { const next = !muted; sound.current?.setMuted(next); setMuted(next); }
  /** A press on the handle. Pointer presses act at once; a keyboard or assistive click follows as a click.
   * A mouse press does not take the focus, so the space bar stays the emergency brake. */
  const press = (action: (at: number) => void) => ({
    onMouseDown: (event: React.MouseEvent) => event.preventDefault(),
    onPointerDown: (event: React.PointerEvent) => { if (event.button === 0) { event.preventDefault(); action(event.timeStamp); } },
    onClick: (event: React.MouseEvent) => { if (event.detail === 0) action(event.timeStamp); },
  });
  const driving = mode === "running" && !forced;
  const line = LINE_COLORS[course.line % LINE_COLORS.length]!;
  const ended = mode === "stopped" || mode === "done";
  return <PlayShell label="초속 0cm" theme={{ background: "#20232b" }} onClose={askQuit}
    top={<div className="subway-top">
      <span className="subway-line" style={{ background: line }}>{course.line + 1}</span>
      <strong>{course.station}역</strong>
      <span className="subway-clock"><small>남은 시간</small><b ref={time}>{(course.limitTicks * SUBWAY_TICK_MS / 1000).toFixed(1)}</b></span>
    </div>}
    right={<button type="button" className="play-icon-button" aria-pressed={!muted} aria-label={muted ? "소리 켜기" : "소리 끄기"} onClick={toggleSound}>
      <SoundIcon muted={muted} />
    </button>}
    stage={{ width: STAGE.width, height: STAGE.height, content: <>
      <canvas ref={canvas} width={STAGE.width} height={STAGE.height} role="img" className="subway-canvas"
        aria-label="운전실에서 본 지하철 터널과 다가오는 역. 제동 핸들을 조작해 열차 앞머리를 정지선에 세워요." />
      {mode === "countdown" && <div className="subway-banner" aria-live="polite">
        {resumed ? <strong>다시 출발!</strong> : <><small>이번 역은</small><strong>{course.station}역</strong><span>{course.speedKmh}km/h · {gradeText(course.grade)}</span></>}
      </div>}
      {forced && !ended && <div className="subway-alarm" role="alert">제한 시간 초과 · 비상제동!</div>}
      {outcome && <div className={`subway-verdict ${outcome.kind !== "pass" && Math.abs(outcome.errorCm) <= 30 ? "is-good" : ""}`} role="status">
        <small>{outcome.kind === "pass" ? "역을 지나쳤어요" : outcome.kind === "late" ? "비상제동으로 정차" : "정차"}</small>
        <strong>{outcome.kind === "pass" ? "무정차 통과" : `정지위치 ${subwayErrorLabel(outcome.errorCm)}`}</strong>
      </div>}
      <div className={`subway-desk ${ended && outcome?.kind !== "pass" ? "is-away" : ""}`} style={SUBWAY_ART.cab ? { "--subway-cab": `url(${SUBWAY_ART.cab})` } as CSSProperties : undefined}>
        <div className="subway-gauge"><b ref={speed}>{course.speedKmh}</b><small>km/h</small></div>
        <div className="subway-gauge is-wide"><small ref={distanceLabel}>정지위치까지</small><span><b ref={distance}>{course.distance}</b><small>m</small></span></div>
        <div className="subway-pressure" aria-hidden="true"><small>제동</small><span><i ref={brake} /></span></div>
      </div>
      {mode === "idle" && <div className="subway-banner" role="status">열차 준비 중…</div>}
    </> }}
    bottom={<div className="subway-controls">
      <div className="subway-notches" role="group" aria-label="제동 단수">
        {SUBWAY_NOTCHES.map((label, index) => <button key={label} type="button" disabled={!driving} aria-pressed={index === notch}
          className={`subway-notch${index === notch ? " is-current" : index < notch ? " is-below" : ""}${index === EB_NOTCH ? " is-eb" : index === 0 ? " is-n" : ""}`}
          {...press(at => controller.current?.setNotch(index, at))}>{label}</button>)}
      </div>
      <div className="subway-steps">
        <button type="button" className="subway-step" disabled={!driving || notch === 0} aria-label="제동 한 단 풀기" {...press(at => controller.current?.stepNotch(-1, at))}>◀ 풀기</button>
        <button type="button" className="subway-step is-brake" disabled={!driving || notch === EB_NOTCH} aria-label="제동 한 단 강하게" {...press(at => controller.current?.stepNotch(1, at))}>제동 ▶</button>
      </div>
    </div>}>
    {confirming && <QuitDialog title="운행을 그만둘까요?" detail="지금 나가면 이번 운행은 미완료로 끝나요. 골드를 받지 못하고, 이번 시간에는 다시 출발할 수 없어요."
      stay="계속 운행하기" onStay={stay} onQuit={() => { setConfirming(false); onQuit(); }} />}
  </PlayShell>;
}

function RunPanel({ recovering, state, admin, unfinished, starting, error, onStart }: {
  recovering: boolean; state: SubwayState | null; admin: boolean; unfinished: boolean; starting: boolean; error: string; onStart(): void;
}) {
  const run = state?.current ?? null;
  let body;
  if (!state) body = <p className="subway-note">{error || "운행 기록을 불러오는 중…"}</p>;
  else if (admin) body = <p className="subway-note">운영자는 열차를 운행하지 않아요. 친구들의 오늘 기록만 볼 수 있어요.</p>;
  else if (state.available || recovering) {
    const course = subwayCourse(state.slot);
    body = <>
      <div className="subway-head"><strong>{subwayHour(state.slotStart)} 열차</strong><small>정지선에 가까울수록 최대 {tiers[0].gold.toLocaleString("ko-KR")}G</small></div>
      <div className="subway-hero" aria-hidden="true">{SUBWAY_ART.tile && <img src={SUBWAY_ART.tile} alt="" />}</div>
      <dl className="subway-course">
        <div><dt>이번 역</dt><dd><i style={{ background: LINE_COLORS[course.line % LINE_COLORS.length] }}>{course.line + 1}</i>{course.station}역</dd></div>
        <div><dt>진입 속도</dt><dd>{course.speedKmh}km/h</dd></div>
        <div><dt>정지선까지</dt><dd>{course.distance}m</dd></div>
        <div><dt>선로</dt><dd>{gradeText(course.grade)}</dd></div>
      </dl>
      <button type="button" className="primary-button subway-start" onClick={onStart} disabled={starting}>{starting ? "열차 준비 중…" : recovering ? "시작한 게임 열기" : "🚇 출발하기"}</button>
      <small className="subway-warn">출발하면 이번 시간의 기회를 써요. 열차를 세워야 기록돼요!</small>
    </>;
  }
  else if (run && run.completed && run.kind && run.errorCm !== null) {
    const copy = stopCopy(run.kind, run.errorCm), art = stopArt(run.kind, run.errorCm);
    body = <>
      <div className="subway-done">
        <div className="subway-done-art" aria-hidden="true">{art && <img src={art} alt="" />}</div>
        <div className="subway-head is-done"><strong>{run.kind === "pass" ? "무정차 통과" : `정지위치 ${subwayErrorLabel(run.errorCm)}`}</strong>
          <small>{copy.title} · +{run.gold.toLocaleString("ko-KR")}G 받았어요</small></div>
      </div>
      <NextRun state={state} />
    </>;
  }
  else if (run && unfinished) body = <>
    <div className="subway-head"><strong>미완료로 끝났어요</strong></div>
    <p className="subway-note">중간에 나가서 이번 운행은 기록되지 않았어요. 골드도 없어요.</p>
    <NextRun state={state} />
  </>;
  else if (run) body = <p className="subway-note">운행 기록을 보내는 중…</p>;
  else body = <p className="subway-note">지금은 열차가 쉬는 시간이에요. 다음 열차는 {subwayHour(state.nextSlotAt)}에 와요.</p>;
  return <section className="subway-run card" aria-label="이번 운행">
    {body}
    {state && error && <p className="form-message error" role="alert">{error}</p>}
  </section>;
}
function NextRun({ state }: { state: SubwayState }) {
  return <div className="subway-next"><span>다음 열차 {subwayHour(state.nextSlotAt)}</span></div>;
}

function TodayBoard({ state, me, name }: { state: SubwayState; me: string; name: (username: string) => string }) {
  const distance = (entry: { kind: SubwayKind; errorCm: number }) => (entry.kind === "pass" ? Infinity : Math.abs(entry.errorCm));
  const players = [...new Set(state.today.map(entry => entry.username))].map(username => {
    const runs = state.today.filter(entry => entry.username === username);
    const best = runs.reduce((closest, entry) => (distance(entry) < distance(closest) ? entry : closest));
    return { username, runs, best, gold: runs.reduce((sum, entry) => sum + entry.gold, 0) };
  }).sort((a, b) => distance(a.best) - distance(b.best) || a.username.localeCompare(b.username));
  return <section className="subway-today card" aria-label="오늘의 기록">
    <h2>오늘의 기록</h2>
    {!players.length ? <p className="subway-note">아직 오늘 운행한 사람이 없어요. 첫 열차의 기관사가 되어 보세요!</p>
      : <ol>{players.map(player => <li key={player.username} className={player.username === me ? "is-me" : ""}>
        <Avatar username={player.username} size={34} nameFormat="plain" />
        <span className="subway-today-name"><strong>{name(player.username)}</strong>
          <small>{player.runs.length}번 운행 · 모두 {player.gold.toLocaleString("ko-KR")}G</small></span>
        <b>{subwayStopLabel(player.best.kind, player.best.errorCm)}</b>
      </li>)}</ol>}
  </section>;
}
