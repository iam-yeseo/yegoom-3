import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PLAY_RULES, SUBWAY_RULES, playWindow, subwayGold, subwaySlot, subwaySlotStart } from "../../shared/balance";
import { EB_NOTCH, SUBWAY_NOTCHES, SUBWAY_TICK_MS, subwayCourse, subwayErrorLabel, subwayTimetable, type SubwayCourse, type SubwayInput, type SubwayResult } from "../../shared/subway-engine";
import { soloHoursText } from "../../shared/solo-hours";
import type { LedgerEntry, SubwayFinishInput, SubwayFinishResponse, SubwayKind, SubwayRunInput, SubwayState, SubwaySummary, User } from "../../shared/types";
import { pendingStart } from "../arcade/pending-start";
import { api, ApiFailure, refusedByServer } from "../api";
import { PlayShell, QuitDialog, ResultDialog, type RecordStatus } from "../components/PlayShell";
import { Avatar, Toolbar, useDisplayNameLookup } from "../components/UI";
import { LaunchDialog } from "../launch-gift";
import { SUBWAY_ART, LINE_COLORS, STAGE, routeImage } from "../subway/art";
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
  return errorCm > 0 ? { title: "한참 지나쳤어요", detail: "정지선이 저 뒤에서 손을 흔들어요. 작별 인사는 아직 이른데요." }
    : { title: "한참 못 미쳤어요", detail: "여기서 내리시면 선로예요. 다들 조금만 더 걸어 주세요." };
}
const stopArt = (kind: SubwayKind, errorCm: number) =>
  kind === "pass" || Math.abs(errorCm) > 300 ? SUBWAY_ART.resultOops : Math.abs(errorCm) <= 10 ? SUBWAY_ART.resultPerfect : SUBWAY_ART.resultGood;
