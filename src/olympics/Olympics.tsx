import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { judgeOlympic, olympicSeed, practiceSeed, type OlympicDetail } from "../../shared/olympics/judge";
import { cleanGolf } from "../../shared/olympics/golf";
import { HALF_NAME, OLYMPICS, RESUMABLE, SPORT_NAME, olympicMoment, type OlympicHalf, type OlympicSport } from "../../shared/olympics/rules";
import { halfSport, nothingPlayed, resultText } from "../../shared/olympics/text";
import type { OlympicAttempt, OlympicDayResult, OlympicsState, OlympicsSummary } from "../../shared/olympics/types";
import type { User } from "../../shared/types";
import { ApiFailure, refusedByServer } from "../api";
import { useGameMusic, type GameSound } from "../audio/game-music";
import { Toolbar } from "../components/UI";
import { LaunchDialog } from "../launch-gift";
import { toast } from "../motion";
import { keptGames, keptStart, localOlympics, serverOlympics, type KeptGame, type OlympicsClient } from "./client";
import { olympicsPage, sportPath } from "./path";
import { ArcheryPlay } from "./play/ArcheryPlay";
import { BowlingPlay } from "./play/BowlingPlay";
import { CurlingPlay } from "./play/CurlingPlay";
import { FreeThrowPlay } from "./play/FreeThrowPlay";
import { GolfPlay } from "./play/GolfPlay";
import { PenaltyPlay } from "./play/PenaltyPlay";
import { SportTile, type OlympicPlayProps } from "./play/shell";
import { prepareShooting, ShootingPlay, type ReadyRange } from "./play/ShootingPlay";
import { SprintPlay } from "./play/SprintPlay";
import { PREVIEW_SCENES, previewOlympics } from "./preview";
import { DayPage, FinalPage, MedalsPage, SportResultPage } from "./results";
import { MainPage, RulesPage, SportPage } from "./screens";
import { MAIN_MUSIC, OLYMPIC_SOUND, SPORT_MUSIC } from "./sound";
import { LIVE_MS } from "./unsent";
import "../home.css";
import "../arcade/lobby.css";
import "./olympics.css";

type Transact = <T>(action: () => Promise<T>) => Promise<T>;
type Playing = { sport: OlympicSport; half: OlympicHalf; key: string; seedOf(round: number): number; begun: readonly unknown[]; attempt: OlympicAttempt | null; training?: boolean; shooting?: ReadyRange };
type SendStatus = "saving" | "saved" | "retry" | "refused";
interface Result { attemptId: string; sport: OlympicSport; half: OlympicHalf; detail: OlympicDetail; ranked: boolean; status: SendStatus; message: string }

/** Answers that mean this record can never be taken as sent; anything else is tried again. */
const finalRefusal = (error: unknown) => refusedByServer(error, true) && error instanceof ApiFailure && [400, 403, 404, 409].includes(error.status);
const messageOf = (error: unknown, fallback: string) => (error instanceof Error && error.message ? error.message : fallback);
/** How often the tab that plays says so, for the others (client.ts). */
const ALIVE_MS = 8_000;

