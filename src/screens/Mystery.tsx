import { useCallback, useEffect, useRef, useState } from "react";
import { FEATURES, MYSTERY_RULES, mysteryRewardGold, mysteryStars } from "../../shared/balance";
import { totalsOf } from "../../shared/mystery/engine";
import { NO_PROGRESS, SCENE_ORDER, type BoardEntry, type Ending, type EpisodeProgress, type MysteryAction, type MysteryView, type SceneId } from "../../shared/mystery/types";
import { api } from "../api";
import { PlayShell } from "../components/PlayShell";
import { Avatar, Toolbar, useDisplayNameLookup } from "../components/UI";
import { formatDateTime, formatTime } from "../format";
import { LaunchDialog } from "../launch-gift";
import { CoverArt, EndingArt, ItemIcon, MYSTERY_ART } from "../mystery/art";
import type { LoadResult, MysteryClient } from "../mystery/client";
import { DeductionPanel } from "../mystery/DeductionPanel";
import { MysteryDialog } from "../mystery/Dialog";
import { EP01 } from "../mystery/episodes/ep01.public";
import { ClueDialog, EvidenceNotebook } from "../mystery/EvidenceNotebook";
import { HintPanel } from "../mystery/HintPanel";
import { InspectDialog } from "../mystery/InspectDialog";
import { Inventory } from "../mystery/Inventory";
import { gainsOf, type Modal, type PlayApi } from "../mystery/play";
import { RoomScene } from "../mystery/RoomScene";
import { createServerMysteryClient } from "../mystery/server-client";
import "../mystery/mystery.css";

