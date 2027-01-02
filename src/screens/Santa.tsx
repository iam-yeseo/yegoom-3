import { SettingRow } from "../components/SettingSheet";
import { SoundIcon } from "../components/SoundIcon";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SANTA_RULES, santaHalf, santaPhase } from "../../shared/balance";
import { santaCourse, type DropResult, type SantaHouse } from "../../shared/santa-engine";
import type { LedgerEntry, SantaFinishInput, SantaFinishResponse, SantaRun, SantaRunInput, SantaState, SantaSummary, User } from "../../shared/types";
import { api, ApiFailure, refusedByServer } from "../api";
import { useOfficialStart } from "../official-start";
import { PlayProgress, PlayShell, QuitDialog, ResultDialog, type RecordStatus } from "../components/PlayShell";
import { useNavigationGuard } from "../useNavigationGuard";
import { SetLobby, SetMarks, setPhase } from "../arcade/lobby";
import { Toolbar, useDisplayNameLookup } from "../components/UI";
import { anim, reduced } from "../motion";
import { SantaController, type SantaMode } from "../santa/controller";
import { previewSantaEngine } from "../santa/preview";
import { STAGE } from "../santa/render";
import { useGameMusic, type GameSound } from "../audio/game-music";
import { createSantaSound, SANTA_MUSIC, SANTA_SOUND, type SantaSound } from "../santa/sound";
import { santaOpensAt, useSantaPhase } from "../santa/summary";
import { ChristmasRecap } from "../santa/Recap";
import "../santa/santa.css";

const { houses, hitScore, perfectBonus, clearGold, graceMs } = SANTA_RULES;
const HIT_LINES = [
  "아이가 깨지 않게 조용히 들어갔어요.",
  "굴뚝 안에서 '퉁' 소리가 났어요. 완벽해요.",
  "루돌프가 코를 두 번 깜빡였어요. 칭찬이래요.",
  "이 집 고양이만 봤어요. 비밀로 해 준대요.",
];
/** What the player reads after each house: what happened, then how to adjust. */
export function dropCopy(index: number, result: DropResult): { title: string; detail: string } {
  switch (result.kind) {
    case "in": return { title: index % 3 === 1 ? "굴뚝에 쏙!" : index % 3 === 2 ? "정확히 배달!" : "배달 성공!", detail: HIT_LINES[index % HIT_LINES.length]! };
    case "rim-early": return { title: "아깝다! 조금 빨랐어요", detail: "굴뚝 테두리에 걸렸어요. 아주 살짝만 늦게 던져 보세요." };
    case "rim-late": return { title: "아깝다! 조금 늦었어요", detail: "굴뚝 테두리에 걸렸어요. 아주 살짝만 일찍 던져 보세요." };
    case "early": return { title: "너무 빨랐어요", detail: "선물이 지붕에 먼저 도착했어요. 굴뚝이 더 다가올 때까지 기다려요." };
    case "late": return { title: "너무 늦었어요", detail: "굴뚝이 이미 지나갔어요. 조금 더 일찍 던져요." };
    case "pass": return { title: "그냥 지나쳤어요", detail: "이 집 아이는 내년을 기약해요…" };
  }
}
interface Source {
  load(): Promise<SantaState>;
  start(input: SantaRunInput): Promise<SantaState>;
  finish(input: SantaFinishInput): Promise<SantaFinishResponse>;
}
/** A finished run is kept on the device until the server has it, so a reload or
 * lost response re-sends it. Only a whole run is ever kept: leaving mid-run
 * keeps nothing, and that run ends unfinished. */
const pendingKey = (userId: string) => `yegoom3:santa:finish:${userId}`;
function readPending(userId: string): SantaFinishInput | null {
  try { const value = JSON.parse(localStorage.getItem(pendingKey(userId)) ?? "null"); return typeof value?.runId === "string" && Array.isArray(value.releases) ? value : null; } catch { return null; }
}
function writePending(userId: string, value: SantaFinishInput | null) {
  try { if (value) localStorage.setItem(pendingKey(userId), JSON.stringify(value)); else localStorage.removeItem(pendingKey(userId)); } catch { /* Memory still holds it. */ }
}
/** Answers that mean the run can never be recorded as sent; anything else is retried. */
const finalRefusal = (error: unknown) => error instanceof ApiFailure && refusedByServer(error, true) && (error.status === 400 || error.status === 403 || error.status === 404 || error.status === 409);
/** Points as the server will count them (hits before 23:50 of the run's day). */
const pointsOf = (hits: number) => hits * hitScore + (hits === houses ? perfectBonus : 0);
interface Result { runId: string; hits: number; points: number; status: RecordStatus; message: string }