/** 제1회 예굼 올림픽: every screen under /olympics, and the game over them. */
export function Olympics({ user, path, demo, paused, go, onLeave, transact, onSummary, onSettled }: {
  user: User; path: string; demo: boolean;
  /** Switched off by the operator: results stay, new games wait. */
  paused: boolean;
  go: (path: string) => void; onLeave: () => void;
  transact: Transact;
  onSummary: (summary: OlympicsSummary) => void;
  /** Medals were given since the last look: refresh the balance. */
  onSettled: () => void;
}) {
  const me = user.id, admin = user.role === "admin", page = olympicsPage(path);
  const props = useRef({ transact, onSummary, onSettled, path });
  props.current = { transact, onSummary, onSettled, path };
  const engine = useMemo(() => (demo ? previewOlympics(me, admin) : null), [demo, me, admin]);
  const client = useMemo<OlympicsClient>(() => (engine ? localOlympics(engine) : serverOlympics(me, action => props.current.transact(action))), [engine, me]);
  const kept = useMemo(() => keptGames(me, demo), [me, demo]), starts = useMemo(() => keptStart(me, demo), [me, demo]);

  const [state, setState] = useState<OlympicsState | null>(null);
  const [loadError, setLoadError] = useState("");
  const [days, setDays] = useState<Record<string, OlympicDayResult>>({});
  const [dayError, setDayError] = useState("");
  const [playing, setPlaying] = useState<Playing | null>(null);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState("");
  const [rangeAction, setRangeAction] = useState<"practice" | "official" | null>(null);
  const preparing = useRef<AbortController | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [unsent, setUnsent] = useState<KeptGame[]>(() => kept.all().filter(game => !game.live));
  const [sendError, setSendError] = useState("");
  const [, tick] = useState(0);
  const current = useRef<OlympicsState | null>(null), game = useRef<Playing | null>(null), finished = useRef(new Set<string>()), sending = useRef(new Set<string>());
  const offset = useRef(0), alive = useRef(true), later = useRef(0);
  game.current = playing;
  const now = () => (engine ? engine.now() : Date.now() + offset.current);
  const recoverable = useCallback((sport: OlympicSport) => starts.read(sport)?.requestId ?? null, [starts]);
  const sound = useGameMusic(OLYMPIC_SOUND, playing ? SPORT_MUSIC[playing.sport] : MAIN_MUSIC);
  const showUnsent = useCallback(() => setUnsent(kept.all().filter(entry => !entry.live)), [kept]);

  const apply = useCallback((next: OlympicsState) => {
    const before = current.current;
    // Answers can overtake one another: the newest one stands.
    if (before && next.serverNow < before.serverNow) return;
    offset.current = next.serverNow - Date.now();
    current.current = next;
    if (!alive.current) return;
    setState(next); setLoadError("");
    const { phase, date, day, half, changesAt, serverNow, isAdmin, left, tonight, champions } = next;
    props.current.onSummary({ phase, date, day, half, changesAt, serverNow, isAdmin, left, tonight, champions });
    if (before && next.settled.length > before.settled.length) props.current.onSettled();
  }, []);

  /** Sends one finished game. It stays on the device until the server has it. */
  const send = useCallback(async (entry: Omit<KeptGame, "tab" | "at" | "live">) => {
    if (sending.current.has(entry.attemptId)) return;
    sending.current.add(entry.attemptId);
    kept.keep({ ...entry, live: false }); showUnsent(); setSendError("");
    const mark = (status: SendStatus, message = "") => setResult(shown => (shown?.attemptId === entry.attemptId ? { ...shown, status, message } : shown));
    mark("saving");
    try {
      const response = await client.finish(entry.attemptId, entry.inputs);
      kept.drop(entry.attemptId); apply(response.state); mark("saved");
      if (!finished.current.has(entry.attemptId)) {
        const detail = response.attempt.detail;
        const ranked = detail && !nothingPlayed(detail) && (detail.sport !== "sprint" || detail.cs !== null);
        toast(`${halfSport(entry.half, entry.sport)} ${ranked ? "기록을 남겼어요." : "기록이 없어요."}`);
      }
    } catch (failure) {
      if (finalRefusal(failure)) {
        const message = messageOf(failure, "기록하지 못했어요.");
        kept.drop(entry.attemptId); mark("refused", message);
        if (!finished.current.has(entry.attemptId)) toast(message, { wrap: true });
        void client.state().then(apply).catch(() => {});
      } else { mark("retry"); setSendError(messageOf(failure, "기록을 보내지 못했어요.")); }
    } finally { sending.current.delete(entry.attemptId); showUnsent(); }
  }, [client, kept, apply, showUnsent]);

  const reload = useRef<() => unknown>(() => {});
  /** Games this device still holds: finished ones are sent, a game that cannot
   * wait is recorded as far as it got, and one that can is brought up to date. */
  const flush = useCallback(async (next: OlympicsState) => {
    clearTimeout(later.current);
    for (const entry of kept.all()) {
      if (game.current?.attempt?.id === entry.attemptId) continue;
      // Another tab, or this app just before it was closed: it is clear once the entry goes quiet.
      if (kept.playedElsewhere(entry)) { clearTimeout(later.current); if (alive.current) later.current = window.setTimeout(() => void reload.current(), LIVE_MS + 1_000); continue; }
      const mine = next.mine.find(row => row.id === entry.attemptId);
      if (mine?.finished) { kept.drop(entry.attemptId); continue; }
      const judged = judgeOlympic(entry.sport, entry.inputs, olympicSeed(entry.sport, entry.date, entry.half, entry.attemptId));
      if (RESUMABLE[entry.sport] && (typeof judged === "string" || !judged.complete)) {
        if (!mine || next.half !== entry.half) kept.drop(entry.attemptId);
        else if (typeof judged !== "string" && entry.inputs.length > mine.inputs.length) void client.save(entry.attemptId, entry.inputs).catch(() => {});
        continue;
      }
      await send(entry);
    }
    // Every shot is with the server, but the word that it was the last one never came.
    for (const row of next.mine) {
      if (row.finished || !RESUMABLE[row.sport] || kept.of(row.id) || game.current?.attempt?.id === row.id) continue;
      const judged = judgeOlympic(row.sport, row.inputs, olympicSeed(row.sport, row.date, row.half, row.id));
      if (typeof judged !== "string" && judged.complete) await send({ attemptId: row.id, sport: row.sport, half: row.half, date: row.date, inputs: [...row.inputs] });
    }
    showUnsent();
  }, [client, kept, send, showUnsent]);
  const load = useCallback(async () => {
    try { const next = await client.state(); apply(next); if (!game.current?.attempt) await flush(current.current ?? next); }
    catch (failure) { setLoadError(messageOf(failure, "올림픽 기록을 불러오지 못했어요.")); }
  }, [client, apply, flush]);
  reload.current = () => (game.current?.attempt ? undefined : load());

  useEffect(() => { alive.current = true; return () => { alive.current = false; clearTimeout(later.current); }; }, []);
  // At entry, on coming back, and as the session changes. No polling.
  useEffect(() => {
    void load();
    const seen = () => { if (!document.hidden && !game.current?.attempt) void load(); };
    document.addEventListener("visibilitychange", seen); window.addEventListener("online", seen);
    return () => { document.removeEventListener("visibilitychange", seen); window.removeEventListener("online", seen); };
  }, [load]);
  const changesAt = state?.changesAt ?? null, official = !!playing?.attempt;
  useEffect(() => {
    if (changesAt === null || official) return;
    const timer = window.setTimeout(() => { if (!document.hidden) void load(); }, Math.min(2_147_483_647, Math.max(0, changesAt - now()) + 1_000));
    return () => clearTimeout(timer);
  }, [changesAt, official, load, state]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const timer = window.setInterval(() => { if (!document.hidden) tick(value => value + 1); }, 15_000); return () => clearInterval(timer); }, []);

  const date = page.page === "day" ? page.date : null;
  const loadDay = useCallback(async (wanted: string) => {
    setDayError("");
    try { const answer = await client.day(wanted); setDays(all => ({ ...all, [wanted]: answer })); }
    catch (failure) { setDayError(messageOf(failure, "이날 결과를 불러오지 못했어요.")); }
  }, [client]);
  useEffect(() => { if (date && !days[date]) void loadDay(date); }, [date, loadDay]); // eslint-disable-line react-hooks/exhaustive-deps

  const inputsOf = useCallback((attempt: OlympicAttempt) => {
    const local = kept.of(attempt.id)?.inputs ?? [];
    if (attempt.sport === "golf" && typeof cleanGolf(local) === "string") return attempt.inputs;
    return local.length > attempt.inputs.length ? local : attempt.inputs;
  }, [kept]);
  useEffect(() => {
    setStartError(""); setRangeAction(null);
    return () => preparing.current?.abort();
  }, [path]);
  useEffect(() => () => playing?.shooting?.scene.dispose(), [playing]);

  function open(attempt: OlympicAttempt, shooting?: ReadyRange) {
    const begun = inputsOf(attempt), seed = olympicSeed(attempt.sport, attempt.date, attempt.half, attempt.id);
    kept.keep({ attemptId: attempt.id, sport: attempt.sport, half: attempt.half, date: attempt.date, inputs: [...begun], live: true });
    // At once, not with the next render: a refresh that lands now must not take the game for one left behind.
    game.current = { sport: attempt.sport, half: attempt.half, key: attempt.id, seedOf: () => seed, begun, attempt, shooting };
    setPlaying(game.current);
  }
  async function start(sport: OlympicSport, attempt: OlympicAttempt | null | "practice") {
    if (starting || preparing.current || !state || (attempt !== "practice" && admin)) return;
    setStartError(""); setStarting(true);
    let shooting: ReadyRange | undefined;
    try {
      if (sport === "shooting") {
        const controller = new AbortController();
        preparing.current = controller;
        setRangeAction(attempt === "practice" ? "practice" : "official");
        const timeout = window.setTimeout(() => controller.abort(), 30_000);
        try {
          shooting = await prepareShooting(controller.signal);
          if (controller.signal.aborted || !alive.current || props.current.path !== sportPath(sport)) return;
          setRangeAction(null);
          if (document.hidden) return;
        } catch {
          if (alive.current && props.current.path === sportPath(sport)) {
            setStartError(attempt === "practice" || starts.read(sport)
              ? "사격장을 열지 못했어요. 다시 시도해 주세요."
              : "사격장을 열지 못했어요. 아직 기회가 남아 있어요.");
          }
          return;
        } finally {
          clearTimeout(timeout);
          preparing.current = null;
        }
      }
      if (attempt === "practice") {
        const seeds: number[] = [];
        game.current = { sport, half: state.half ?? "pm", key: `practice-${Date.now()}`, seedOf: round => (seeds[round] ??= practiceSeed(sport, round)), begun: [], attempt: null, training: state.phase === "before", shooting };
        setPlaying(game.current);
        return;
      }
      if (!state.date || !state.half) return;
      if (attempt) { open(attempt, shooting); return; }
      // Only remember a request once the range is playable. A lost reply reuses the very same id.
      const known = starts.read(sport), request = known && known.date === state.date && known.half === state.half ? known : { requestId: crypto.randomUUID(), date: state.date, half: state.half };
      starts.keep(sport, request);
      const ask = () => client.start({ sport, requestId: request.requestId, expectedUserId: me, expectedEngine: OLYMPICS.engine, date: request.date, half: request.half });
      const response = await ask().catch(failure => { if (refusedByServer(failure)) throw failure; return ask(); });
      apply(response.state);
      if (response.attempt.finished) { starts.drop(sport); void load(); }
      else if (alive.current && props.current.path === sportPath(sport)) {
        // The device can discard a WebGL context while the start is in flight.
        // Keep the request id so reopening the range returns the same attempt.
        if (shooting && (!shooting.scene.available || document.hidden)) {
          setRangeAction("official");
          setStartError("사격장이 닫혔어요. 같은 경기를 다시 열 수 있어요.");
          return;
        }
        starts.drop(sport); open(response.attempt, shooting);
      }
      // Walked away before the answer: the same request opens this very game when they come back.
    } catch (failure) {
      if (alive.current && props.current.path === sportPath(sport)) setStartError(messageOf(failure, "시작을 확인하지 못했어요. 다시 눌러 주세요."));
      if (refusedByServer(failure)) { starts.drop(sport); void load(); }
    } finally {
      if (shooting && game.current?.shooting !== shooting) shooting.scene.dispose();
      setStarting(false);
    }
  }
  const record = (inputs: readonly unknown[], live: boolean) => {
    const attempt = game.current!.attempt!;
    kept.keep({ attemptId: attempt.id, sport: attempt.sport, half: attempt.half, date: attempt.date, inputs: [...inputs], live });
    return attempt;
  };
  function progress(inputs: readonly unknown[], provisional = false) {
    if (!game.current?.attempt || finished.current.has(game.current.attempt.id)) return;
    const attempt = record(inputs, true);
    if (RESUMABLE[attempt.sport] && !provisional) void client.save(attempt.id, inputs).catch(() => { /* The device has it, and the end of the game carries it all. */ });
  }
  function finish(inputs: readonly unknown[]) {
    const attempt = game.current?.attempt;
    if (!attempt || finished.current.has(attempt.id)) return;
    finished.current.add(attempt.id);
    const judged = judgeOlympic(attempt.sport, inputs, olympicSeed(attempt.sport, attempt.date, attempt.half, attempt.id));
    if (typeof judged !== "string") setResult({ attemptId: attempt.id, sport: attempt.sport, half: attempt.half, detail: judged.detail, ranked: judged.rank !== null, status: "saving", message: "" });
    void send({ attemptId: attempt.id, sport: attempt.sport, half: attempt.half, date: attempt.date, inputs: [...inputs] });
  }
  function quit() {
    if (result) return;
    game.current = null;
    setPlaying(null); void load();
  }
  // The tab that plays says so, so that another one does not close the game.
  const liveId = playing?.attempt?.id;
  useEffect(() => {
    if (!liveId) return;
    const timer = window.setInterval(() => { const entry = kept.of(liveId); if (entry?.live) kept.keep(entry); }, ALIVE_MS);
    return () => clearInterval(timer);
  }, [liveId, kept]);
  /** Recovery if the game is unmounted outside normal navigation (e.g. a session change). */
  const leave = useRef<() => void>(() => {});
  leave.current = () => {
    const left = game.current;
    if (!left) return;
    const entry = left.attempt && !finished.current.has(left.attempt.id) ? kept.of(left.attempt.id) : null;
    setPlaying(null); setResult(null);
    if (entry && !RESUMABLE[left.sport]) void send(entry); else if (alive.current) void load();
  };
  useEffect(() => { if (game.current && path !== sportPath(game.current.sport)) leave.current(); }, [path]);
  useEffect(() => () => leave.current(), []);

  const resend = () => { for (const entry of kept.all()) if (!entry.live) void send(entry); };
  if (!state) return <section className="page olympics" data-tone="yellow"><Toolbar title={OLYMPICS.title} onBack={onLeave} gold={user.gold} />
    <div className="page-body"><p className="card tab-card list-empty" role={loadError ? "alert" : undefined}>{loadError || "올림픽을 준비하는 중…"}</p>
      {loadError && <button type="button" className="secondary-button" onClick={() => void load()}>다시 불러오기</button>}</div></section>;

  // The longer of what the server and this device know, wherever a game waits.
  const view: OlympicsState = { ...state, mine: state.mine.map(attempt => (attempt.finished ? attempt : { ...attempt, inputs: [...inputsOf(attempt)] })) };
  const common = { state: view, now: now(), me, gold: user.gold, sound, paused, unsent, recoverable, sendError, onResend: resend, go };
  const shared = { state: view, me, gold: user.gold, go, muted: sound.muted, error: dayError };
  const scenes = engine && <section className="card tab-card olympic-scenes"><div className="tab-card-head"><h2>미리보기 시간</h2><span>실제 화면에는 없어요</span></div>
    <div>{PREVIEW_SCENES.map(scene => <button key={scene.value} type="button" className="small-button grey" aria-pressed={engine.scene === scene.value} onClick={() => {
      engine.setScene(scene.value); kept.all().forEach(entry => kept.drop(entry.attemptId)); current.current = null; setDays({}); showUnsent(); void load();
    }}>{scene.label}</button>)}</div></section>;
  return <>
    {page.page === "rules" ? <RulesPage go={go} />
      : page.page === "medals" ? <MedalsPage key={path} state={view} me={me} days={page.days} go={go} />
      : page.page === "final" ? <FinalPage state={view} me={me} preview={demo} go={go} muted={sound.muted} />
      : page.page === "day" ? page.sport ? <SportResultPage {...shared} date={page.date} sport={page.sport} day={days[page.date] ?? null} onReload={() => void loadDay(page.date)} />
        : <DayPage {...shared} date={page.date} day={days[page.date] ?? null} onReload={() => void loadDay(page.date)} />
      : page.page === "sport" && state.phase !== "ended" ? <SportPage key={page.sport} {...common} sport={page.sport} starting={starting} rangeAction={rangeAction} error={startError}
        onStart={attempt => void start(page.sport, attempt)} onPractice={() => void start(page.sport, "practice")} hideBar={!!playing} />
      : <MainPage {...common} onLeave={onLeave} tools={scenes} />}
    {playing && <Game key={playing.key} playing={playing} sound={sound} resultOpen={!!result} onProgress={progress} onFinish={finish} onQuit={quit}
      waits={() => { const moment = olympicMoment(now()); return moment.date === playing.attempt?.date && moment.half === playing.half; }} />}
    {result && <ResultDialog result={result} onRetry={resend} onClose={() => { setResult(null); setPlaying(null); void load(); }} />}
  </>;
}

