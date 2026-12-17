import { useCallback, useEffect, useRef, useState } from "react";
import { stepMark } from "../../shared/mystery/engine";
import { SCENE_ORDER, type MysteryAction, type MysteryView, type PuzzleId, type SceneId } from "../../shared/mystery/types";
import { PlayShell } from "../components/PlayShell";
import { formatTime } from "../format";
import { HowToLine, ItemIcon, artOf } from "./art";
import { AudioControls, useInvestigationSound } from "./AudioControls";
import type { MysteryClient } from "./client";
import { DeductionPanel } from "./DeductionPanel";
import { MysteryDialog } from "./Dialog";
import type { EpisodePublic } from "./episodes/types";
import { ClueDialog, EvidenceNotebook } from "./EvidenceNotebook";
import { HintPanel } from "./HintPanel";
import { InspectDialog } from "./InspectDialog";
import { Inventory } from "./Inventory";
import { gainsOf, itemName, type Modal, type PlayApi } from "./play-model";
import { RoomScene } from "./RoomScene";

export const STORAGE_NOTE = "현재 기기에 저장되지 않아요. 화면을 닫으면 진행이 사라져요.";
const messageOf = (error: unknown, fallback: string) => (error instanceof Error && error.message ? error.message : fallback);
const TITLE: Partial<Record<Modal["kind"], string>> = { inventory: "가방", notebook: "수첩", deduction: "최종 추리", hint: "힌트", leave: "지금 나갈까요?" };

/** The full-screen investigation. Progress is saved by the client after every
 * accepted action; active play time is added in batches, never while hidden. */