export function Santa({ user, onBack, demo = false, transact, onSummary, onPreviewChange, onRevealed }: {
  user: User; onBack: () => void; demo?: boolean;
  /** Runs a write and refreshes balances afterwards (signed in only). */
  transact?: <T>(action: () => Promise<T>) => Promise<T>;
  onSummary?: (summary: SantaSummary) => void;
  onPreviewChange?: (summary: SantaSummary, gold: number, score: number, ledger: LedgerEntry[]) => void;
  /** A recorded reward is now visible: refresh balances (signed in only). */
  onRevealed?: () => void;
}) {
  const [state, setState] = useState<SantaState | null>(null);
  const phase = useSantaPhase(state?.serverNow);
  const [loadError, setLoadError] = useState("");
  const opening = useOfficialStart("santa", user.id, SANTA_RULES.engine, demo);
  const retrying = opening.canRetry(state);
  const [starting, setStarting] = useState(false);
  /** The run being played right now, held only in memory. */
  const [playing, setPlaying] = useState<{ run: SantaRun; course: SantaHouse[] } | null>(null);
  const sound = useGameMusic(SANTA_SOUND, SANTA_MUSIC);
  const [result, setResult] = useState<Result | null>(null);
  const [syncError, setSyncError] = useState("");
  const [visible, setVisible] = useState(!document.hidden);
  const pending = useRef<SantaFinishInput | null>(null);
  const admin = user.role === "admin";
  const name = useDisplayNameLookup();

  const props = useRef({ transact, onSummary, onPreviewChange, onRevealed });
  props.current = { transact, onSummary, onPreviewChange, onRevealed };
  const notify = useCallback((next: SantaState) => {
    const summary: SantaSummary = { open: next.open, available: next.available, played: next.played, completed: next.completed, hits: next.hits,
      nextSlotAt: next.nextSlotAt, endsAt: next.endsAt, serverNow: next.serverNow, isAdmin: next.isAdmin };
    if (demo) { const engine = previewSantaEngine(user.username, admin); props.current.onPreviewChange?.(summary, engine.gold, engine.score, [...engine.ledger]); }
    else props.current.onSummary?.(summary);
  }, [demo, user.username, admin]);
  const source = useMemo<Source>(() => {
    if (demo) {
      const engine = previewSantaEngine(user.username, admin);
      return { load: () => engine.load(), start: input => engine.start(input), finish: input => engine.finish(input) };
    }
    const write = <T,>(action: () => Promise<T>) => (props.current.transact ?? (next => next()))(action) as Promise<T>;
    return { load: () => api.santa(user.id), start: input => write(() => api.startSantaRun(input)), finish: input => write(() => api.finishSantaRun(input, user.id)) };
  }, [demo, user.username, user.id, admin]);
  const sourceRef = useRef(source); sourceRef.current = source;
  const apply = useCallback((next: SantaState) => { setState(next); notify(next); }, [notify]);

  const send = useCallback(async (input: SantaFinishInput) => {
    pending.current = input; writePending(user.id, input);
    setSyncError("");
    setResult(current => current && current.runId === input.runId ? { ...current, status: "saving" } : current);
    try {
      const response = await sourceRef.current.finish(input);
      pending.current = null; writePending(user.id, null);
      apply(response);
      setResult(current => current && current.runId === input.runId ? { ...current, points: response.run.points, status: "saved" } : current);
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
        setSyncError("배달 기록을 보내지 못했어요. 다시 보내기를 눌러 주세요.");
      }
    }
  }, [user.id, apply, demo]);
  const load = useCallback(async () => {
    if (pending.current && phase !== "recap" && phase !== "ended") return;
    try {
      const next = await sourceRef.current.load();
      apply(next); setLoadError("");
      // A run finished just before a reload is sent before anything else.
      const saved = readPending(user.id);
      if (saved && next.current && saved.runId === next.current.id && !next.current.completed && !next.current.finished) void send(saved);
      else if (saved) writePending(user.id, null);
    } catch (failure) {
      if (failure instanceof ApiFailure && [401, 403, 409].includes(failure.status)) setState(null);
      setLoadError(failure instanceof Error ? failure.message : "배달 기록을 불러오지 못했어요.");
    }
  }, [apply, send, user.id, phase]);

  useEffect(() => {
    const visibility = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", visibility);
    return () => document.removeEventListener("visibilitychange", visibility);
  }, []);
  // Reload on entry, return, slot changes and the three seasonal boundaries.
  useEffect(() => { if (visible && !playing) void load(); }, [visible, load, playing]);
  useEffect(() => {
    if (!state || playing || !state.open) return;
    const wait = state.nextSlotAt - state.serverNow;
    if (!(wait > 0) || wait > 13 * 3_600_000) return;
    const timer = window.setTimeout(() => { if (!document.hidden) void load(); }, wait + 1000);
    return () => clearTimeout(timer);
  }, [state, load, playing]);

  async function start() {
    if (starting || !state) return;
    setStarting(true); setLoadError(""); setSyncError("");
    try {
      const next = await opening.confirm(state, source.start);
      if (!next) return;
      apply(next);
      const run = next.current;
      setPlaying({ run, course: santaCourse(run.slot, houses) });
    } catch (failure) {
      setLoadError(failure instanceof Error ? failure.message : "시작을 확인하지 못했어요. 다시 확인해 주세요.");
      if (refusedByServer(failure)) void load();
    } finally { setStarting(false); }
  }
  function finished(runId: string, releases: number[], hits: number) {
    setResult({ runId, hits, points: pointsOf(hits), status: "saving", message: "" });
    void send({ runId, releases });
  }
  function quit() { setPlaying(null); void load(); }

  const run = state?.current ?? null;
  if (state && !playing && (phase === "ended" || phase === "recap")) {
    return <section className="page" data-tone="peach">
      <Toolbar title="나의 크리스마스 결산" onBack={onBack} />
      <div className="page-body">{phase === "ended" || admin
        ? <p className="card tab-card santa-wait">{admin ? "산타 결산은 참여자 본인만 볼 수 있어요." : "올해의 결산 공개가 끝났어요. 내년 크리스마스에 만나요!"}</p>
        : state.recap ? <ChristmasRecap recap={state.recap} name={name(user.username, user.displayName)} />
        : <div className="card tab-card santa-wait" role="status">{loadError || "마지막 배달을 정리하고 있어요…"}
          {(loadError || santaPhase(state.serverNow) === "recap") && <button type="button" className="small-button" onClick={() => void load()}>다시 불러오기</button>}
        </div>}
        <section className="card setting-list">
          <SettingRow label="소리" value={sound.muted ? "꺼짐" : "켜짐"} onClick={sound.toggle} />
        </section>
      </div>
    </section>;
  }
  const settling = phase === "settling";
  const lobby = setPhase({ state, admin, retrying, pending: !!pending.current || !!playing, error: loadError });
  const last = !!state && state.nextSlotAt >= state.endsAt;
  const closed = !state ? undefined
    : settling ? { title: "마지막 썰매가 돌아오고 있어요", text: "올해의 마지막 썰매가 출발했어요. 12월 26일 0시 10분부터 3일간 나의 크리스마스 결산을 볼 수 있어요." }
    : !state.open ? { title: "올해 배달은 끝났어요", text: "산타는 내년 크리스마스에 다시 출발해요!" }
    : last && !state.available ? { title: "올해 배달은 모두 끝났어요", text: "마지막 굴뚝까지 수고했어요. 메리 크리스마스!" } : undefined;
  return <SetLobby title="산타 선물 배달" tone="peach" gold={user.gold} onBack={onBack} noun="배달"
    art={run?.completed ? run.hits >= houses / 2 ? "/santa/result.webp" : "/santa/oops.webp" : "/santa/tile.webp"}
    phase={lobby} slot={state ? santaHalf((retrying || lobby === "sending") && run ? run.slot : state.slot) : ""} next={state && !last ? santaOpensAt(state.nextSlotAt) : null} closed={closed}
    about={"굴뚝을 잘 맞춰\n선물을 떨어뜨려요"} openChip={["peach", "12월 25일까지"]}
    facts={[["굴뚝 1곳", `${hitScore}점`], ["모두 성공", `+${perfectBonus}점`], ["완료", `${clearGold}G`]]}
    startNote={state ? `출발하면 ${santaHalf(state.slot)} 기회를 써요. 끝까지 배달해야 기록돼요.` : ""} startLabel="산타 출발!" busyLabel="썰매 준비 중…" recoverLabel="시작한 게임 열기"
    done={run?.completed ? {
      title: run.hits === houses ? "완벽한 배달!" : `${run.hits}곳 배달 성공`,
      text: `${run.points ? `+${run.points}점 · ` : ""}+${run.gold}G 받았어요`,
      marks: <SetMarks results={run.drops.map(entry => entry.hit)} label={`${houses}곳 중 ${run.hits}곳 성공`} />,
    } : undefined}
    starting={starting} onStart={() => void start()} onReload={() => void load()}
    onResend={syncError && pending.current ? () => pending.current && void send(pending.current) : undefined}
    error={loadError} syncError={syncError} me={user.username} unit="곳" hideBar={!!playing} sound={sound}
    records={state ? state.open ? state.today.map(entry => ({ username: entry.username, when: santaHalf(entry.slot), value: entry.hits })) : undefined : loadError ? undefined : null}
    guide={<><ol className="rule-list">
      <li>[산타 출발!]을 누르면 화면 전체에서 썰매가 집 {houses}곳 위를 차례로 날아가요.</li>
      <li>굴뚝이 다가올 때 아래 [선물 던지기]를 누르면 선물이 떨어져요. 하늘을 눌러도, PC에서는 스페이스 바를 눌러도 돼요.</li>
      <li>선물은 썰매와 같은 속도로 앞으로 가면서 떨어져요. 굴뚝 바로 위가 아니라 조금 앞에서 던져야 해요.</li>
      <li>굴뚝 높이가 집마다 달라요. 높은 굴뚝은 금방 닿으니 늦게, 낮은 굴뚝은 오래 떨어지니 일찍 던져요.</li>
      <li>집마다 선물은 한 번만 던질 수 있어요. 뒤로 갈수록 썰매가 조금씩 빨라져요.</li>
    </ol>
    <p className="rule-text">연습 모드는 없어요. 한국 시간 오전(0~12시)과 오후(12~24시)에 한 번씩 배달할 수 있어요. 출발하면 그 시간의 기회를 쓴 거예요. 10곳을 다 돌면 한 번에 기록돼요. 굴뚝에 들어간 선물 1개마다 {hitScore}점, {houses}곳 모두 성공하면 보너스 {perfectBonus}점을 받고 랭킹 점수에 들어가요. 성공 수와 상관없이 끝까지 배달하면 {clearGold}G를 받아요. <strong>중간에 나가면 그 배달은 미완료로 끝나고</strong> 점수·골드를 받지 못해요. 다른 앱을 잠깐 봤다 오는 건 괜찮아요(그 집부터 다시 출발해요). 늦게 출발했다면 시간이 끝난 뒤 {graceMs / 60_000}분 안에 마치면 돼요. 밤 11시 50분 이후 기록은 점수에 들어가지 않아요. 이벤트는 12월 25일까지예요.</p></>}>
    {playing && <SantaPlay key={playing.run.id} course={playing.course} sound={sound}
      onFinish={(releases, hits) => finished(playing.run.id, releases, hits)} onQuit={quit} />}
    {result && <ResultDialog title={result.hits === houses ? "완벽한 배달!" : `${result.hits}곳 배달 성공!`}
      art={result.hits >= houses / 2 ? "/santa/result.webp" : "/santa/oops.webp"}
      lines={<>
        <strong>{result.points ? `+${result.points}점 · ` : ""}+{clearGold}G</strong>
        <span>{result.hits === houses ? `${houses}곳 모두 성공해서 보너스 ${perfectBonus}점까지! 루돌프가 코로 박수를 쳐요.` : result.hits ? "수고했어요, 산타! 굴뚝을 놓친 집은 다음 배달에 챙겨요." : "선물은 마음이 중요한 거래요. 완료 골드는 챙겼어요!"}</span>
      </>}
      status={result.status} message={result.message} onRetry={() => pending.current && void send(pending.current)}
      onClose={() => { setResult(null); setPlaying(null); }} />}
  </SetLobby>;
}

