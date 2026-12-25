import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ARCADE_RULES, type ArcadeGame } from "../../shared/balance";
import { defaultOperation } from "../../shared/operation-settings";
import { soloClockLabel, soloHoursText, soloRefreshDelay } from "../../shared/solo-hours";
import type { ArcadeFinishInput, ArcadeFinishResponse, ArcadeSet, ArcadeStartInput, ArcadeState, ArcadeSummary, LedgerEntry, User } from "../../shared/types";
import { api, ApiFailure, refusedByServer } from "../api";
import { useOfficialStart } from "../official-start";
import { useGameMusic, type GameSound } from "../audio/game-music";
import type { SoundClip } from "../audio/clips";
import { ResultDialog, type RecordStatus } from "../components/PlayShell";
import { SetLobby, SetMarks, setPhase } from "./lobby";
import { previewArcade } from "./preview";
import "./arcade.css";

/** Everything a game says about itself around the shared set rules. */
export interface ArcadeCopy {
  title: string;
  tone: "peach" | "sky" | "mint";
  /** Two short lines on what to do, broken by a newline. */
  about: string;
  /** Counter for what a set scores: "골", "개". */
  unit: string;
  /** What a set is made of and what it pays: ["킥", "10번"], ["1골마다", "1점 · 10G"]. */
  facts: readonly (readonly [string, string])[];
  /** What the board and "오늘 내 최고" compare: tries that counted, or the set's points. */
  rank?: "made" | "points";
  /** Unit of that number when it is not `unit`: "점". */
  rankUnit?: string;
  /** Heading of a recorded set; "N골 성공!" when absent. */
  doneTitle?(set: ArcadeSet): string;
  /** "끝까지 차야 기록돼요." */
  untilEnd: string;
  startLabel: string;
  /** Shown when a set is over with nothing scored. */
  nothing: string;
  resultTitle(made: number, points: number): string;
  resultLine(made: number, points: number): string;
  art?: string;
  guide(hours: string): ReactNode;
}
export interface ArcadeScreenProps {
  user: User; onBack: () => void; demo?: boolean;
  /** Runs a write and refreshes balances afterwards (signed in only). */
  transact?: <T>(action: () => Promise<T>) => Promise<T>;
  onSummary?: (summary: ArcadeSummary) => void;
  onPreviewChange?: (summary: ArcadeSummary, gold: number, score: number, ledger: LedgerEntry[]) => void;
  /** A recorded set is now visible: refresh balances (signed in only). */
  onRevealed?: () => void;
}
export interface ArcadePlayProps {
  mode: "practice" | "official";
  /** The official set's slot (the penalty keepers come from it). */
  slot: number;
  /** An official set's last try is done: hand every input over. `points` is
   * given by games that score each try by itself. */
  onFinish(inputs: unknown[], made: number, points?: number): void;
  onQuit(): void;
  /** The page's music goes on under the game; its switch is the game's too. */
  sound: GameSound;
}
interface Source {
  load(): Promise<ArcadeState>;
  start(input: ArcadeStartInput): Promise<ArcadeState>;
  finish(input: ArcadeFinishInput): Promise<ArcadeFinishResponse>;
}
/** A finished set is kept on the device until the server has it, so a reload or
 * lost response re-sends it. Only a whole set is ever kept: leaving mid-set
 * keeps nothing, and that set ends unfinished. */
const pendingKey = (game: ArcadeGame, userId: string) => `yegoom3:${game}:finish:${userId}`;
function readPending(game: ArcadeGame, userId: string): ArcadeFinishInput | null {
  try { const value = JSON.parse(localStorage.getItem(pendingKey(game, userId)) ?? "null"); return typeof value?.setId === "string" && Array.isArray(value.inputs) ? value : null; } catch { return null; }
}
function writePending(game: ArcadeGame, userId: string, value: ArcadeFinishInput | null) {
  try { if (value) localStorage.setItem(pendingKey(game, userId), JSON.stringify(value)); else localStorage.removeItem(pendingKey(game, userId)); } catch { /* Memory still holds it. */ }
}
/** Answers that mean the set can never be recorded as sent; anything else is retried. */
const finalRefusal = (error: unknown) => error instanceof ApiFailure && refusedByServer(error, true) && (error.status === 400 || error.status === 403 || error.status === 404 || error.status === 409);
type Playing = { mode: "practice" } | { mode: "official"; set: ArcadeSet };
interface Result { setId: string; made: number; points: number; gold: number; status: RecordStatus; message: string }