function Game({ playing, sound, resultOpen, onProgress, onFinish, onQuit, waits }: { playing: Playing; sound: GameSound } & Pick<OlympicPlayProps, "resultOpen" | "onProgress" | "onFinish" | "onQuit" | "waits">) {
  const official = !!playing.attempt, play: OlympicPlayProps = {
    official, resultOpen, training: playing.training, half: playing.half, seedOf: playing.seedOf, begun: playing.begun, sound, onQuit,
    onProgress: official ? onProgress : () => {}, onFinish: official ? onFinish : onQuit, waits,
  };
  switch (playing.sport) {
    case "freethrow": return <FreeThrowPlay {...play} />;
    case "curling": return <CurlingPlay {...play} />;
    case "penalty": return <PenaltyPlay {...play} />;
    case "bowling": return <BowlingPlay {...play} />;
    case "archery": return <ArcheryPlay {...play} />;
    case "shooting": return <ShootingPlay {...play} prepared={playing.shooting!} />;
    case "golf": return <GolfPlay {...play} />;
    case "sprint": return <SprintPlay {...play} />;
  }
}
/** 종목별 결과 창 (시안 11-23). */
function ResultDialog({ result, onRetry, onClose }: { result: Result; onRetry: () => void; onClose: () => void }) {
  const { title, tie, line } = resultText(result.detail), half = HALF_NAME[result.half];
  return <LaunchDialog title={title} onClose={onClose} className="olympic-dialog olympic-result-dialog">
    <SportTile sport={result.sport} size={84} />
    {tie && <p className="olympic-tie" data-quiet={!result.ranked || undefined}>{tie}</p>}
    <p>{!result.ranked && result.half === "am" ? "오후 경기로 다시 도전할 수 있어요." : line}</p>
    <div className="olympic-chips" role="status" aria-label={`${half} ${SPORT_NAME[result.sport]}`}>
      {result.status === "saving" ? <span className="tab-chip grey">기록하는 중…</span>
        : result.status === "retry" ? <><span className="tab-chip peach">기록을 보내지 못했어요</span><button type="button" className="text-button" onClick={onRetry}>다시 보내기</button></>
        : result.status === "refused" ? <span className="tab-chip peach olympic-refused">{result.message}</span>
        : result.ranked ? <span className="tab-chip mint">{half} 기록으로 남겼어요</span> : <span className="tab-chip grey">이번 경기는 기록이 없어요</span>}
    </div>
    <button type="button" className="primary-button" onClick={onClose}>확인</button>
  </LaunchDialog>;
}
