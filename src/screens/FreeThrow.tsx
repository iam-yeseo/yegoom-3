import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { rulesAt } from "../../shared/live";
import { FREETHROW_RULES, SOLO_HOURS, freeThrowSlot, rewardText } from "../../shared/balance";
import { soloClockLabel, soloHoursText, soloRefreshDelay } from "../../shared/solo-hours";
import type { ShotInput, ShotResult } from "../../shared/freethrow-physics";
import type { FreeThrowFinishInput, FreeThrowFinishResponse, FreeThrowSet, FreeThrowSetInput, FreeThrowShotInput, FreeThrowState, FreeThrowSummary, LedgerEntry, User } from "../../shared/types";
import { api, ApiFailure, refusedByServer } from "../api";
import { useOfficialStart } from "../official-start";
import { PlayShell, QuitDialog, ResultDialog, type RecordStatus } from "../components/PlayShell";
import { SetLobby, SetMarks, setPhase } from "../arcade/lobby";
import { previewEngine } from "../freethrow/preview";
import { anim, reduced } from "../motion";
import { FreeThrowController, type HoopStage, type ThrowMode } from "../freethrow/controller";
import { STAGE } from "../freethrow/render";
import { useGameMusic, type GameSound } from "../audio/game-music";
import { createFreeThrowSound, FREE_THROW_MUSIC, FREE_THROW_SOUND, type FreeThrowSound } from "../freethrow/sound";
import { SoundIcon } from "../components/SoundIcon";
import "../freethrow/freethrow.css";

const { durationMs, graceMs } = FREETHROW_RULES;
const SECONDS = durationMs / 1000;
const HOOP_STAGES = ["골대 고정", "천천히 이동", "넓게 이동", "빠르게 이동", "속도 변화"] as const;

/** What the player reads after each shot: what happened, then how to adjust. */
export function shotCopy(result: ShotResult): { title: string; detail: string } {
  const side = (left: boolean) => (left ? "왼쪽" : "오른쪽");
  switch (result.kind) {
    case "swish": return { title: "클린 슛!", detail: "그물만 스쳤어요. 림은 공이 지나간 줄도 몰라요." };
    case "bank": return { title: "뱅크 슛!", detail: "백보드가 한 번 도와줬어요. 계획한 거라고 우기면 계획한 거예요." };
    case "rim-in": return { title: "림 맞고 골!", detail: "림이 잠깐 고민하더니 들여보내 줬어요." };
    case "rim-out":
      if (result.firstRim === "front") return { title: "앞 림에 걸렸어요", detail: "아주 조금 약했어요. 살짝만 더 빠르게 올려 보세요." };
      if (result.firstRim === "back") return { title: "뒷 림 맞고 튕겼어요", detail: "아주 조금 셌어요. 힘을 살짝 빼 보세요." };
      return { title: `림 ${side(result.firstRim === "left")}에 맞았어요`, detail: `아까는 조금 더 ${side(result.firstRim !== "left")}을 노려야 했어요.` };
    case "board-out": return { title: "백보드 맞고 튕겨 나왔어요", detail: "너무 셌어요. 백보드도 깜짝 놀랐대요. 힘을 빼 보세요." };
    case "short": return { title: "짧았어요", detail: "골대까지 못 갔어요. 더 빠르게 쓸어 올려 보세요." };
    case "long": return { title: "너무 길었어요", detail: "힘을 빼고 조금 천천히 올려 보세요." };
    case "left": case "right": return { title: `${side(result.kind === "left")}으로 빗나갔어요`, detail: `공이 도착했을 때 골대가 공보다 ${side(result.kind === "right")}에 있었어요.` };
  }
}
export const aimLabel = (aim: number) => (aim === 0 ? "가운데" : `${aim < 0 ? "왼쪽" : "오른쪽"} ${Math.abs(aim)}`);
interface Source {
  load(): Promise<FreeThrowState>;
  start(input: FreeThrowSetInput): Promise<FreeThrowState>;
  finish(input: FreeThrowFinishInput): Promise<FreeThrowFinishResponse>;
}
/** A finished set is kept on the device until the server has it, so a reload or
 * lost response re-sends it. Only a whole set is ever kept: leaving mid-set
 * keeps nothing, and that set ends unfinished. */