const gradeText = (grade: number) => (grade > 0 ? `오르막 ${grade}‰` : grade < 0 ? `내리막 ${-grade}‰` : "평지");
const areaText = (course: SubwayCourse) => course.route.underground ? "지하" : "지상";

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
const finalRefusal = (error: unknown, retrying: boolean) => error instanceof ApiFailure && refusedByServer(error, retrying)
  && [400, 403, 404, 409].includes(error.status);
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
  const [playing, setPlaying] = useState<(ReturnType<typeof startReceipt.begin> & { course: SubwayCourse; effects: SubwaySound }) | null>(null);
  useEffect(() => () => playing?.effects.dispose(), [playing]);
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
    return {
      load: () => api.subway(user.id),
      start: input => write(() => api.startSubwayRun(input, user.id)),
      finish: input => write(() => api.finishSubwayRun(input, user.id)),
    };
  }, [demo, user.id, user.username, admin]);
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
      if (finalRefusal(failure, true)) {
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
  // Recheck at the next opening or daily close/reopen, including a rescheduled midnight.
  useEffect(() => { if (visible && !playing) void load(); }, [visible, load, playing]);
  useEffect(() => {
    if (!state || playing) return;
    const wait = Math.min(state.nextSlotAt, Date.parse(playWindow(state.serverNow).changesAt)) - state.serverNow;
    if (!(wait > 0)) return;
    const timer = window.setTimeout(() => { if (!document.hidden) void load(); }, wait + 1000);
    return () => clearTimeout(timer);
  }, [state, load, playing]);

  function start() {
    if (starting || !state) return;
    const { attempt, retrying } = startReceipt.begin(state);
    setStarting(true); setLoadError(""); setSyncError(""); setRevealed(false);
    confirmedRun.current = null;
    const course = scheduledCourse(state, attempt.expectedSlot);
    // Unlock audio in the tap itself, before loading the renderer or waiting for the server.
    const effects = createSubwaySound(course.route.underground);
    effects.activate();
    setPlaying({ attempt, retrying, course, effects });
  }
  async function confirmStart({ attempt, retrying }: ReturnType<typeof startReceipt.begin>) {
    let next: SubwayState;
    try { next = await source.start(attempt); } catch (error) {
      if (finalRefusal(error, retrying)) startReceipt.clear(attempt.requestId);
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
    {state && <RoutePreviews key={`${state.date}:${state.slot}:${state.nextSlotAt}`} state={state} />}
    {state && <TodayBoard state={state} me={user.username} name={name} />}
    <details className="subway-guide card"><summary>게임 방법 &amp; 보상</summary><ol>
      <li>지상 3곳과 지하 3곳 중 이번 열차의 구간이 자동으로 정해져요. 구간을 미리 봐도 기회는 줄지 않아요.</li>
      <li>[출발하기]를 누르면 열차가 역을 향해 달려요. 운전실에서 제동 핸들만 조작해요.</li>
      <li>제동은 N(풀림) → B1 ~ B7 → EB(비상제동) 순서로 강해져요. 아래 단수를 바로 누르거나 [풀기]·[제동] 버튼으로 한 단씩 움직여요.</li>
      <li>PC에서는 방향키로도 돼요. ↑는 제동을 한 단 강하게, ↓는 한 단 풀기, 스페이스 바는 비상제동이에요.</li>
      <li>제동은 핸들을 움직인 뒤 조금 늦게 따라와요. 내리막에서는 덜 듣고 오르막에서는 더 잘 들어요.</li>
      <li>열차 앞머리를 노란 정지선에 맞춰 세워요. 다시 출발할 수는 없으니, 서는 순간이 곧 기록이에요.</li>
      <li>제한 시간이 지나면 비상제동이 자동으로 걸려요. 느릿느릿 기어가는 건 승객들이 싫어해요.</li>
    </ol>
    <RewardTable />
    <p>연습 모드는 없어요. {state && <>오늘은 한국 시간으로 {state.hours ? soloHoursText(state.hours) : "매시 정각"}에 새 열차가 와요. </>}열차마다 한 번씩 출발할 수 있고, 쓰지 않은 기회는 다음 열차가 오면 사라져요. 역·진입 속도·거리·경사는 열차마다 달라지고 같은 열차는 모두 같은 구간을 달려요. 이 게임은 점수 없이 골드만 받아요. <strong>중간에 나가면 그 운행은 미완료로 끝나고</strong> 골드를 받지 못해요. 다른 앱을 잠깐 봤다 오는 건 괜찮아요(멈춘 자리에서 다시 달려요). 늦게 출발했다면 출발할 때 안내된 다음 열차 시각에서 {graceMs / 60_000}분 안에 마치면 돼요. 밤 11시 50분부터 자정까지는 출발할 수 없어요.</p></details>
    {playing && <SubwayPlay key={playing.attempt.requestId} course={playing.course} effects={playing.effects}
      onReady={() => confirmStart(playing)}
      onStarted={receipt => {
        apply(receipt.state); confirmedRun.current = receipt.runId;
        startReceipt.clear(playing.attempt.requestId); setStarting(false);
      }}
      onStartError={message => { setPlaying(null); setStarting(false); setLoadError(message); }}
      onStop={(outcome, inputs) => { if (confirmedRun.current) stopped(confirmedRun.current, outcome, inputs); }} onFinish={() => setRevealed(true)} onQuit={quit} />}
    {result && revealed && copy && <ResultDialog title={copy.title} art={stopArt(result.kind, result.errorCm)}
      lines={<>
        <strong>{result.kind === "pass" ? "" : `정지위치 ${subwayErrorLabel(result.errorCm)} · `}+{result.gold.toLocaleString("ko-KR")}G</strong>
        <span>{copy.detail}</span>
        {playing && <RouteHero course={playing.course} />}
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
function SubwayPlay({ course, effects, onReady, onStarted, onStartError, onStop, onFinish, onQuit }: {
  effects: SubwaySound;
  onReady: () => Promise<{ state: SubwayState; runId: string }>;
  onStarted: (receipt: { state: SubwayState; runId: string }) => void; onStartError: (message: string) => void;
  course: SubwayCourse; onStop: (result: SubwayResult, inputs: SubwayInput[]) => void; onFinish: () => void; onQuit: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const controller = useRef<SubwayController | null>(null);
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
  const [muted, setMuted] = useState(effects.muted);
  const [confirming, setConfirming] = useState(false);
  const confirmingRef = useRef(confirming); confirmingRef.current = confirming;

  useEffect(() => {
    const write = (element: HTMLElement | null, text: string) => {
      if (element && element.textContent !== text) element.textContent = text;
    };
    const hud = (next: SubwayHud) => {
      write(speed.current, String(Math.round(next.speedKmh)));
      write(distance.current, distanceText(next.remaining));
      const past = next.remaining <= -0.05;
      write(distanceLabel.current, past ? "정지위치 지남" : "정지위치까지");
      distance.current?.classList.toggle("is-past", past);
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
        // Station and track signs are painted once when the 3D scene is built.
        const [{ SubwayController }] = await Promise.all([
          import("../subway/controller"),
          document.fonts?.load("800 17px TmoneyRoundWind").catch(() => undefined),
        ]);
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
    return () => { live = false; runtime?.destroy(); controller.current = null; document.removeEventListener("visibilitychange", visibility); window.removeEventListener("keydown", key); };
  }, [course, effects]);
  function askQuit() {
    if (mode === "idle") { onQuit(); return; }
    // Once the train stands its record is on the way: leaving just shows the result.
    if (controller.current?.current === "stopped" || controller.current?.current === "done") { finishRef.current(); return; }
    if (!controller.current) { onQuit(); return; }
    controller.current.pause(); setConfirming(true);
  }
  function stay() { setConfirming(false); setResumed(true); controller.current?.resume(); }
  function toggleSound() { const next = !muted; effects.setMuted(next); setMuted(next); }
  /** A press on the handle. Pointer presses act at once; a keyboard or assistive click follows as a click.
   * A mouse press does not take the focus, so the space bar stays the emergency brake. */
  const press = (action: (at: number) => void) => ({
    onMouseDown: (event: React.MouseEvent) => event.preventDefault(),
    onPointerDown: (event: React.PointerEvent) => { if (event.button === 0) { event.preventDefault(); action(event.timeStamp); } },
    onClick: (event: React.MouseEvent) => { if (event.detail === 0) action(event.timeStamp); },
  });
  const driving = mode === "running" && !forced;
  const ended = mode === "stopped" || mode === "done";
  return <PlayShell label="초속 0cm" theme={{ background: "#dce9f7", text: "var(--text)", tone: "light" }} onClose={askQuit}
    top={<div className="subway-top">
      <LineNumber course={course} />
      <div className="subway-destination">
        <small>{areaText(course)} · {course.route.title}</small>
        <strong>{course.station}역</strong>
      </div>
      <span className="subway-clock"><small>남은 시간</small><span><b ref={time}>{(course.limitTicks * SUBWAY_TICK_MS / 1000).toFixed(1)}</b>초</span></span>
    </div>}
    right={<button type="button" className="play-icon-button" aria-pressed={!muted} aria-label={muted ? "소리 켜기" : "소리 끄기"}
      onMouseDown={event => event.preventDefault()} onClick={toggleSound}>
      <SoundIcon muted={muted} />
    </button>}
    stage={{ width: STAGE.width, height: STAGE.height, content: <>
      <canvas ref={canvas} width={STAGE.width} height={STAGE.height} role="img" className="subway-canvas"
        aria-label={`${areaText(course)} ${course.route.title}에서 ${course.station}역으로 진입하는 열차. 제동 핸들을 조작해 열차 앞머리를 정지선에 세워요.`} />
      {mode === "idle" && <img className="subway-loading" src={routeImage(course.route.id)} alt="" />}
      {mode === "countdown" && <div className="subway-banner" aria-live="polite">
        {resumed ? <strong>다시 출발!</strong> : <><small>이번 역은</small><strong>{course.station}역</strong><span>{course.speedKmh}km/h · {gradeText(course.grade)}</span></>}
      </div>}
      {forced && !ended && <div className="subway-alarm" role="alert">제한 시간 초과 · 비상제동!</div>}
      {outcome && mode === "stopped" && <div className={`subway-verdict ${outcome.kind !== "pass" && Math.abs(outcome.errorCm) <= 30 ? "is-good" : ""}`} role="status">
        <small>{outcome.kind === "pass" ? "역을 지나쳤어요" : outcome.kind === "late" ? "비상제동으로 정차" : "정차"}</small>
        <strong>{outcome.kind === "pass" ? "무정차 통과" : `정지위치 ${subwayErrorLabel(outcome.errorCm)}`}</strong>
      </div>}
      {mode === "idle" && <div className="subway-banner" role="status">열차 준비 중…</div>}
    </> }}
    bottom={<div className="subway-controls">
      <div className="subway-desk card">
        <div className="subway-gauge"><small>속도</small><span><b ref={speed}>{course.speedKmh}</b> km/h</span></div>
        <div className="subway-gauge"><small ref={distanceLabel}>정지위치까지</small><span><b ref={distance}>{course.distance}</b> m</span></div>
        <div className="subway-pressure" aria-hidden="true">제동압<span><i ref={brake} /></span><b>{SUBWAY_NOTCHES[notch]}</b></div>
      </div>
      <div className="subway-notches" role="group" aria-label="제동 단수">
        {SUBWAY_NOTCHES.map((label, index) => <button key={label} type="button" disabled={!driving} aria-pressed={index === notch}
          aria-keyshortcuts={index === EB_NOTCH ? "Space" : undefined}
          className={`subway-notch${index === notch ? " is-current" : index < notch ? " is-below" : ""}${index === EB_NOTCH ? " is-eb" : index === 0 ? " is-n" : ""}`}
          {...press(at => controller.current?.setNotch(index, at))}>{label}</button>)}
      </div>
      <div className="subway-steps">
        <button type="button" className="subway-step secondary-button" disabled={!driving || notch === 0} aria-label="제동 한 단 풀기" aria-keyshortcuts="ArrowDown" {...press(at => controller.current?.stepNotch(-1, at))}>풀기</button>
        <button type="button" className="subway-step primary-button" disabled={!driving || notch === EB_NOTCH} aria-label="제동 한 단 강하게" aria-keyshortcuts="ArrowUp" {...press(at => controller.current?.stepNotch(1, at))}>제동</button>
      </div>
    </div>}>
    {confirming && <QuitDialog title="운행을 그만둘까요?" detail="지금 나가면 이번 운행은 미완료로 끝나요. 골드를 받지 못하고, 같은 열차로 다시 출발할 수 없어요."
      stay="계속 운행하기" onStay={stay} onQuit={() => { setConfirming(false); onQuit(); }} />}
  </PlayShell>;
}

function LineNumber({ course }: { course: SubwayCourse }) {
  return <span role="img" className="subway-line" style={{ backgroundColor: LINE_COLORS[course.line] }} aria-label={`${course.line + 1}호선`}>{course.line + 1}</span>;
}

function RouteHero({ course, when, reward, icon = SUBWAY_ART.tile }: { course: SubwayCourse; when?: string; reward?: boolean; icon?: string }) {
  return <div className="subway-hero">
    <div className="subway-station">
      {when ? <img className="subway-icon" src={icon} alt="" /> : <LineNumber course={course} />}
      <div><b>{course.station}역</b><small>{when && `${course.line + 1}호선 · `}{areaText(course)} · {course.route.title}</small></div>
      {when && <b className="pill sky">{when} 열차</b>}
    </div>
    <div className="subway-picture">
      <img src={routeImage(course.route.id)} alt="" />
      {reward && <small className="pill yellow">최대 {tiers[0].gold.toLocaleString("ko-KR")}G</small>}
    </div>
  </div>;
}

function CourseStats({ course }: { course: SubwayCourse }) {
  return <dl className="subway-course">
    <div><dt>진입 속도</dt><dd>{course.speedKmh}km/h</dd></div>
    <div><dt>정지선까지</dt><dd>{course.distance}m</dd></div>
    <div><dt>선로 경사</dt><dd>{gradeText(course.grade)}</dd></div>
  </dl>;
}

const routeDescriptions: Record<SubwayCourse["route"]["id"], string> = {
  river: "한강 위로 노을이 번져요. 철교를 건너면 곧 승강장이에요.",
  metro: "차가운 조명 아래, 복잡한 도심을 잇는 환승역으로 들어가요.",
  coast: "바다를 따라 깎아지른 절벽 옆을 달려요. 파란 수평선이 한눈에 들어와요.",
  vault: "둥근 천장을 따라 호박빛 조명이 하나씩 스쳐 지나가요.",
  city: "도시의 불빛이 하나둘 켜질 무렵, 빌딩 사이 고가 선로를 달려요.",
  depot: "오래된 시가지 아래로 내려가면 초록빛 승강장이 기다려요.",
};

/** A recovered train can belong to a previous timetable. */
function scheduledCourse(state: SubwayState, slot: number) {
  const line = state.current?.slot === slot ? state.current.line : state.departures?.find(train => train.slot === slot)?.line;
  return subwayCourse(slot, line);
}

function RoutePreviews({ state }: { state: SubwayState }) {
  const [preview, setPreview] = useState<SubwayCourse | null>(null);
  const departures = state.departures ?? subwayTimetable(state.serverNow).departures;
  const routes = departures.map(train => subwayCourse(train.slot, train.line));
  const when = (course: SubwayCourse) => subwayHour(subwaySlotStart(course.slot), state.serverNow);
  return <section className="subway-previews card" aria-label="구간 미리 보기">
    <div className="subway-head"><h2>구간 미리 보기</h2><small>지상 3곳 · 지하 3곳</small></div>
    <div className="subway-preview-grid">
      {routes.map(course => <button type="button" key={course.route.id} data-route={course.route.id}
        className="subway-preview-button" onClick={() => setPreview(course)} aria-haspopup="dialog"
        aria-label={`${when(course)} ${course.station}역 ${areaText(course)} ${course.route.title} 미리 보기`}>
        <span className="subway-picture">
          <img src={routeImage(course.route.id)} loading="lazy" alt="" />
          <small>{when(course)}</small>
        </span>
        <b>{course.station}역</b>
      </button>)}
    </div>
    {preview && <LaunchDialog className="subway-preview-dialog" title={`${when(preview)} 열차 미리 보기`} onClose={() => setPreview(null)}>
      <RouteHero course={preview} />
      <p>{routeDescriptions[preview.route.id]}</p>
      <CourseStats course={preview} />
      <button type="button" className="primary-button" onClick={() => setPreview(null)}>확인</button>
    </LaunchDialog>}
  </section>;
}

function RunPanel({ recovering, state, admin, unfinished, starting, error, onStart }: {
  recovering: boolean; state: SubwayState | null; admin: boolean; unfinished: boolean; starting: boolean; error: string; onStart(): void;
}) {
  const run = state?.current ?? null;
  let body;
  if (!state) body = <p className="subway-note">{error || "운행 기록을 불러오는 중…"}</p>;
  else if (admin) body = <p className="subway-note">운영자는 열차를 운행하지 않아요. 친구들의 오늘 기록만 볼 수 있어요.</p>;
  else if (state.available || recovering) {
    const course = scheduledCourse(state, recovering && run ? run.slot : state.slot);
    body = <>
      <RouteHero course={course} when={subwayHour(subwaySlotStart(course.slot), state.serverNow)} reward />
      <CourseStats course={course} />
      <button type="button" className="primary-button subway-start" onClick={onStart} disabled={starting}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <rect x="4" y="2" width="16" height="16" rx="4" /><path d="M5 11h14M10 6h4M8 18l-3 4m11-4 3 4M8 14.5h.5m7 0h.5" />
        </svg>
        {starting ? "열차 준비 중…" : recovering ? "시작한 게임 열기" : "출발하기"}
      </button>
      <small className="subway-warn">열차마다 한 번 · 다음 열차 {subwayHour(state.nextSlotAt, state.serverNow)}</small>
    </>;
  }
  else if (run && run.completed && run.kind && run.errorCm !== null) {
    const copy = stopCopy(run.kind, run.errorCm);
    body = <>
      <RouteHero course={scheduledCourse(state, run.slot)} when={subwayHour(run.slotStart, state.serverNow)} icon={stopArt(run.kind, run.errorCm)} />
      <div className="subway-head is-done"><strong>{run.kind === "pass" ? "무정차 통과" : `정지위치 ${subwayErrorLabel(run.errorCm)}`}</strong>
        <small>{copy.title} · +{run.gold.toLocaleString("ko-KR")}G 받았어요</small></div>
      <NextRun state={state} />
    </>;
  }
  else if (run && unfinished) body = <>
    <RouteHero course={scheduledCourse(state, run.slot)} when={subwayHour(run.slotStart, state.serverNow)} />
    <div className="subway-head"><strong>미완료로 끝났어요</strong></div>
    <p className="subway-note">중간에 나가서 이번 운행은 기록되지 않았어요. 골드도 없어요.</p>
    <NextRun state={state} />
  </>;
  else if (run) body = <p className="subway-note">운행 기록을 보내는 중…</p>;
  else body = <p className="subway-note">{PLAY_RULES.closedMessage}</p>;
  return <section className="subway-run card" aria-label="이번 운행">
    {body}
    {state && error && <p className="form-message error" role="alert">{error}</p>}
  </section>;
}
function NextRun({ state }: { state: SubwayState }) {
  return <div className="subway-next">다음 열차 {subwayHour(state.nextSlotAt, state.serverNow)} · {scheduledCourse(state, subwaySlot(state.nextSlotAt)).station}역</div>;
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