/** Play time: minutes and seconds. */
const clockText = (ms: number) => {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}분 ${String(seconds % 60).padStart(2, "0")}초`;
};
/** Time from the first start to the clear, which can run to days. */
export function spanText(ms: number): string {
  const seconds = Math.floor(ms / 1000), minutes = Math.floor(seconds / 60), hours = Math.floor(minutes / 60), days = Math.floor(hours / 24);
  if (days) return `${days}일 ${hours % 24}시간`;
  if (hours) return `${hours}시간 ${minutes % 60}분`;
  return `${minutes}분 ${String(seconds % 60).padStart(2, "0")}초`;
}
const at = (time: number) => formatDateTime(new Date(time).toISOString());
const ENDING_NAME: Record<Ending, string> = { normal: "일반 탈출", true: "트루 탈출" };
const STORAGE_NOTE = "현재 기기에 저장되지 않아요. 화면을 닫으면 진행이 사라져요.";
const messageOf = (error: unknown, fallback: string) => (error instanceof Error && error.message ? error.message : fallback);
const stars = mysteryStars(EP01.episodeId), rewardGold = mysteryRewardGold(EP01.episodeId);
const gold = (amount: number) => `${amount.toLocaleString("ko-KR")}G`;

/** 예굼탐정단: lobby → play → ending. Signed in, the Worker judges and keeps the
 * run; the preview judges and saves in this browser. `ownerKey` keeps each
 * player's run (and the preview's) apart; the parent remounts this screen when it changes. */
export function Mystery({ ownerKey, demo, viewer, onBack, onRewarded }: {
  ownerKey: string; demo: boolean; viewer: { username: string; displayName: string }; onBack: () => void;
  /** Gold was paid for a first clear: read the balance again (signed in only). */
  onRewarded?: () => void;
}) {
  const [client, setClient] = useState<MysteryClient | null>(null);
  const [loaded, setLoaded] = useState<LoadResult | null>(null);
  const [progress, setProgress] = useState<EpisodeProgress>(NO_PROGRESS);
  const [board, setBoard] = useState<BoardEntry[]>([]);
  const [view, setView] = useState<MysteryView | null>(null);
  const [phase, setPhase] = useState<"lobby" | "play" | "ending">("lobby");
  const [intro, setIntro] = useState(false);
  const [confirmNew, setConfirmNew] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [persistent, setPersistent] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const phaseRef = useRef(phase); phaseRef.current = phase;
  const viewerRef = useRef(viewer); viewerRef.current = viewer;

  // The preview's client carries the answers, so it is fetched only for the preview.
  useEffect(() => {
    let live = true;
    if (!demo) setClient(createServerMysteryClient({ episodeId: EP01.episodeId, newId: () => crypto.randomUUID(),
      api: { state: api.mystery, start: api.startMysteryRun, act: api.actMystery, keep: api.keepMystery } }));
    else void import("../mystery/local-client").then(module => {
      let storage: Storage | null = null;
      // Private mode or blocked storage: play goes on in memory.
      try { storage = window.localStorage; } catch { /* stays null */ }
      if (live) setClient(module.createLocalMysteryClient({ ownerKey, storage, now: () => Date.now(), newId: () => crypto.randomUUID(), viewer: viewerRef.current }));
    }, () => { if (live) setError("게임을 불러오지 못했어요. 연결을 확인해 주세요."); });
    return () => { live = false; };
  }, [demo, ownerKey]);

  const sync = useCallback((from: MysteryClient) => { setProgress(from.progress()); setBoard(from.board()); setPersistent(from.persistent()); }, []);
  const reload = useCallback(async (): Promise<LoadResult | null> => {
    if (!client) return null;
    try {
      const next = await client.load();
      setLoaded(next); sync(client); setError("");
      setView(next.status === "ready" ? next.view : null);
      return next;
    } catch (failure) { setError(messageOf(failure, "진행 기록을 불러오지 못했어요.")); return null; }
  }, [client, sync]);
  useEffect(() => { void reload(); }, [reload]);
  // The preview's save lives in this browser: another tab may write it. Never
  // overwrite that; while playing, ask to load the latest instead.
  useEffect(() => {
    if (!demo || !client) return;
    const changed = (event: StorageEvent) => {
      if (event.key !== null && !event.key.startsWith("yegoom:mystery:v1:")) return;
      if (phaseRef.current === "play") { if (client.changedElsewhere()) setConflict(true); }
      else void reload().then(next => { if (phaseRef.current === "ending" && !(next?.status === "ready" && next.view.ending)) setPhase("lobby"); });
    };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, [client, demo, reload]);

  async function begin() {
    if (!client || busy) return;
    setConfirmNew(false); setBusy(true);
    try {
      const next = await client.start();
      setView(next); setLoaded({ status: "ready", view: next }); sync(client); setError("");
      setIntro(true); setPhase("play");
    } catch (failure) { setError(messageOf(failure, "새 조사를 시작하지 못했어요.")); setPhase("lobby"); }
    finally { setBusy(false); }
  }
  async function loadLatest() {
    setConflict(false);
    const next = await reload();
    if (!(next?.status === "ready" && next.view.run.status === "playing")) setPhase(next?.status === "ready" && next.view.ending ? "ending" : "lobby");
  }
  const toLobby = () => { setPhase("lobby"); void reload(); };
  const replayed = progress.endingsSeen.length > 0;
  /** The lobby shows the run as last saved by the play view, not as first loaded. */
  const current: LoadResult | null = loaded?.status === "ready" && view ? { status: "ready", view } : loaded;

  return <section className="mystery-page">
    <Toolbar title="예굼탐정단" onBack={phase === "ending" ? toLobby : onBack} />
    {phase === "ending" && view?.ending
      ? <EndingView view={view} progress={progress} onAgain={() => void begin()} onLobby={toLobby} />
      : <Lobby loaded={current} progress={progress} board={board} me={viewer.username} persistent={persistent} canPlay={client?.canPlay() ?? true} demo={demo}
        error={error} busy={busy} onRetry={() => void reload()}
        onContinue={() => { setIntro(false); setPhase("play"); }} onResult={() => setPhase("ending")}
        onNew={() => (current?.status === "ready" && current.view.run.status === "playing" ? setConfirmNew(true) : void begin())} />}
    {phase === "play" && client && view && view.run.status === "playing" && <Play key={view.run.runId} client={client} view={view} intro={intro} replayed={replayed} persistent={persistent}
      onView={next => { setView(next); setPersistent(client.persistent()); }} onConflict={() => setConflict(true)}
      onFinished={next => {
        setView(next); setPhase("ending"); sync(client);
        const first = client.progress().firstClear;
        if (first?.runId === next.run.runId && first.rewardGold > 0) onRewarded?.();
      }} onQuit={toLobby}>
      {conflict && <ConflictDialog onLoad={() => void loadLatest()} />}
    </Play>}
    {confirmNew && <LaunchDialog title="새로 시작할까요?" onClose={() => setConfirmNew(false)} className="mystery-confirm">
      <p>지금까지의 진행이 지워져요. 이미 본 엔딩과 리더보드 기록은 그대로 남아요.{!progress.firstClear && " 리더보드 시간은 처음 시작한 순간부터 계속 흘러요."}</p>
      <button type="button" className="primary-button" onClick={() => void begin()}>새로 시작</button>
      <button type="button" className="text-button" onClick={() => setConfirmNew(false)}>취소</button>
    </LaunchDialog>}
  </section>;
}

function ConflictDialog({ onLoad }: { onLoad: () => void }) {
  return <LaunchDialog title="다른 곳에서 진행이 바뀌었어요" onClose={onLoad} className="mystery-confirm">
    <p>다른 탭이나 기기에서 이 사건을 진행했어요. 그 진행을 덮어쓰지 않았어요. 최신 상태를 불러온 뒤 이어서 조사해 주세요.</p>
    <button type="button" className="primary-button" onClick={onLoad}>최신 상태 불러오기</button>
  </LaunchDialog>;
}

function Lobby({ loaded, progress, board, me, persistent, canPlay, demo, error, busy, onRetry, onContinue, onNew, onResult }: {
  loaded: LoadResult | null; progress: EpisodeProgress; board: BoardEntry[]; me: string; persistent: boolean; canPlay: boolean; demo: boolean;
  error: string; busy: boolean; onRetry: () => void; onContinue: () => void; onNew: () => void; onResult: () => void;
}) {
  const run = loaded?.status === "ready" ? loaded.view.run : null;
  const { firstClear, firstStartedAt } = progress;
  return <>
    <section className="mystery-lobby card" aria-label="에피소드">
      <div className="mystery-cover"><CoverArt /></div>
      <div className="mystery-lobby-head">
        <span className="pill yellow">{EP01.number}</span>{!FEATURES.mystery && <span className="pill muted">시제품</span>}
        <h2>{EP01.title}</h2>
        <p>{EP01.tagline}</p>
      </div>
      <dl className="mystery-facts is-four">
        <div><dt>인원</dt><dd>1인</dd></div><div><dt>예상 시간</dt><dd>{EP01.estimate}</dd></div>
        <div><dt>난이도</dt><dd aria-label={`별 ${MYSTERY_RULES.maxStars}개 중 ${stars}개`}><span className="mystery-stars" aria-hidden="true">{"★".repeat(stars)}<i>{"★".repeat(MYSTERY_RULES.maxStars - stars)}</i></span></dd></div>
        <div><dt>첫 클리어 보상</dt><dd>{demo ? "미리보기는 없음" : gold(rewardGold)}</dd></div>
      </dl>
      {error && <p className="form-message error" role="alert">{error} <button type="button" className="mystery-inline-button" onClick={onRetry}>다시 불러오기</button></p>}
      {!loaded ? !error && <p className="mystery-lobby-note" role="status">진행 기록을 불러오는 중…</p>
        : !canPlay ? <p className="mystery-lobby-note" role="status">운영자는 조사하지 않아요. 친구들의 리더보드만 볼 수 있어요.</p>
        : loaded.status === "corrupt" ? <p className="form-message error" role="alert">진행을 읽지 못했어요. 새로 시작할 수 있어요.</p>
        : loaded.status === "outdated" ? <p className="mystery-lobby-note" role="status">게임 내용이 바뀌어서 이전 진행은 이어갈 수 없어요. 새로 시작해 주세요. 이미 본 엔딩과 리더보드 기록은 그대로예요.</p>
        : run?.status === "playing" ? <p className="mystery-lobby-note" role="status">조사 중 · 플레이 시간 {clockText(run.elapsedActiveMs)} · 기록 {run.evidenceIds.length}개<br />마지막 저장 {at(run.updatedAt)}</p>
        : run ? <p className="mystery-lobby-note" role="status">지난 조사를 마쳤어요 · {ENDING_NAME[run.ending!]}</p> : null}
      {loaded && canPlay && <div className="mystery-lobby-actions">
        {run?.status === "playing" && <button type="button" className="primary-button" onClick={onContinue}>이어하기</button>}
        {run?.status === "completed" && <button type="button" className="primary-button" onClick={onResult}>결과 보기</button>}
        <button type="button" className={run ? "secondary-button" : "primary-button"} disabled={busy} onClick={onNew}>{run?.status === "completed" ? "다시 조사하기" : run ? "새로 시작" : "조사 시작"}</button>
      </div>}
      {loaded && canPlay && (firstClear
        ? <p className="mystery-lobby-note is-after" role="note">이미 클리어한 에피소드예요. 다시 플레이할 수 있지만 리더보드와 보상에는 반영되지 않아요.</p>
        : <p className="mystery-lobby-note is-after" role="note">{firstStartedAt !== null ? `처음 시작 ${at(firstStartedAt)}. ` : ""}리더보드 시간은 처음 조사를 시작한 순간부터 클리어할 때까지 흐르고, 게임을 꺼 둔 시간도 포함돼요.</p>)}
      {loaded && !persistent && <p className="mystery-lobby-note is-warning" role="status">{STORAGE_NOTE}</p>}
    </section>
    <Board board={board} me={me} demo={demo} />
    <section className="mystery-endings card" aria-label="완료한 엔딩">
      <h2>완료한 엔딩</h2>
      <ul>{(["normal", "true"] as const).map(ending => {
        const done = progress.endingsSeen.includes(ending);
        return <li key={ending} className={done ? "is-done" : ""}>
          <strong>{done ? ENDING_NAME[ending] : "???"}</strong>
          <small>{done ? firstClear?.ending === ending ? "처음 클리어한 엔딩" : "다시 플레이해서 본 엔딩" : "아직 보지 못한 엔딩"}</small>
        </li>;
      })}</ul>
    </section>
    <details className="mystery-guide card"><summary>게임 방법</summary><ol>
      {EP01.intro[1]!.lines.map(line => <li key={line}>{line}</li>)}
      <li>시간 제한도, 게임 오버도 없어요. 틀려도 다시 시도할 수 있어요.</li>
      <li>진행은 조사할 때마다 자동으로 저장돼요. 화면 위의 [저장]을 눌러 직접 저장할 수도 있어요. 게임을 꺼도 저장한 곳에서 이어서 할 수 있어요.</li>
      <li>처음 클리어한 기록만 리더보드에 올라가요. 클리어한 뒤에도 다시 플레이할 수 있지만 기록과 보상은 바뀌지 않아요.</li>
      <li>처음 클리어하면 난이도 별 하나에 {gold(MYSTERY_RULES.goldPerStar)}씩 한 번 받아요. 이 에피소드는 별 {stars}개라 {gold(rewardGold)}예요.</li>
      {demo && <li>미리보기에서는 진행과 기록이 이 기기에만 남고 보상은 없어요.</li>}
    </ol></details>
  </>;
}

/** Who has cleared the episode, fastest first. Only a player's first clear is listed. */
function Board({ board, me, demo }: { board: BoardEntry[]; me: string; demo: boolean }) {
  const name = useDisplayNameLookup();
  return <section className="mystery-board card" aria-label="리더보드">
    <h2>리더보드</h2>
    <p className="mystery-board-note">처음 시작해서 클리어하기까지 걸린 시간이에요.{demo && " 미리보기에서는 내 기록만 보여요."}</p>
    {!board.length ? <p className="mystery-lobby-note">아직 클리어한 탐정이 없어요. 첫 번째가 되어 보세요!</p>
      : <ol>{board.map((entry, index) => <li key={entry.username} className={entry.username === me ? "is-me" : ""}>
        <span className="mystery-board-rank">{index + 1}</span>
        <Avatar username={entry.username} size={34} nameFormat="plain" />
        <span className="mystery-board-name"><strong>{name(entry.username) || entry.displayName}</strong>
          <small>{at(entry.clearedAt)} 클리어 · 힌트 {entry.hintSteps}단계 · 오답 {entry.wrongAttempts}번</small></span>
        <b>{spanText(entry.elapsedMs)}</b>
      </li>)}</ol>}
  </section>;
}

function EndingView({ view, progress, onAgain, onLobby }: { view: MysteryView; progress: EpisodeProgress; onAgain: () => void; onLobby: () => void }) {
  const ending = view.ending!, totals = totalsOf(view.run);
  const first = progress.firstClear, registered = first?.runId === view.run.runId;
  return <section className="mystery-ending card" aria-label="조사 결과">
    <div className="mystery-ending-art"><EndingArt ending={ending.id} /></div>
    <span className={`pill ${ending.id === "true" ? "yellow" : "peach"}`}>{ending.title}</span>
    <h2>사건 종료</h2>
    <p className="mystery-ending-text">{ending.text}</p>
    <dl className="mystery-facts">
      <div><dt>플레이 시간</dt><dd>{clockText(totals.elapsedActiveMs)}</dd></div>
      <div><dt>힌트</dt><dd>{totals.hintSteps}단계</dd></div>
      <div><dt>오답</dt><dd>{totals.wrongAttempts}번</dd></div>
    </dl>
    {registered && first ? <p className="mystery-registered" role="status"><strong>리더보드에 등록됐어요</strong>
      처음 시작부터 클리어까지 {spanText(first.elapsedMs)}{first.rewardGold > 0 && ` · 보상 +${gold(first.rewardGold)}`}</p>
      : <p className="mystery-registered is-replay" role="status"><strong>다시 플레이한 기록이에요</strong>리더보드와 보상에는 반영되지 않아요. 처음 클리어한 기록이 그대로 남아 있어요.</p>}
    <div className="mystery-ending-records">
      <h3>얻은 기록 {totals.evidence}개</h3>
      <ul>{view.run.evidenceIds.map(id => <li key={id}>{view.clues[id]?.name ?? id}</li>)}</ul>
    </div>
    <p className="mystery-lobby-note">지금까지 본 엔딩 {progress.endingsSeen.length}/2</p>
    <div className="mystery-lobby-actions">
      <button type="button" className="primary-button" onClick={onAgain}>다시 조사하기</button>
      <button type="button" className="secondary-button cancel-button" onClick={onLobby}>목록으로</button>
    </div>
  </section>;
}

const TITLE: Partial<Record<Modal["kind"], string>> = { inventory: "가방", notebook: "수첩", deduction: "최종 추리", hint: "힌트", leave: "지금 나갈까요?" };

/** The full-screen investigation. Progress is saved by the client after every
 * accepted action; active play time is added in batches, never while hidden. */
function Play({ client, view, intro, replayed, persistent, onView, onConflict, onFinished, onQuit, children }: {
  client: MysteryClient; view: MysteryView; intro: boolean; replayed: boolean; persistent: boolean;
  onView: (view: MysteryView) => void; onConflict: () => void; onFinished: (view: MysteryView) => void; onQuit: () => void; children?: React.ReactNode;
}) {
  const { run } = view;
  const [sceneId, setSceneId] = useState<SceneId>(run.sceneId);
  const [modal, setModal] = useState<Modal | null>(intro ? { kind: "intro", page: 0 } : null);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [reveal, setReveal] = useState(false);
  const [status, setStatus] = useState("");
  const handlers = useRef({ onView, onConflict, onFinished }); handlers.current = { onView, onConflict, onFinished };
  const viewRef = useRef(view); viewRef.current = view;

  // ── Active play time: counted while the page is visible, saved in batches.
  const clock = useRef({ last: performance.now(), pending: 0, sinceSave: 0, hidden: document.hidden });
  /** Adds the time since the last call, unless the page was hidden for it. */
  const collect = useCallback(() => {
    const state = clock.current, now = performance.now(), delta = now - state.last;
    state.last = now;
    // A long gap means the device slept or the tab was throttled: not play time.
    if (!state.hidden && delta > 0 && delta <= 5000) { state.pending += delta; state.sinceSave += delta; }
    state.hidden = document.hidden;
  }, []);
  const sceneRef = useRef(sceneId);
  /** Play time not yet saved, handed to whichever save goes out next. */
  const takeTime = () => { const ms = clock.current.pending; clock.current.pending = 0; clock.current.sinceSave = 0; return ms; };
  /** Saves the scene in view and the play time so far. Returns false when it could not be saved. */
  const flush = useCallback(async (force = false): Promise<boolean> => {
    const addActiveMs = takeTime(), sceneId = sceneRef.current;
    if (!force && !addActiveMs && sceneId === viewRef.current.run.sceneId) return true;
    try {
      const result = await client.keep({ sceneId, addActiveMs, force });
      if (result.status === "ok") handlers.current.onView(result.view);
      else if (result.status === "conflict") handlers.current.onConflict();
      return result.status === "ok";
    } catch {
      // Not saved (no connection): the time is kept for the next save.
      clock.current.pending += addActiveMs;
      return false;
    }
  }, [client]);
  useEffect(() => {
    clock.current.last = performance.now(); clock.current.hidden = document.hidden;
    // Turning the room and the passing of time are saved together once a minute; every action saves at once.
    const timer = window.setInterval(() => { collect(); if (clock.current.sinceSave >= 60_000) void flush(); }, 1000);
    // Leaving the page: count up to this moment, save, and count nothing until it is back.
    const visibility = () => { collect(); if (document.hidden) void flush(); };
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", visibility);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", visibility); window.removeEventListener("pagehide", visibility); collect(); void flush(); };
  }, [collect, flush]);

  /** Actions run one after another, so a quick second press never overtakes the first. */
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const act = useCallback<PlayApi["act"]>((action: MysteryAction) => {
    const next = queue.current.then(async () => {
      collect();
      const addActiveMs = takeTime();
      try {
        const result = await client.act(action, crypto.randomUUID(), { sceneId: sceneRef.current, addActiveMs });
        if (result.status !== "ok") { if (result.status === "conflict") handlers.current.onConflict(); return null; }
        if (result.view.ending) handlers.current.onFinished(result.view); else handlers.current.onView(result.view);
        return { outcome: result.outcome, view: result.view };
      } catch (failure) {
        clock.current.pending += addActiveMs;
        setStatus(messageOf(failure, "연결하지 못했어요. 잠시 후 다시 시도해 주세요."));
        return null;
      }
    });
    queue.current = next.catch(() => null);
    return next;
  }, [client, collect]);

  const close = useCallback(() => setModal(null), []);
  const leave = useCallback(() => { if (viewRef.current.leaveNotice) setModal({ kind: "leave" }); else void act({ type: "finish" }); }, [act]);
  const selectItem = useCallback((id: string | null) => {
    setSelectedItemId(id);
    setStatus(id ? `${EP01.items[id]!.name} 선택됨. 사용할 대상을 눌러 주세요.` : "");
  }, []);
  const api: PlayApi = { view, act, open: setModal, close, selectedItemId, selectItem, leave };

  const turn = useCallback((delta: number) => {
    const next = SCENE_ORDER[(SCENE_ORDER.indexOf(sceneRef.current) + delta + SCENE_ORDER.length) % SCENE_ORDER.length]!;
    sceneRef.current = next;
    setSceneId(next); setStatus("");
  }, []);
  /** Leaving mid-run loses nothing: where the player stands and the time so far are saved first. */
  const quit = () => { collect(); void flush().then(onQuit); };
  const [saving, setSaving] = useState(false);
  /** A save the player asked for. Every action is saved anyway; this also saves the scene and the time, and says so. */
  async function save() {
    if (saving) return;
    setSaving(true); collect();
    const saved = await flush(true);
    setSaving(false);
    setStatus(saved ? client.persistent() ? `저장했어요 · ${formatTime(new Date().toISOString())}` : STORAGE_NOTE : "저장하지 못했어요. 연결을 확인하고 다시 눌러 주세요.");
  }
  // The other three walls are fetched up front, so turning the room never waits for a picture.
  useEffect(() => { for (const src of Object.values(MYSTERY_ART.rooms)) if (src) new Image().src = src; }, []);
  const modalOpen = !!modal;
  useEffect(() => {
    if (modalOpen) return;
    const key = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || document.querySelector("dialog[open]")) return;
      if (event.key === "ArrowLeft") { event.preventDefault(); turn(-1); }
      else if (event.key === "ArrowRight") { event.preventDefault(); turn(1); }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [modalOpen, turn]);

  async function pick(hotspotId: string) {
    const hotspot = EP01.hotspots.find(entry => entry.id === hotspotId)!;
    const revisit = viewRef.current.run.inspectedIds.includes(hotspotId);
    if (!selectedItemId) {
      const result = await act({ type: "inspect", hotspotId });
      if (result) { setStatus(""); setModal({ kind: "inspect", hotspotId, revisit, gains: gainsOf(result.outcome) }); }
      return;
    }
    const itemName = EP01.items[selectedItemId]!.name;
    const used = await act({ type: "useItem", itemId: selectedItemId, target: { kind: "hotspot", id: hotspotId } });
    if (!used) return;
    if (!used.outcome.ok) {
      setStatus(used.outcome.reason === "unmet" ? `${hotspot.label}: 아직은 이 아이템을 쓸 수 없어요.` : `${hotspot.label}: 이 아이템은 여기에 쓸 수 없어요.`);
      return;
    }
    const looked = await act({ type: "inspect", hotspotId });
    const gains = gainsOf(used.outcome), more = looked ? gainsOf(looked.outcome) : { items: [], evidence: [] };
    setSelectedItemId(null); setStatus("");
    const note = used.outcome.solved.map(id => used.view.solvedNotes[id]).filter(Boolean).join(" ") || (used.outcome.changed ? `사용한 아이템: ${itemName}` : undefined);
    setModal({ kind: "inspect", hotspotId, revisit, gains: { items: [...gains.items, ...more.items], evidence: [...gains.evidence, ...more.evidence] }, note });
  }

  const scene = EP01.scenes[sceneId], index = SCENE_ORDER.indexOf(sceneId);
  const before = EP01.scenes[SCENE_ORDER[(index + 3) % 4]!], after = EP01.scenes[SCENE_ORDER[(index + 1) % 4]!];
  const hotspots = EP01.hotspots.filter(hotspot => hotspot.sceneId === sceneId);
  const solved = (id: "p1" | "p2" | "p4" | "p5") => run.solvedPuzzleIds.includes(id);
  const panelOpen = !view.missing.p5.includes("usedKeys");
  const badges: Record<string, string | undefined> = { east_drawer: solved("p1") ? "열림" : undefined, west_safe: solved("p2") ? "열림" : undefined,
    north_door: solved("p5") ? "잠금 해제" : panelOpen ? "패널 열림" : undefined };
  const unread = run.evidenceIds.filter(id => !run.readClueIds.includes(id)).length;
  const selected = selectedItemId ? EP01.items[selectedItemId] : null;
  const introPage = modal?.kind === "intro" ? EP01.intro[modal.page]! : null;
  const title = !modal ? "" : modal.kind === "intro" ? introPage!.title : modal.kind === "inspect" ? EP01.hotspotText[modal.hotspotId]!.title
    : modal.kind === "clue" ? view.clues[modal.clueId]?.name ?? "기록" : TITLE[modal.kind]!;
  const viewKey = !modal ? "" : modal.kind === "inspect" ? `inspect:${modal.hotspotId}` : modal.kind === "clue" ? `clue:${modal.clueId}` : modal.kind === "intro" ? `intro:${modal.page}`
    : modal.kind === "notebook" ? "notebook" : modal.kind;

  return <PlayShell label="예굼탐정단" theme={{ background: "linear-gradient(180deg, #33241b 0%, #4a3527 100%)" }} onClose={quit}
    top={<div className="mystery-top"><strong>{scene.name}</strong>
      <small>{persistent ? <>자동 저장 <time dateTime={new Date(run.updatedAt).toISOString()}>{formatTime(new Date(run.updatedAt).toISOString())}</time></> : scene.caption}</small></div>}
    right={<>{!persistent && <span className="mystery-top-chip" title={STORAGE_NOTE}>저장 안 됨</span>}
      <button type="button" className="mystery-save" disabled={saving} onClick={() => void save()}>{saving ? "저장 중…" : "저장"}</button></>}
    stage={{ width: 400, height: 300, content: <RoomScene sceneId={sceneId} name={scene.name} hotspots={hotspots} badges={badges} reveal={reveal}
      clock={EP01.clock} usingItem={selected?.name ?? null} onPick={id => void pick(id)} /> }}
    bottom={<div className="mystery-bottom">
      <div className="mystery-nav" role="group" aria-label="방향 이동">
        <button type="button" onClick={() => turn(-1)} aria-label={`왼쪽으로 돌기: ${before.name}`}><span aria-hidden="true">◀</span> {before.name}</button>
        <strong aria-live="polite">{scene.name}</strong>
        <button type="button" onClick={() => turn(1)} aria-label={`오른쪽으로 돌기: ${after.name}`}>{after.name} <span aria-hidden="true">▶</span></button>
      </div>
      <div className="mystery-targets">
        <div className="mystery-targets-head"><span id="mystery-targets-title">조사 대상</span>
          <button type="button" className="mystery-toggle" aria-pressed={reveal} onClick={() => setReveal(value => !value)}>조사할 곳 표시</button></div>
        <ul aria-labelledby="mystery-targets-title">
          {hotspots.map(hotspot => <li key={hotspot.id}><button type="button" onClick={() => void pick(hotspot.id)}>
            {hotspot.label}{badges[hotspot.id] && <em>{badges[hotspot.id]}</em>}</button></li>)}
        </ul>
      </div>
      {selected && selectedItemId && <div className="mystery-using">
        <ItemIcon glyph={selected.glyph} size={28} /><span>사용할 아이템 <strong>{selected.name}</strong></span>
        <button type="button" onClick={() => selectItem(null)}>해제</button>
      </div>}
      <p className="mystery-status" role="status">{status || (!persistent ? STORAGE_NOTE : "")}</p>
      <div className="mystery-tools" role="group" aria-label="도구">
        <button type="button" onClick={() => setModal({ kind: "inventory" })}>가방<em>{run.inventoryIds.length}</em></button>
        <button type="button" onClick={() => setModal({ kind: "notebook", tab: "clues" })}>수첩{unread > 0 && <em className="is-new" aria-label={`안 읽은 기록 ${unread}개`}>{unread}</em>}</button>
        <button type="button" onClick={() => setModal({ kind: "deduction" })}>추리{solved("p4") && <em>해결</em>}</button>
        <button type="button" onClick={() => setModal({ kind: "hint" })}>힌트</button>
      </div>
    </div>}>
    {modal && <MysteryDialog title={title} viewKey={viewKey} onClose={close}>
      {modal.kind === "intro" && introPage && <div className="mystery-inspect">
        {modal.page === 0 ? introPage.lines.map(line => <p key={line}>{line}</p>) : <ol className="mystery-howto">{introPage.lines.map(line => <li key={line}>{line}</li>)}</ol>}
        {"quote" in introPage && introPage.quote && <blockquote className="mystery-paper">{introPage.quote}</blockquote>}
        {modal.page < EP01.intro.length - 1
          ? <button type="button" className="primary-button" onClick={() => setModal({ kind: "intro", page: modal.page + 1 })}>다음</button>
          : <button type="button" className="primary-button" onClick={close}>조사 시작</button>}
        {replayed && modal.page < EP01.intro.length - 1 && <button type="button" className="text-button" onClick={close}>건너뛰기</button>}
      </div>}
      {modal.kind === "inspect" && <InspectDialog key={viewKey} modal={modal} api={api} />}
      {modal.kind === "inventory" && <Inventory api={api} />}
      {modal.kind === "notebook" && <EvidenceNotebook modal={modal} api={api} />}
      {modal.kind === "clue" && <ClueDialog key={viewKey} modal={modal} api={api} />}
      {modal.kind === "deduction" && <DeductionPanel api={api} />}
      {modal.kind === "hint" && <HintPanel api={api} />}
      {modal.kind === "leave" && <div className="mystery-inspect">
        <p>{EP01.door.leaveNotice}</p>
        <button type="button" className="primary-button" onClick={close}>계속 조사</button>
        <button type="button" className="text-button" onClick={() => void act({ type: "finish" })}>나가기</button>
      </div>}
    </MysteryDialog>}
    {children}
  </PlayShell>;
}