const pendingKey = (userId: string) => `yegoom3:freethrow:finish:${userId}`;
function readPending(userId: string): FreeThrowFinishInput | null {
  try { const value = JSON.parse(localStorage.getItem(pendingKey(userId)) ?? "null"); return typeof value?.setId === "string" && Array.isArray(value.shots) ? value : null; } catch { return null; }
}
function writePending(userId: string, value: FreeThrowFinishInput | null) {
  try { if (value) localStorage.setItem(pendingKey(userId), JSON.stringify(value)); else localStorage.removeItem(pendingKey(userId)); } catch { /* Memory still holds it. */ }
}
/** Answers that mean the set can never be recorded as sent; anything else is retried. */
const finalRefusal = (error: unknown) => error instanceof ApiFailure && refusedByServer(error, true) && (error.status === 400 || error.status === 403 || error.status === 404 || error.status === 409);
type Playing = { mode: "practice"; slot: number } | { mode: "official"; set: FreeThrowSet };
interface Result { setId: string; made: number; points: number; gold: number; status: RecordStatus; message: string }

export function FreeThrow({ user, onBack, demo = false, transact, onSummary, onPreviewChange, onRevealed }: {
  user: User; onBack: () => void; demo?: boolean;
  /** Runs a write and refreshes balances afterwards (signed in only). */
  transact?: <T>(action: () => Promise<T>) => Promise<T>;
  onSummary?: (summary: FreeThrowSummary) => void;
  onPreviewChange?: (summary: FreeThrowSummary, gold: number, score: number, ledger: LedgerEntry[]) => void;
  /** A recorded set is now visible: refresh balances (signed in only). */
  onRevealed?: () => void;
}) {
  const [official, setOfficial] = useState<FreeThrowState | null>(null);
  const [loadError, setLoadError] = useState("");
  const opening = useOfficialStart("freethrow", user.id, FREETHROW_RULES.engine, demo);
  const retrying = opening.canRetry(official);
  const [starting, setStarting] = useState(false);
  /** The set (or practice) being played right now, held only in memory. */
  const [playing, setPlaying] = useState<Playing | null>(null);
  const sound = useGameMusic(FREE_THROW_SOUND, FREE_THROW_MUSIC);
  const [result, setResult] = useState<Result | null>(null);
  const [syncError, setSyncError] = useState("");
  const [visible, setVisible] = useState(!document.hidden);
  const pending = useRef<FreeThrowFinishInput | null>(null);
  const admin = user.role === "admin";

  const props = useRef({ transact, onSummary, onPreviewChange, onRevealed });
  props.current = { transact, onSummary, onPreviewChange, onRevealed };
  const notify = useCallback((state: FreeThrowState) => {
    const summary: FreeThrowSummary = { available: state.available, played: state.played, completed: state.completed, made: state.made, nextSlotAt: state.nextSlotAt, serverNow: state.serverNow, isAdmin: state.isAdmin };
    if (demo) { const engine = previewEngine(user.username, admin); props.current.onPreviewChange?.(summary, engine.gold, engine.score, [...engine.ledger]); }
    else props.current.onSummary?.(summary);
  }, [demo, user.username, admin]);
  const source = useMemo<Source>(() => {
    if (demo) {
      const engine = previewEngine(user.username, admin);
      return { load: () => engine.load(), start: input => engine.start(input), finish: input => engine.finish(input) };
    }
    const write = <T,>(action: () => Promise<T>) => (props.current.transact ?? (next => next()))(action) as Promise<T>;
    return { load: () => api.freeThrow(user.id), start: input => write(() => api.startFreeThrowSet(input)), finish: input => write(() => api.finishFreeThrowSet(input, user.id)) };
  }, [demo, user.username, user.id, admin]);
  const sourceRef = useRef(source); sourceRef.current = source;
  const apply = useCallback((state: FreeThrowState) => { setOfficial(state); notify(state); }, [notify]);

  const send = useCallback(async (input: FreeThrowFinishInput) => {
    pending.current = input; writePending(user.id, input);
    setSyncError("");
    setResult(current => current && current.setId === input.setId ? { ...current, status: "saving" } : current);
    try {
      const response = await sourceRef.current.finish(input);
      pending.current = null; writePending(user.id, null);
      apply(response);
      setResult(current => current && current.setId === input.setId ? { ...current, points: response.set.points, gold: response.set.gold, status: "saved" } : current);
      if (!demo && response.set.made) props.current.onRevealed?.();
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : "기록을 보내지 못했어요.";
      if (finalRefusal(failure)) {
        pending.current = null; writePending(user.id, null);
        setResult(current => current && current.setId === input.setId ? { ...current, status: "refused", message } : current);
        setSyncError(message);
        void sourceRef.current.load().then(apply).catch(() => {});
      } else {
        setResult(current => current && current.setId === input.setId ? { ...current, status: "retry" } : current);
        setSyncError("세트 기록을 보내지 못했어요. 다시 보내기를 눌러 주세요.");
      }
    }
  }, [user.id, apply, demo]);
  const load = useCallback(async () => {
    if (pending.current) return;
    try {
      const state = await sourceRef.current.load();
      apply(state); setLoadError("");
      // A set finished just before a reload is sent before anything else.
      const saved = readPending(user.id);
      if (saved && state.current && saved.setId === state.current.id && !state.current.completed && !state.current.finished) void send(saved);
      else if (saved) writePending(user.id, null);
    } catch (failure) { setLoadError(failure instanceof Error ? failure.message : "공식 도전 기록을 불러오지 못했어요."); }
  }, [apply, send, user.id]);

  useEffect(() => {
    const visibility = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", visibility);
    return () => document.removeEventListener("visibilitychange", visibility);
  }, []);
  // Refresh at entry, foreground, the next opening and KST midnight (no polling).
  useEffect(() => { if (visible && playing?.mode !== "official") void load(); }, [visible, load, playing]);
  useEffect(() => {
    if (!official || playing) return;
    const wait = soloRefreshDelay(official);
    if (!(wait > 0)) return;
    const timer = window.setTimeout(() => { if (!document.hidden) void load(); }, wait + 1000);
    return () => clearTimeout(timer);
  }, [official, load, playing]);

  async function startSet() {
    if (starting || !official) return;
    setStarting(true); setLoadError(""); setSyncError("");
    try {
      const next = await opening.confirm(official, source.start);
      if (!next) return;
      apply(next);
      setPlaying({ mode: "official", set: next.current });
    } catch (failure) {
      setLoadError(failure instanceof Error ? failure.message : "시작을 확인하지 못했어요. 다시 확인해 주세요.");
      if (refusedByServer(failure) && !(failure instanceof ApiFailure && failure.code === "ENGINE_CHANGED")) void load();
    } finally { setStarting(false); }
  }
  function finished(setId: string, shots: FreeThrowShotInput[], made: number) {
    setResult({ setId, made, points: made * FREETHROW_RULES.goalScore, gold: made * FREETHROW_RULES.goalGold, status: "saving", message: "" });
    void send({ setId, shots: shots.map(shot => ({ power: shot.power, aim: shot.aim, t: shot.t })) });
  }
  function quit() { setPlaying(null); void load(); }

  const set = official?.current ?? null;
  const phase = setPhase({ state: official, admin, retrying, pending: !!pending.current || playing?.mode === "official", error: loadError });
  const clock = (time: number) => soloClockLabel(time, official!.serverNow);
  const slot = official ? clock((retrying || phase === "sending") && set ? set.slotStart : official.slotStart) : "";
  const next = official ? clock(official.nextSlotAt) : null;
  return <SetLobby title="자유투 익스트림" tone="peach" gold={user.gold} onBack={onBack} art="/freethrow/tile.webp" phase={phase} slot={slot} next={next}
    about={"골대가 움직이면\n공이 닿을 곳을 노려요"} facts={[["시간", `${SECONDS}초`], ["1골마다", rewardText(FREETHROW_RULES.goalScore, FREETHROW_RULES.goalGold, "박수", " · ")], ["다음", next ?? "—"]]}
    startNote={`시작하면 ${slot} 기회를 써요. 끝까지 던져야 기록돼요.`} startLabel="세트 시작하기" recoverLabel="시작한 게임 열기"
    done={set?.completed ? {
      title: `${set.made}골 성공!`,
      text: `${set.made ? `${set.points ? `+${set.points}점 · ` : ""}+${set.gold}G 받았어요${!set.points && rulesAt(FREETHROW_RULES, set.slotStart).goalScore ? "\n(밤 11시 50분 이후 기록은 점수에 들어가지 않아요)" : ""}` : "이번엔 골이 없었어요."}\n${set.shots.length}구를 던졌어요`,
      marks: set.shots.length > 0 && <SetMarks results={set.shots.map(shot => shot.made)} label={`${set.shots.length}구 중 ${set.made}골`} />,
    } : undefined}
    starting={starting} onStart={() => void startSet()} onReload={() => void load()}
    onPractice={() => setPlaying({ mode: "practice", slot: official?.slot ?? freeThrowSlot(Date.now()) })}
    onResend={syncError && pending.current ? () => pending.current && void send(pending.current) : undefined}
    error={loadError} syncError={syncError} me={user.username} unit="골" hideBar={!!playing} sound={sound}
    records={official ? official.today.map(entry => ({ username: entry.username, when: clock(entry.slotStart), value: entry.made })) : loadError ? undefined : null}
    best="freethrow" guide={<><ol className="rule-list">
      <li>공을 누르고 아래로 살짝 당겨 준비해요. 위로 쓸어 올리다가 손을 떼면 슛!</li>
      <li>손을 떼기 직전에 빠를수록 세게 날아가요. 짧으면 더 빠르게, 길면 더 천천히.</li>
      <li>곧게 올리면 가운데로, 비스듬히 올리면 기울인 쪽으로 날아가요. 표시되는 세기와 방향을 보고 조절해 보세요.</li>
      <li>공을 잡고 5초가 지나면 골대가 좌우로 움직여요. 12초부터 더 넓게, 20초부터 더 빠르게 움직이다가 마지막 5초에는 속도가 바뀌어요.</li>
      <li>공이 날아가는 동안에도 골대는 움직여요. 이번 세트와 같은 움직임을 연습 모드에서 익혀 보세요.</li>
      <li>던진 공이 날아가는 동안 다음 공이 바로 손에 들어와요. 기다리지 말고 계속 던지세요!</li>
      <li>PC에서는 마우스로 공을 끌어서 똑같이 던져요.</li>
    </ol>
    <p className="rule-text">연습 모드는 횟수 제한도 보상도 없어요. 오늘은 한국 시간 {soloHoursText(official?.hours ?? SOLO_HOURS.freethrow)}에 새 세트가 열려요. 세트를 시작하면 그 시간의 기회를 쓴 거예요. 첫 공을 잡는 순간부터 {SECONDS}초 동안 던진 공이 모두 세어지고, 넣은 공 1개마다 {rewardText(FREETHROW_RULES.goalScore, FREETHROW_RULES.goalGold, "박수", " + ")}{FREETHROW_RULES.goalScore && !FREETHROW_RULES.goalGold ? "을" : "를"} 받아요(30골이면 {30 * FREETHROW_RULES.goalScore}점). 점수는 랭킹에도 들어가요. <strong>중간에 나가면 그 세트는 미완료로 끝나고</strong> 점수·골드를 받지 못해요. 늦게 시작했다면 시간이 끝난 뒤 {graceMs / 60_000}분 안에 마치면 돼요. 밤 11시 50분 이후 기록은 골드만 받고 점수에는 들어가지 않아요.</p></>}>
    {playing && <FreeThrowPlay key={playing.mode === "official" ? playing.set.id : "practice"} playing={playing} sound={sound}
      onFinish={(shots, made) => { if (playing.mode === "official") finished(playing.set.id, shots, made); }} onQuit={quit} />}
    {result && <ResultDialog title={`${result.made}골 성공!`} art="/freethrow/tile.webp"
      lines={<>
        <strong>{result.made ? `${result.points ? `+${result.points}점 · ` : ""}+${result.gold}G` : "이번엔 골이 없었어요"}</strong>
        <span>{result.made >= 15 ? "손끝이 살아 있어요. 오늘의 기록판을 확인해 보세요!" : result.made ? "다음 세트에서는 몇 골 더! 연습 모드로 감을 다듬어 보세요." : "내 손가락을 탓하지 말아주세요. 다음 세트에서 만회해요!"}</span>
      </>}
      status={result.status} message={result.message} onRetry={() => pending.current && void send(pending.current)}
      onClose={() => { setResult(null); setPlaying(null); }} />}
  </SetLobby>;
}