/** A set game's screen: its rules around the shared waiting screen (lobby.tsx).
 * `play` draws the full-screen game itself. */
export function ArcadeScreen({ game, copy, music, play, user, onBack, demo = false, transact, onSummary, onPreviewChange, onRevealed }: ArcadeScreenProps & {
  game: ArcadeGame; copy: ArcadeCopy; music: readonly [storageKey: string, track: SoundClip]; play: (props: ArcadePlayProps) => ReactNode;
}) {
  const rules = ARCADE_RULES[game];
  const sound = useGameMusic(...music);
  const [official, setOfficial] = useState<ArcadeState | null>(null);
  const [loadError, setLoadError] = useState("");
  const opening = useOfficialStart(game, user.id, rules.engine, demo);
  const retrying = opening.canRetry(official);
  const [starting, setStarting] = useState(false);
  /** The set (or practice) being played right now, held only in memory. */
  const [playing, setPlaying] = useState<Playing | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [syncError, setSyncError] = useState("");
  const [visible, setVisible] = useState(!document.hidden);
  const pending = useRef<ArcadeFinishInput | null>(null);
  const admin = user.role === "admin";

  const props = useRef({ transact, onSummary, onPreviewChange, onRevealed });
  props.current = { transact, onSummary, onPreviewChange, onRevealed };
  const notify = useCallback((state: ArcadeState) => {
    const summary: ArcadeSummary = { available: state.available, played: state.played, completed: state.completed, made: state.made, nextSlotAt: state.nextSlotAt, serverNow: state.serverNow, isAdmin: state.isAdmin };
    if (demo) { const engine = previewArcade(game, user.username, admin); props.current.onPreviewChange?.(summary, engine.gold, engine.score, [...engine.ledger]); }
    else props.current.onSummary?.(summary);
  }, [demo, game, user.username, admin]);
  const source = useMemo<Source>(() => {
    if (demo) {
      const engine = previewArcade(game, user.username, admin);
      return { load: () => engine.load(), start: input => engine.start(input), finish: input => engine.finish(input) };
    }
    const write = <T,>(action: () => Promise<T>) => (props.current.transact ?? (next => next()))(action) as Promise<T>;
    return { load: () => api.arcade(game, user.id), start: input => write(() => api.startArcadeSet(game, input)), finish: input => write(() => api.finishArcadeSet(game, input, user.id)) };
  }, [demo, game, user.username, user.id, admin]);
  const sourceRef = useRef(source); sourceRef.current = source;
  const apply = useCallback((state: ArcadeState) => { setOfficial(state); notify(state); }, [notify]);

  const send = useCallback(async (input: ArcadeFinishInput) => {
    pending.current = input; writePending(game, user.id, input);
    setSyncError("");
    setResult(current => current && current.setId === input.setId ? { ...current, status: "saving" } : current);
    try {
      const response = await sourceRef.current.finish(input);
      pending.current = null; writePending(game, user.id, null);
      apply(response);
      setResult(current => current && current.setId === input.setId ? { ...current, made: response.set.made, points: response.set.points, gold: response.set.gold, status: "saved" } : current);
      if (!demo && response.set.made) props.current.onRevealed?.();
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : "기록을 보내지 못했어요.";
      if (finalRefusal(failure)) {
        pending.current = null; writePending(game, user.id, null);
        setResult(current => current && current.setId === input.setId ? { ...current, status: "refused", message } : current);
        setSyncError(message);
        void sourceRef.current.load().then(apply).catch(() => {});
      } else {
        setResult(current => current && current.setId === input.setId ? { ...current, status: "retry" } : current);
        setSyncError("세트 기록을 보내지 못했어요. 다시 보내기를 눌러 주세요.");
      }
    }
  }, [game, user.id, apply, demo]);
  const load = useCallback(async () => {
    if (pending.current) return;
    try {
      const state = await sourceRef.current.load();
      apply(state); setLoadError("");
      // A set finished just before a reload is sent before anything else.
      const saved = readPending(game, user.id);
      if (saved && state.current && saved.setId === state.current.id && !state.current.completed && !state.current.finished) void send(saved);
      else if (saved) writePending(game, user.id, null);
    } catch (failure) { setLoadError(failure instanceof Error ? failure.message : "공식 도전 기록을 불러오지 못했어요."); }
  }, [apply, send, game, user.id]);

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
      if (refusedByServer(failure)) void load();
    } finally { setStarting(false); }
  }
  function finished(setId: string, inputs: unknown[], made: number, points = made * rules.score) {
    setResult({ setId, made, points, gold: made * rules.gold, status: "saving", message: "" });
    void send({ setId, inputs });
  }
  function quit() { setPlaying(null); void load(); }

  const set = official?.current ?? null;
  const phase = setPhase({ state: official, admin, retrying, pending: !!pending.current || playing?.mode === "official", error: loadError });
  const ranked = (entry: { made: number; points: number }) => (copy.rank === "points" ? entry.points : entry.made);
  const clock = (time: number) => soloClockLabel(time, official!.serverNow);
  const slot = official ? clock(retrying && set ? set.slotStart : phase === "sending" && set ? set.slotStart : official.slotStart) : "";
  const next = official ? clock(official.nextSlotAt) : null;
  return <SetLobby title={copy.title} tone={copy.tone} gold={user.gold} onBack={onBack} art={`/${game}/tile.webp`} phase={phase} slot={slot} next={next}
    about={copy.about} facts={[...copy.facts, ["다음", next ?? "—"]]}
    startNote={`시작하면 ${slot} 기회를 써요. ${copy.untilEnd}`} startLabel={copy.startLabel} recoverLabel="시작 다시 확인"
    done={set?.completed ? {
      title: copy.doneTitle?.(set) ?? `${set.made}${copy.unit} 성공!`,
      text: set.made ? `${set.points ? `+${set.points}점 · ` : ""}+${set.gold}G 받았어요${set.points ? "" : "\n(밤 11시 50분 이후 기록은 점수에 들어가지 않아요)"}` : copy.nothing,
      marks: <SetMarks results={set.tries.map(entry => entry.made)} label={`${set.tries.length}번 중 ${set.made}번 성공`} />,
    } : undefined}
    starting={starting} onStart={() => void startSet()} onPractice={() => setPlaying({ mode: "practice" })} onReload={() => void load()}
    onResend={syncError && pending.current ? () => pending.current && void send(pending.current) : undefined}
    error={loadError} syncError={syncError} me={user.username} unit={copy.rankUnit ?? copy.unit} hideBar={!!playing} sound={sound}
    records={official ? official.today.map(entry => ({ username: entry.username, when: clock(entry.slotStart), value: ranked(entry) })) : loadError ? undefined : null}
    guide={copy.guide(soloHoursText(official?.hours ?? defaultOperation(game)))}>
    {playing && play({
      mode: playing.mode, slot: playing.mode === "official" ? playing.set.slot : 0,
      onFinish: (inputs, made, points) => { if (playing.mode === "official") finished(playing.set.id, inputs, made, points); }, onQuit: quit, sound,
    })}
    {result && <ResultDialog title={copy.resultTitle(result.made, result.points)} art={copy.art}
      lines={<>
        <strong>{result.made ? `${result.points ? `+${result.points}점 · ` : ""}+${result.gold}G` : copy.nothing}</strong>
        <span>{copy.resultLine(result.made, result.points)}</span>
      </>}
      status={result.status} message={result.message} onRetry={() => pending.current && void send(pending.current)}
      onClose={() => { setResult(null); setPlaying(null); }} />}
  </SetLobby>;
}