/** The full-screen run: the sky, a progress bar on top and the throw button below.
 * Outcomes stay on the device until the last house; then the whole run is handed over. */
function SantaPlay({ course, sound, onFinish, onQuit }: { course: SantaHouse[]; sound: GameSound; onFinish: (releases: number[], hits: number) => void; onQuit: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const controller = useRef<SantaController | null>(null);
  const effectsRef = useRef<SantaSound | null>(null);
  const callout = useRef<HTMLDivElement>(null);
  const releases = useRef<number[]>([]);
  const marksRef = useRef<(boolean | null)[]>([]);
  const finishRef = useRef(onFinish); finishRef.current = onFinish;
  const [mode, setMode] = useState<SantaMode>("idle");
  const [index, setIndex] = useState(0);
  const [throwable, setThrowable] = useState(false);
  const [marks, setMarks] = useState<(boolean | null)[]>([]);
  const [last, setLast] = useState<{ index: number; result: DropResult } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const confirmingRef = useRef(confirming); confirmingRef.current = confirming;

  useEffect(() => {
    const effects = createSantaSound(sound.muted);
    effectsRef.current = effects; effects.activate();
    let runtime: SantaController;
    try {
      runtime = new SantaController(canvas.current!, effects, {
        onState: next => { setMode(next.mode); setIndex(next.index); setThrowable(next.throwable); },
        canContinue: () => true,
        onDrop: (house, release) => { releases.current[house] = release; },
        onResult: (house, result) => {
          const next = [...marksRef.current]; next[house] = result.hit;
          marksRef.current = next; setMarks(next);
          setLast({ index: house, result });
          if (!reduced()) anim(callout.current, [{ scale: ".7", opacity: 0 }, { scale: "1.06", opacity: 1, offset: .6 }, { scale: "1", opacity: 1 }], { dur: 320, ease: "spring" });
        },
        onFinish: () => {
          const hits = marksRef.current.filter(Boolean).length;
          effects.finish(hits === houses);
          finishRef.current(Array.from({ length: houses }, (_, i) => releases.current[i] ?? -1), hits);
        },
      });
    } catch (failure) {
      effects.dispose(); effectsRef.current = null;
      setError(failure instanceof Error ? failure.message : "하늘을 표시하지 못했어요.");
      return;
    }
    controller.current = runtime;
    runtime.run(course, 0);
    // Another app for a moment: freeze, then start that house over.
    const visibility = () => { if (document.hidden) runtime.pause(); else if (!confirmingRef.current) runtime.resume(); };
    document.addEventListener("visibilitychange", visibility);
    const key = (event: KeyboardEvent) => {
      if (event.repeat || (event.code !== "Space" && event.key !== "Enter") || runtime.current !== "flying") return;
      event.preventDefault();
      runtime.throwGift(event.timeStamp);
    };
    window.addEventListener("keydown", key);
    return () => { runtime.destroy(); effects.dispose(); effectsRef.current = null; controller.current = null; document.removeEventListener("visibilitychange", visibility); window.removeEventListener("keydown", key); };
  }, [course]);
  function askQuit() {
    if (controller.current?.current === "done") { onQuit(); return; }
    controller.current?.pause(); setConfirming(true);
  }
  function stay() { setConfirming(false); controller.current?.resume(); }
  // A sky that never appeared leaves nothing to keep.
  useNavigationGuard(mode !== "done" && !error, () => { if (confirming) stay(); else askQuit(); });
  useEffect(() => { effectsRef.current?.setMuted(sound.muted); }, [sound.muted]);
  const copy = last ? dropCopy(last.index, last.result) : null;
  const running = mode === "countdown" || mode === "flying" || mode === "waiting";
  return <PlayShell label="산타 선물 배달" theme={{ background: "linear-gradient(180deg, #1c2150 0%, #3c3772 60%, #6b5c9a 100%)" }} onClose={askQuit}
    desktopHint={<>굴뚝이 가까워지면 <kbd>Space</kbd> 또는 <kbd>Enter</kbd>를 눌러 선물을 던져요.</>}
    top={<PlayProgress marks={marks} total={houses} current={running ? index : null} label="배달한 집" />}
    right={<button type="button" className="play-icon-button" aria-pressed={!sound.muted} aria-label={sound.muted ? "소리 켜기" : "소리 끄기"} onClick={sound.toggle}>
      <SoundIcon muted={sound.muted} />
    </button>}
    stage={{ width: STAGE.width, height: STAGE.height, content: <>
      <canvas ref={canvas} width={STAGE.width} height={STAGE.height} role="img" className="santa-canvas"
        aria-label="밤하늘을 나는 산타 썰매와 아래를 지나가는 집. 굴뚝이 다가올 때 선물 던지기를 누르면 선물이 떨어져요." />
      {mode === "countdown" && <div className="santa-banner" aria-live="polite"><strong>{index ? "다시 출발!" : "산타 출발!"}</strong></div>}
      <div ref={callout} className={`santa-callout ${last?.result.hit ? "is-hit" : "is-miss"}`} aria-hidden={!copy || mode === "countdown"}>
        {copy && mode !== "countdown" && <><strong>{copy.title}</strong><small>{copy.detail}</small></>}
      </div>
      {error && <p className="santa-play-error" role="alert">{error}</p>}
    </> }}
    bottom={<button type="button" className="primary-button santa-throw" disabled={!throwable}
      onPointerDown={event => { if (event.button === 0 && controller.current?.throwGift(event.timeStamp)) event.preventDefault(); }}>
      🎁 선물 던지기
    </button>}>
    {confirming && <QuitDialog title="배달을 그만둘까요?" detail="지금 나가면 이번 배달은 미완료로 끝나요. 점수와 골드를 받지 못하고, 이번 시간에는 다시 출발할 수 없어요."
      stay="계속 배달하기" onStay={stay} onQuit={() => { setConfirming(false); onQuit(); }} />}
  </PlayShell>;
}