interface Stats { shots: number; made: number; streak: number; best: number }
/** The full-screen court. Practice shows running stats; an official set shows
 * the 30 seconds running out. The clock starts with the first ball picked up
 * and never pauses; balls already in the air when it ends still count. The
 * set's balls stay on the device until the last one lands, then the whole set
 * is handed over. */
function FreeThrowPlay({ playing, sound, onFinish, onQuit }: { playing: Playing; sound: GameSound; onFinish: (shots: FreeThrowShotInput[], made: number) => void; onQuit: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const controller = useRef<FreeThrowController | null>(null);
  const effectsRef = useRef<FreeThrowSound | null>(null);
  const callout = useRef<HTMLDivElement>(null);
  const shots = useRef<FreeThrowShotInput[]>([]);
  const finishRef = useRef(onFinish); finishRef.current = onFinish;
  /** performance.now() when the first ball was picked up. */
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const handed = useRef(false);
  const official = playing.mode === "official";
  const slot = official ? playing.set.slot : playing.slot;
  // A recovered start from before the upgrade still uses its original court.
  const movingHoop = !official || playing.set.engine > FREETHROW_RULES.fixedEngine;
  const [stage, setStage] = useState<HoopStage>(0);
  const [throwMode, setThrowMode] = useState<ThrowMode>("idle");
  const [stats, setStats] = useState<Stats>({ shots: 0, made: 0, streak: 0, best: 0 });
  const [last, setLast] = useState<{ result: ShotResult; streak: number } | null>(null);
  const [lastInput, setLastInput] = useState<ShotInput | null>(null);
  const [hint, setHint] = useState("");
  const [thrown, setThrown] = useState(0);
  const [seconds, setSeconds] = useState(SECONDS);
  const clockBar = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(!document.hidden);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const streak = useRef(0);

  useEffect(() => {
    const effects = createFreeThrowSound(sound.muted);
    effectsRef.current = effects; effects.activate();
    let runtime: FreeThrowController;
    try {
      runtime = new FreeThrowController(canvas.current!, effects, {
        onStart: setStartedAt,
        onStage: setStage,
        onMode: setThrowMode,
        onThrow: (input, t) => {
          if (official) shots.current.push({ power: input.power, aim: input.aim, t });
          setLastInput(input); setHint(""); setThrown(count => count + 1);
        },
        onCancel: () => setHint("공을 아래로 당겼다가 위로 빠르게 쓸어 올리며 놓아요."),
        onResult: result => {
          streak.current = result.made ? streak.current + 1 : 0;
          const current = streak.current;
          setStats(value => ({ shots: value.shots + 1, made: value.made + Number(result.made), streak: current, best: Math.max(value.best, current) }));
          setLast({ result, streak: current });
          if (result.made) effects.cheer(current); else if (result.kind !== "rim-out") effects.sad();
          if (!reduced()) anim(callout.current, [{ scale: ".7", opacity: 0 }, { scale: "1.06", opacity: 1, offset: .6 }, { scale: "1", opacity: 1 }], { dur: 320, ease: "spring" });
        },
      }, { slot, official, movingHoop });
    } catch (failure) {
      effects.dispose(); effectsRef.current = null;
      setError(failure instanceof Error ? failure.message : "코트를 표시하지 못했어요.");
      return;
    }
    controller.current = runtime;
    const visibility = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", visibility);
    return () => { runtime.destroy(); effects.dispose(); effectsRef.current = null; controller.current = null; document.removeEventListener("visibilitychange", visibility); };
  }, [official, slot, movingHoop]);
  // The clock: it runs on from the first ball whatever else happens on screen.
  useEffect(() => {
    if (!official || startedAt === null) return;
    let timer = 0;
    const tick = () => {
      const left = Math.max(0, durationMs - (performance.now() - startedAt));
      const next = Math.ceil(left / 1000);
      setSeconds(next);
      if (next) timer = window.setTimeout(tick, Math.max(1, left - (next - 1) * 1000));
    };
    const remaining = Math.max(0, durationMs - (performance.now() - startedAt));
    const bar = clockBar.current?.animate([{ transform: `scaleX(${remaining / durationMs})` }, { transform: "scaleX(0)" }], { duration: remaining, fill: "forwards" });
    tick();
    return () => { clearTimeout(timer); bar?.cancel(); };
  }, [official, startedAt]);
  const timeUp = official && seconds === 0;
  const throwable = visible && !confirming && !timeUp;
  useEffect(() => { controller.current?.setEnabled(throwable); }, [throwable]);
  // Time is up and the last ball has landed: hand the set over, once.
  const done = timeUp && stats.shots >= thrown;
  useEffect(() => {
    if (!done || handed.current) return;
    handed.current = true;
    finishRef.current(shots.current, stats.made);
  }, [done, stats.made]);

  function askQuit() {
    if (!official || done) { onQuit(); return; }
    setConfirming(true);
  }
  useEffect(() => { effectsRef.current?.setMuted(sound.muted); }, [sound.muted]);
  const copy = last ? shotCopy(last.result) : null;
  const tip = movingHoop && stage > 0 ? "공이 도착할 때 골대가 있을 곳을 미리 겨냥해 보세요."
    : official && startedAt === null ? `첫 공을 잡는 순간부터 ${SECONDS}초예요. 넣을 수 있는 만큼 계속 던지세요!`
    : "공을 잡고 아래로 살짝 당긴 뒤, 위로 쓸어 올리면서 손을 떼요.";
  const rate = stats.shots ? Math.round((stats.made / stats.shots) * 100) : 0;
  return <PlayShell label={official ? "자유투 공식 도전" : "자유투 연습"} theme={{ background: "#eee8fc", text: "#3a3340", tone: "light" }} onClose={askQuit}
    desktopHint="공을 드래그하다 놓기 직전의 속도로 슛의 세기를 조절해요."
    top={official ? <div className={`freethrow-clock${seconds <= 5 ? " is-ending" : ""}`} role="timer" aria-label={`남은 시간 ${seconds}초, ${stats.made}골`}>
        <span className="freethrow-clock-bar"><i ref={clockBar} /></span>
        <b className="freethrow-clock-time">{seconds}<span>초</span></b>
        <b className="freethrow-clock-goals">{stats.made}<span>골</span></b>
      </div>
      : <div className="freethrow-practice-stats" aria-label="연습 기록"><strong>연습</strong><span>성공 <b>{stats.made}/{stats.shots}</b></span><span>{rate}%</span><span>연속 <b>{stats.streak}</b></span></div>}
    right={<button type="button" className="play-icon-button" aria-pressed={!sound.muted} aria-label={sound.muted ? "소리 켜기" : "소리 끄기"} onClick={sound.toggle}><SoundIcon muted={sound.muted} /></button>}
    stage={{ width: STAGE.width, height: STAGE.height, content: <div className="freethrow-court" data-mode={throwMode} data-thrown={thrown} data-decided={stats.shots} data-stage={timeUp ? "end" : stage}>
      <canvas ref={canvas} width={STAGE.width} height={STAGE.height} role="img"
        aria-label={`${movingHoop ? "좌우로 움직이는" : "고정된"} 농구 골대와 손에 든 농구공. 공을 아래로 당겼다가 위로 쓸어 올리며 놓으면 슛이 나가요.`} />
      {!timeUp && <div className="freethrow-stage" role="status" aria-atomic="true">
        {movingHoop && <span aria-hidden="true">{HOOP_STAGES.map((label, i) => <i key={label} className={i <= stage ? "is-active" : ""} />)}</span>}
        {HOOP_STAGES[stage]}
      </div>}
      <div ref={callout} className={`freethrow-callout ${last?.result.made ? "is-made" : "is-miss"}`} aria-hidden={!copy}>
        {copy && <><strong>{copy.title}</strong>{last!.streak >= 2 && <em>{last!.streak}연속!</em>}</>}
      </div>
      {timeUp && <div className="freethrow-lock"><span>{done ? `시간 끝! ${stats.made}골` : "시간 끝! 마지막 공이 날아가는 중…"}</span></div>}
      {error && <p className="freethrow-play-error" role="alert">{error}</p>}
    </div> }}
    bottom={<>
      <p className="freethrow-status" role="status" aria-live="polite">{hint || copy?.detail || tip}</p>
      <div className="freethrow-readout" aria-label="방금 던진 슛">
        <div className="freethrow-meter"><small>세기</small><span className="freethrow-meter-bar"><i style={{ left: `${lastInput?.power ?? 0}%`, opacity: lastInput ? 1 : 0 }} /></span><b>{lastInput ? lastInput.power : "—"}</b></div>
        <div className="freethrow-aim"><small>방향</small><b>{lastInput ? aimLabel(lastInput.aim) : "—"}</b></div>
      </div>
    </>}>
    {confirming && <QuitDialog title="세트를 그만둘까요?" detail="지금 나가면 이번 세트는 미완료로 끝나요. 점수와 골드를 받지 못하고, 이번 시간에는 다시 시작할 수 없어요. 고민하는 동안에도 시간은 흘러요!"
      stay="계속 던지기" onStay={() => setConfirming(false)} onQuit={() => { setConfirming(false); onQuit(); }} />}
  </PlayShell>;
}