export function Play({ episode, client, view, intro, replayed, persistent, onView, onConflict, onFinished, onQuit, children }: {
  episode: EpisodePublic; client: MysteryClient; view: MysteryView; intro: boolean; replayed: boolean; persistent: boolean;
  onView: (view: MysteryView) => void; onConflict: () => void; onFinished: (view: MysteryView) => void; onQuit: () => void; children?: React.ReactNode;
}) {
  const { run } = view;
  const { sound } = useInvestigationSound();
  const [sceneId, setSceneId] = useState<SceneId>(run.sceneId);
  const [modal, setModal] = useState<Modal | null>(intro ? { kind: "intro", page: 0 } : null);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [reveal, setReveal] = useState(false);
  const [status, setStatus] = useState("");
  const handlers = useRef({ onView, onConflict, onFinished }); handlers.current = { onView, onConflict, onFinished };
  const viewRef = useRef(view); viewRef.current = view;
  const live = useRef(true);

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
  // Saves and actions share the same revision. Read the latest revision only after the preceding write finishes.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const enqueue = useCallback(<T,>(work: () => Promise<T>): Promise<T> => {
    const next = queue.current.then(work);
    queue.current = next.catch(() => undefined);
    return next;
  }, []);
  /** Saves the scene in view and the play time so far. Returns false when it could not be saved. */
  const flush = useCallback((force = false): Promise<boolean> => enqueue(async () => {
    const addActiveMs = takeTime(), sceneId = sceneRef.current;
    if (!force && !addActiveMs && sceneId === viewRef.current.run.sceneId) return true;
    try {
      const result = await client.keep({ sceneId, addActiveMs, force }, run.runId);
      if (result.status === "ok") {
        if (live.current) handlers.current.onView(result.view);
      } else {
        clock.current.pending += addActiveMs;
        if (live.current && result.status === "conflict") handlers.current.onConflict();
      }
      return result.status === "ok";
    } catch {
      // Not saved (no connection): the time is kept for the next save.
      clock.current.pending += addActiveMs;
      return false;
    }
  }), [client, enqueue, run.runId]);
  useEffect(() => {
    live.current = true;
    clock.current.last = performance.now(); clock.current.hidden = document.hidden;
    // Turning the room and the passing of time are saved together once a minute; every action saves at once.
    const timer = window.setInterval(() => { collect(); if (clock.current.sinceSave >= 60_000) void flush(); }, 1000);
    // Leaving the page: count up to this moment, save, and count nothing until it is back.
    const visibility = () => { collect(); if (document.hidden) void flush(); };
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", visibility);
    return () => { live.current = false; clearInterval(timer); document.removeEventListener("visibilitychange", visibility); window.removeEventListener("pagehide", visibility); collect(); void flush(); };
  }, [collect, flush]);

  /** Actions run one after another, so a quick second press never overtakes the first. */
  const act = useCallback<PlayApi["act"]>((action: MysteryAction) => {
    return enqueue(async () => {
      collect();
      const addActiveMs = takeTime();
      try {
        const result = await client.act(action, crypto.randomUUID(), { sceneId: sceneRef.current, addActiveMs }, run.runId);
        if (result.status !== "ok") {
          clock.current.pending += addActiveMs;
          if (live.current && result.status === "conflict") handlers.current.onConflict();
          return null;
        }
        if (live.current) {
          sound.feedback(action, result.outcome);
          if (result.view.ending) handlers.current.onFinished(result.view); else handlers.current.onView(result.view);
        }
        return { outcome: result.outcome, view: result.view };
      } catch (failure) {
        clock.current.pending += addActiveMs;
        setStatus(messageOf(failure, "연결하지 못했어요. 잠시 후 다시 시도해 주세요."));
        return null;
      }
    });
  }, [client, collect, enqueue, run.runId, sound]);

  const close = useCallback(() => setModal(null), []);
  const leave = useCallback(() => { if (viewRef.current.leaveNotice) setModal({ kind: "leave" }); else void act({ type: "finish" }); }, [act]);
  const selectItem = useCallback((id: string | null) => {
    setSelectedItemId(id);
    setStatus(id ? `${itemName(viewRef.current, id)} 선택됨. 사용할 대상을 눌러 주세요.` : "");
  }, []);
  const api: PlayApi = { episode, view, act, open: setModal, close, selectedItemId, selectItem, leave };

  const turn = useCallback((delta: number) => {
    const next = SCENE_ORDER[(SCENE_ORDER.indexOf(sceneRef.current) + delta + SCENE_ORDER.length) % SCENE_ORDER.length]!;
    sound.effect("click");
    sceneRef.current = next;
    setSceneId(next); setStatus("");
  }, [sound]);
  /** Leaving mid-run loses nothing: where the player stands and the time so far are saved first. */
  const quit = async () => {
    collect();
    if (await flush()) onQuit();
    else setStatus("진행을 저장하지 못했어요. 연결을 확인하고 다시 시도해 주세요.");
  };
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
  useEffect(() => { for (const src of Object.values(artOf(episode.episodeId).rooms)) if (src) new Image().src = src; }, [episode.episodeId]);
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
    const hotspot = episode.hotspots.find(entry => entry.id === hotspotId)!;
    const revisit = viewRef.current.run.inspectedIds.includes(hotspotId);
    if (!selectedItemId) {
      const result = await act({ type: "inspect", hotspotId });
      if (result) { setStatus(""); setModal({ kind: "inspect", hotspotId, revisit, gains: gainsOf(result.outcome) }); }
      return;
    }
    const usedName = itemName(viewRef.current, selectedItemId);
    const used = await act({ type: "useItem", itemId: selectedItemId, target: { kind: "hotspot", id: hotspotId } });
    if (!used) return;
    if (!used.outcome.ok) {
      setStatus(used.outcome.reason === "unmet" ? `${hotspot.label}: 아직은 이 아이템을 쓸 수 없어요.` : `${hotspot.label}: 이 아이템은 여기에 쓸 수 없어요.`);
      return;
    }
    const looked = await act({ type: "inspect", hotspotId });
    const gains = gainsOf(used.outcome), more = looked ? gainsOf(looked.outcome) : { items: [], evidence: [] };
    setSelectedItemId(null); setStatus("");
    const note = used.outcome.solved.map(id => used.view.solvedNotes[id]).filter(Boolean).join(" ") || (used.outcome.changed ? `사용한 아이템: ${usedName}` : undefined);
    setModal({ kind: "inspect", hotspotId, revisit, gains: { items: [...gains.items, ...more.items], evidence: [...gains.evidence, ...more.evidence] }, note });
  }

  const scene = episode.scenes[sceneId], index = SCENE_ORDER.indexOf(sceneId);
  const before = episode.scenes[SCENE_ORDER[(index + 3) % 4]!], after = episode.scenes[SCENE_ORDER[(index + 1) % 4]!];
  const hotspots = episode.hotspots.filter(hotspot => hotspot.sceneId === sceneId);
  const solved = (id: PuzzleId) => run.solvedPuzzleIds.includes(id);
  /** A short word beside a place whose puzzle has moved on: opened, solved, or how far its steps have got. */
  const badges: Record<string, string | undefined> = {};
  for (const hotspot of hotspots) {
    const shown = episode.views[hotspot.id]!, widget = shown.widget;
    if (!widget || !("puzzleId" in widget)) continue;
    const done = solved(widget.puzzleId);
    if (shown.exit) badges[hotspot.id] = done ? "잠금 해제" : shown.exit.needsUse && !view.missing[widget.puzzleId].includes("usedKeys") ? "패널 열림" : undefined;
    else if (done) badges[hotspot.id] = widget.kind === "code" ? "열림" : "해결";
    if (widget.kind === "steps" && !done) {
      const count = widget.steps.filter(step => run.marks.includes(stepMark(widget.puzzleId, step.id))).length;
      if (count) badges[hotspot.id] = `${count}/${widget.steps.length}`;
    }
  }
  const unread = run.evidenceIds.filter(id => !run.readClueIds.includes(id)).length;
  const selected = selectedItemId ? view.items[selectedItemId] ?? null : null;
  const introPage = modal?.kind === "intro" ? episode.intro[modal.page]! : null;
  const title = !modal ? "" : modal.kind === "intro" ? introPage!.title : modal.kind === "inspect" ? episode.views[modal.hotspotId]!.title
    : modal.kind === "clue" ? view.clues[modal.clueId]?.name ?? "기록" : TITLE[modal.kind]!;
  const viewKey = !modal ? "" : modal.kind === "inspect" ? `inspect:${modal.hotspotId}` : modal.kind === "clue" ? `clue:${modal.clueId}` : modal.kind === "intro" ? `intro:${modal.page}`
    : modal.kind === "notebook" ? "notebook" : modal.kind;

  return <PlayShell label="예굼탐정단" theme={{ background: "linear-gradient(180deg, #33241b 0%, #4a3527 100%)" }} onClose={quit}
    top={<div className="mystery-top"><strong>{scene.name}</strong>
      <small>{persistent ? <>자동 저장 <time dateTime={new Date(run.updatedAt).toISOString()}>{formatTime(new Date(run.updatedAt).toISOString())}</time></> : <span className="mystery-top-chip" title={STORAGE_NOTE}>저장 안 됨</span>}</small></div>}
    right={<><AudioControls compact />
      <button type="button" className="mystery-save" disabled={saving} onClick={() => void save()}>{saving ? "저장 중…" : "저장"}</button></>}
    stage={{ width: 400, height: 300, content: <RoomScene episodeId={episode.episodeId} sceneId={sceneId} name={scene.name} hotspots={hotspots} badges={badges} reveal={reveal}
      clock={episode.clock} usingItem={selected?.name ?? null} onPick={id => void pick(id)} /> }}
    bottom={<div className="mystery-bottom">
      <p className="mystery-goal"><span>목표</span>{episode.goal}</p>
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
        <button type="button" onClick={() => { sound.effect("page"); setModal({ kind: "notebook", tab: "clues" }); }}>수첩{unread > 0 && <em className="is-new" aria-label={`안 읽은 기록 ${unread}개`}>{unread}</em>}</button>
        <button type="button" onClick={() => setModal({ kind: "deduction" })}>추리{solved("p4") && <em>해결</em>}</button>
        <button type="button" onClick={() => setModal({ kind: "hint" })}>힌트</button>
      </div>
    </div>}>
    {modal && <MysteryDialog title={title} viewKey={viewKey} onClose={close}>
      {modal.kind === "intro" && introPage && <div className="mystery-inspect">
        {introPage.list ? <ol className="mystery-howto">{introPage.lines.map((line, index) => <li key={line}><HowToLine index={index} text={line} /></li>)}</ol> : introPage.lines.map(line => <p key={line}>{line}</p>)}
        {introPage.quote && <blockquote className="mystery-paper">{introPage.quote}</blockquote>}
        {modal.page === 0 && <AudioControls />}
        {modal.page < episode.intro.length - 1
          ? <button type="button" className="primary-button" onClick={() => { sound.effect("page"); setModal({ kind: "intro", page: modal.page + 1 }); }}>다음</button>
          : <button type="button" className="primary-button" onClick={close}>조사 시작</button>}
        {replayed && modal.page < episode.intro.length - 1 && <button type="button" className="text-button" onClick={close}>건너뛰기</button>}
      </div>}
      {modal.kind === "inspect" && <InspectDialog key={viewKey} modal={modal} api={api} />}
      {modal.kind === "inventory" && <Inventory api={api} />}
      {modal.kind === "notebook" && <EvidenceNotebook modal={modal} api={api} />}
      {modal.kind === "clue" && <ClueDialog key={viewKey} modal={modal} api={api} />}
      {modal.kind === "deduction" && <DeductionPanel api={api} />}
      {modal.kind === "hint" && <HintPanel api={api} />}
      {modal.kind === "leave" && <div className="mystery-inspect">
        <p>{view.leaveNotice === "unread" ? "수첩에 아직 읽지 않은 기록이 있어요. 지금 나가도 사건 해결은 완료돼요." : episode.leaveNotice}</p>
        <button type="button" className="primary-button" onClick={close}>계속 조사</button>
        <button type="button" className="text-button" onClick={() => void act({ type: "finish" })}>나가기</button>
      </div>}
    </MysteryDialog>}
    {children}
  </PlayShell>;
}
