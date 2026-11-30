import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { totalsOf } from "../../shared/mystery/engine";
import { SCENE_ORDER, type Ending, type MysteryAction, type SceneId } from "../../shared/mystery/types";
import { PlayShell } from "../components/PlayShell";
import { Toolbar } from "../components/UI";
import { LaunchDialog } from "../launch-gift";
import { CoverArt, EndingArt, ItemIcon, type SceneState } from "../mystery/art";
import { DeductionPanel } from "../mystery/DeductionPanel";
import { MysteryDialog } from "../mystery/Dialog";
import { EP01 } from "../mystery/episodes/ep01.public";
import { ClueDialog, EvidenceNotebook } from "../mystery/EvidenceNotebook";
import { HintPanel } from "../mystery/HintPanel";
import { InspectDialog } from "../mystery/InspectDialog";
import { Inventory } from "../mystery/Inventory";
import { createLocalMysteryClient, recordKey, saveKey, type EpisodeRecord, type LoadResult, type MysteryClient, type MysteryView, type StorageLike } from "../mystery/local-client";
import { gainsOf, type Modal, type PlayApi } from "../mystery/play";
import { RoomScene } from "../mystery/RoomScene";
import "../mystery/mystery.css";

/** localStorage, or null where the browser refuses it (private mode, blocked storage). */
function deviceStorage(): StorageLike | null {
  try { return window.localStorage; } catch { return null; }
}
const clockText = (ms: number) => {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}분 ${String(seconds % 60).padStart(2, "0")}초`;
};
const ENDING_NAME: Record<Ending, string> = { normal: "일반 탈출", true: "트루 탈출" };
const STORAGE_NOTE = "현재 기기에 저장되지 않아요. 화면을 닫으면 진행이 사라져요.";

/** 예굼탐정단: lobby → play → ending. `ownerKey` keeps each player's save (and
 * the preview's) apart; the parent remounts this screen when it changes. */
export function Mystery({ ownerKey, onBack }: { ownerKey: string; onBack: () => void }) {
  const client = useMemo<MysteryClient>(() => createLocalMysteryClient({ ownerKey, storage: deviceStorage(), now: () => Date.now(), newId: () => crypto.randomUUID() }), [ownerKey]);
  const [loaded, setLoaded] = useState<LoadResult | null>(null);
  const [record, setRecord] = useState<EpisodeRecord>({ endings: {} });
  const [view, setView] = useState<MysteryView | null>(null);
  const [phase, setPhase] = useState<"lobby" | "play" | "ending">("lobby");
  const [intro, setIntro] = useState(false);
  const [confirmNew, setConfirmNew] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [persistent, setPersistent] = useState(true);
  const phaseRef = useRef(phase); phaseRef.current = phase;

  const reload = useCallback(async () => {
    const [next, records] = [await client.load(), await client.records()];
    setLoaded(next); setRecord(records); setPersistent(client.persistent());
    setView(next.status === "ready" ? next.view : null);
    return next;
  }, [client]);
  useEffect(() => { void reload(); }, [reload]);
  // Another tab wrote this save: never overwrite it. While playing, ask to load the latest.
  useEffect(() => {
    const changed = (event: StorageEvent) => {
      if (event.key !== null && event.key !== saveKey(ownerKey) && event.key !== recordKey(ownerKey)) return;
      if (phaseRef.current === "play") { if (client.changedElsewhere()) setConflict(true); }
      else void reload().then(next => { if (phaseRef.current === "ending" && !(next.status === "ready" && next.view.ending)) setPhase("lobby"); });
    };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, [client, ownerKey, reload]);

  async function begin() {
    setConfirmNew(false);
    const next = await client.start();
    setView(next); setLoaded({ status: "ready", view: next }); setPersistent(client.persistent());
    setIntro(true); setPhase("play");
  }
  async function loadLatest() {
    setConflict(false);
    const next = await reload();
    if (!(next.status === "ready" && next.view.run.status === "playing")) setPhase(next.status === "ready" && next.view.ending ? "ending" : "lobby");
  }
  const toLobby = () => { setPhase("lobby"); void reload(); };
  const replayed = Object.keys(record.endings).length > 0;
  /** The lobby shows the run as last saved by the play view, not as first loaded. */
  const current: LoadResult | null = loaded?.status === "ready" && view ? { status: "ready", view } : loaded;

  return <section className="mystery-page">
    <Toolbar title="예굼탐정단" onBack={phase === "ending" ? toLobby : onBack} />
    {phase === "ending" && view?.ending
      ? <EndingView view={view} record={record} onAgain={() => void begin()} onLobby={toLobby} />
      : <Lobby loaded={current} record={record} persistent={persistent}
        onContinue={() => { setIntro(false); setPhase("play"); }} onResult={() => setPhase("ending")}
        onNew={() => (current?.status === "ready" && current.view.run.status === "playing" ? setConfirmNew(true) : void begin())} />}
    {phase === "play" && view && view.run.status === "playing" && <Play key={view.run.runId} client={client} view={view} intro={intro} replayed={replayed} persistent={persistent}
      onView={next => { setView(next); setPersistent(client.persistent()); }} onConflict={() => setConflict(true)}
      onFinished={next => { setView(next); setPhase("ending"); void client.records().then(setRecord); }} onQuit={toLobby}>
      {conflict && <ConflictDialog onLoad={() => void loadLatest()} />}
    </Play>}
    {confirmNew && <LaunchDialog title="새로 시작할까요?" onClose={() => setConfirmNew(false)} className="mystery-confirm">
      <p>지금까지의 진행이 지워져요. 이미 본 엔딩 기록은 그대로 남아요.</p>
      <button type="button" className="primary-button" onClick={() => void begin()}>새로 시작</button>
      <button type="button" className="text-button" onClick={() => setConfirmNew(false)}>취소</button>
    </LaunchDialog>}
  </section>;
}

function ConflictDialog({ onLoad }: { onLoad: () => void }) {
  return <LaunchDialog title="다른 곳에서 진행이 바뀌었어요" onClose={onLoad} className="mystery-confirm">
    <p>다른 탭이나 창에서 이 사건을 진행했어요. 그 진행을 덮어쓰지 않았어요. 최신 상태를 불러온 뒤 이어서 조사해 주세요.</p>
    <button type="button" className="primary-button" onClick={onLoad}>최신 상태 불러오기</button>
  </LaunchDialog>;
}

function Lobby({ loaded, record, persistent, onContinue, onNew, onResult }: {
  loaded: LoadResult | null; record: EpisodeRecord; persistent: boolean; onContinue: () => void; onNew: () => void; onResult: () => void;
}) {
  const run = loaded?.status === "ready" ? loaded.view.run : null;
  return <>
    <section className="mystery-lobby card" aria-label="에피소드">
      <div className="mystery-cover"><CoverArt /></div>
      <div className="mystery-lobby-head">
        <span className="pill yellow">{EP01.number}</span><span className="pill muted">시제품</span>
        <h2>{EP01.title}</h2>
        <p>{EP01.tagline}</p>
      </div>
      <dl className="mystery-facts">
        <div><dt>인원</dt><dd>1인</dd></div><div><dt>예상 시간</dt><dd>{EP01.estimate}</dd></div><div><dt>난이도</dt><dd>쉬움~보통</dd></div>
      </dl>
      {!loaded ? <p className="mystery-lobby-note" role="status">진행 기록을 불러오는 중…</p>
        : loaded.status === "corrupt" ? <p className="form-message error" role="alert">진행을 읽지 못했어요. 새로 시작할 수 있어요.</p>
        : loaded.status === "outdated" ? <p className="mystery-lobby-note" role="status">게임 내용이 바뀌어서 이전 진행은 이어갈 수 없어요. 새로 시작해 주세요. 이미 본 엔딩 기록은 그대로예요.</p>
        : run?.status === "playing" ? <p className="mystery-lobby-note" role="status">조사 중 · 플레이 시간 {clockText(run.elapsedActiveMs)} · 기록 {run.evidenceIds.length}개</p>
        : run ? <p className="mystery-lobby-note" role="status">지난 조사를 마쳤어요 · {ENDING_NAME[run.ending!]}</p> : null}
      {loaded && <div className="mystery-lobby-actions">
        {run?.status === "playing" && <button type="button" className="primary-button" onClick={onContinue}>이어하기</button>}
        {run?.status === "completed" && <button type="button" className="primary-button" onClick={onResult}>결과 보기</button>}
        <button type="button" className={run ? "secondary-button" : "primary-button"} onClick={onNew}>{run?.status === "completed" ? "다시 조사하기" : run ? "새로 시작" : "조사 시작"}</button>
      </div>}
      {loaded && !persistent && <p className="mystery-lobby-note is-warning" role="status">{STORAGE_NOTE}</p>}
    </section>
    <section className="mystery-endings card" aria-label="완료한 엔딩">
      <h2>완료한 엔딩</h2>
      <ul>{(["normal", "true"] as const).map(ending => {
        const done = record.endings[ending];
        return <li key={ending} className={done ? "is-done" : ""}>
          <strong>{done ? ENDING_NAME[ending] : "???"}</strong>
          <small>{done ? `최고 기록 ${clockText(done.bestMs)} · 힌트 ${done.hintSteps}단계 · 오답 ${done.wrongAttempts}번` : "아직 보지 못한 엔딩"}</small>
        </li>;
      })}</ul>
    </section>
    <details className="mystery-guide card"><summary>게임 방법</summary><ol>
      {EP01.intro[1]!.lines.map(line => <li key={line}>{line}</li>)}
      <li>시간 제한도, 게임 오버도 없어요. 틀려도 다시 시도할 수 있고, 진행은 이 기기에 자동으로 저장돼요.</li>
      <li>시제품이라 골드나 랭킹 점수는 없어요.</li>
    </ol></details>
  </>;
}

function EndingView({ view, record, onAgain, onLobby }: { view: MysteryView; record: EpisodeRecord; onAgain: () => void; onLobby: () => void }) {
  const ending = view.ending!, totals = totalsOf(view.run);
  const count = Object.keys(record.endings).length;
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
    <div className="mystery-ending-records">
      <h3>얻은 기록 {totals.evidence}개</h3>
      <ul>{view.run.evidenceIds.map(id => <li key={id}>{view.clues[id]?.name ?? id}</li>)}</ul>
    </div>
    <p className="mystery-lobby-note">지금까지 본 엔딩 {count}/2</p>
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
  const flush = useCallback(async (extra: { sceneId?: SceneId } = {}) => {
    const addActiveMs = clock.current.pending;
    clock.current.pending = 0; clock.current.sinceSave = 0;
    if (!addActiveMs && !extra.sceneId) return;
    const result = await client.keep({ ...extra, addActiveMs });
    if (result.status === "ok") handlers.current.onView(result.view);
    else if (result.status === "conflict") handlers.current.onConflict();
  }, [client]);
  useEffect(() => {
    clock.current.last = performance.now(); clock.current.hidden = document.hidden;
    const timer = window.setInterval(() => { collect(); if (clock.current.sinceSave >= 15_000) void flush(); }, 1000);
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
      await flush();
      const result = await client.act(action, crypto.randomUUID());
      if (result.status !== "ok") { if (result.status === "conflict") handlers.current.onConflict(); return null; }
      if (result.view.ending) handlers.current.onFinished(result.view); else handlers.current.onView(result.view);
      return { outcome: result.outcome, view: result.view };
    });
    queue.current = next.catch(() => null);
    return next;
  }, [client, flush]);

  const close = useCallback(() => setModal(null), []);
  const leave = useCallback(() => { if (viewRef.current.leaveNotice) setModal({ kind: "leave" }); else void act({ type: "finish" }); }, [act]);
  const selectItem = useCallback((id: string | null) => {
    setSelectedItemId(id);
    setStatus(id ? `${EP01.items[id]!.name} 선택됨. 사용할 대상을 눌러 주세요.` : "");
  }, []);
  const api: PlayApi = { view, act, open: setModal, close, selectedItemId, selectItem, leave };

  const sceneRef = useRef(sceneId);
  const turn = useCallback((delta: number) => {
    const next = SCENE_ORDER[(SCENE_ORDER.indexOf(sceneRef.current) + delta + SCENE_ORDER.length) % SCENE_ORDER.length]!;
    sceneRef.current = next;
    setSceneId(next); setStatus("");
    void flush({ sceneId: next });
  }, [flush]);
  /** Leaving mid-run loses nothing: the time so far is saved first. */
  const quit = () => { collect(); void flush().then(onQuit); };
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
  const state: SceneState = { drawerOpen: solved("p1"), safeOpen: solved("p2"), panelOpen, doorOpen: solved("p5"),
    cardTaken: run.inspectedIds.includes("north_case"), torchTaken: run.inspectedIds.includes("east_underdesk"), noteTaken: run.inspectedIds.includes("south_sofa") };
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
    top={<div className="mystery-top"><strong>{scene.name}</strong><small>{scene.caption}</small></div>}
    right={!persistent ? <span className="mystery-top-chip" title={STORAGE_NOTE}>저장 안 됨</span> : undefined}
    stage={{ width: 400, height: 300, content: <RoomScene sceneId={sceneId} name={scene.name} hotspots={hotspots} badges={badges} reveal={reveal}
      clock={EP01.clock} state={state} usingItem={selected?.name ?? null} onPick={id => void pick(id)} /> }}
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
