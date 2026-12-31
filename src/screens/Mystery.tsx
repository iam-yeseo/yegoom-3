import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { MYSTERY_RULES, mysteryRewardGold, mysteryStars } from "../../shared/balance";
import { totalsOf } from "../../shared/mystery/engine";
import { NO_PROGRESS, type BoardEntry, type Ending, type EpisodeProgress, type EpisodeStatus, type MysteryView, type SeasonState } from "../../shared/mystery/types";
import { api } from "../api";
import { BottomBar } from "../components/BottomBar";
import { Cover } from "../components/Cover";
import { FactRow, InfoRow, PersonRow } from "../components/Page";
import { Segmented, segmentPanel, Toolbar, useDisplayNameLookup } from "../components/UI";
import { formatDateTime } from "../format";
import { LaunchDialog } from "../launch-gift";
import { CoverArt, EndingArt, HowToLine } from "../mystery/art";
import type { LoadResult, MysteryClient, MysterySeason } from "../mystery/client";
import { EPISODES_PUBLIC, SEASONS, seasonOf, type Season } from "../mystery/episodes";
import { HOW_TO, type EpisodePublic } from "../mystery/episodes/types";
import { AudioControls, EpisodeAudio, useInvestigationSound } from "../mystery/AudioControls";
import { encore } from "../mystery/listening";
import { Listen } from "../mystery/SoundSample";
import { Play, STORAGE_NOTE } from "../mystery/Play";
import { createServerSeason } from "../mystery/server-client";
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
const messageOf = (error: unknown, fallback: string) => (error instanceof Error && error.message ? error.message : fallback);
const gold = (amount: number) => `${amount.toLocaleString("ko-KR")}G`;
function Stars({ episodeId }: { episodeId: string }) {
  const stars = mysteryStars(episodeId);
  return <span className="mystery-stars" role="img" aria-label={`난이도 별 ${MYSTERY_RULES.maxStars}개 중 ${stars}개`}>{"★".repeat(stars)}<i>{"★".repeat(MYSTERY_RULES.maxStars - stars)}</i></span>;
}
interface Viewer { username: string; displayName: string }
const OPEN_KEY = "yegoom:mystery:open-episode";

/** 예굼탐정단: the season's list of episodes, and one episode at a time (lobby →
 * play → ending). Signed in, the Worker judges and keeps every run; the preview
 * judges and saves in this browser. `ownerKey` keeps each player's runs (and
 * the preview's) apart; the parent remounts this screen when it changes. */
export function Mystery({ ownerKey, demo, viewer, onBack, onRewarded }: {
  ownerKey: string; demo: boolean; viewer: Viewer; onBack: () => void;
  /** Gold was paid for a first clear: read the balance again (signed in only). */
  onRewarded?: () => void;
}) {
  const [season, setSeason] = useState<MysterySeason | null>(null);
  const [state, setState] = useState<SeasonState | null>(null);
  // The episode in view is remembered for this tab, so a reload comes back to it rather than to the list.
  const [episodeId, setEpisodeId] = useState<string | null>(() => { try { return sessionStorage.getItem(OPEN_KEY); } catch { return null; } });
  const [seasonId, setSeasonId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const viewerRef = useRef(viewer); viewerRef.current = viewer;
  useEffect(() => { try { if (episodeId) sessionStorage.setItem(OPEN_KEY, episodeId); else sessionStorage.removeItem(OPEN_KEY); } catch { /* the list is shown next time */ } }, [episodeId]);

  // The preview's client carries the answers, so it is fetched only for the preview.
  useEffect(() => {
    let live = true;
    if (!demo) setSeason(createServerSeason({ newId: () => crypto.randomUUID(),
      api: { season: () => api.mysterySeason(ownerKey), state: id => api.mystery(id, ownerKey),
        start: input => api.startMysteryRun(input, ownerKey), act: input => api.actMystery(input, ownerKey), keep: input => api.keepMystery(input, ownerKey) } }));
    // Closed (FEATURES.mystery): this branch is removed when the app is built, and the file with it.
    else if (import.meta.env.VITE_MYSTERY_OPEN) void import("../mystery/local-client").then(module => {
      let storage: Storage | null = null;
      // Private mode or blocked storage: play goes on in memory.
      try { storage = window.localStorage; } catch { /* stays null */ }
      if (live) setSeason(module.createLocalSeason({ ownerKey, storage, now: () => Date.now(), newId: () => crypto.randomUUID(), viewer: viewerRef.current }));
    }, () => { if (live) setError("게임을 불러오지 못했어요. 연결을 확인해 주세요."); });
    return () => { live = false; };
  }, [demo, ownerKey]);

  const reload = useCallback(async () => {
    if (!season) return;
    try { setState(await season.season()); setError(""); }
    catch (failure) { setError(messageOf(failure, "에피소드 목록을 불러오지 못했어요.")); }
  }, [season]);
  useEffect(() => { void reload(); }, [reload]);

  const episode = EPISODES_PUBLIC.find(entry => entry.episodeId === episodeId);
  const next = episode ? EPISODES_PUBLIC[EPISODES_PUBLIC.indexOf(episode) + 1] : undefined;
  const statusOf = (id: string) => state?.episodes.find(entry => entry.episodeId === id);
  /** An episode can be opened when it is unlocked and, for signed-in players, released. */
  const open = (status: EpisodeStatus | undefined) => !!status && status.unlocked && (demo || status.released);
  // A remembered episode is shown only once the season says it may be opened (never a locked or unreleased one).
  if (season && episode && state && (open(statusOf(episode.episodeId)) || !state.canPlay && (demo || !!statusOf(episode.episodeId)?.released))) return <EpisodeAudio key={episode.episodeId} season={seasonOf(episode.episodeId).id}>
    <Episode episode={episode} client={season.episode(episode.episodeId)} demo={demo} viewer={viewer}
    next={next && open(statusOf(next.episodeId)) ? next : undefined} last={seasonOf(episode.episodeId).episodes.at(-1) === episode}
    onChanged={() => void reload()} onRewarded={onRewarded} onNext={id => setEpisodeId(id)} onBack={() => { setEpisodeId(null); void reload(); }} />
  </EpisodeAudio>;

  /** The case to go on with: one being investigated, or the first one still unsolved. */
  const caseOf = (season: Season) => {
    const unsolved = season.episodes.filter(entry => !statusOf(entry.episodeId)?.progress.firstClear);
    return unsolved.find(entry => statusOf(entry.episodeId)?.run === "playing") ?? unsolved.find(entry => open(statusOf(entry.episodeId))) ?? unsolved[0] ?? season.episodes.at(-1)!;
  };
  // The season with something to do comes first; a tap on a tab holds from then on.
  const shown = SEASONS.find(entry => entry.id === seasonId)
    ?? SEASONS.find(entry => { const id = caseOf(entry).episodeId; return open(statusOf(id)) && !statusOf(id)?.progress.firstClear; })
    ?? [...SEASONS].reverse().find(entry => entry.episodes.some(item => open(statusOf(item.episodeId)))) ?? SEASONS[0]!;
  return <section className="page mystery-page">
    <Toolbar title="예굼탐정단" onBack={onBack} />
    <div className="page-body">
      <Segmented panelId="mystery-season" label="시즌" value={shown.id} onChange={setSeasonId} options={SEASONS.map(entry => ({ value: entry.id, label: entry.title }))} />
      {error && <p className="form-message error" role="alert">{error} <button type="button" className="mystery-inline-button" onClick={() => void reload()}>다시 불러오기</button></p>}
      {!state && !error && <p className="page-note" role="status">에피소드 목록을 불러오는 중…</p>}
      {state && !state.canPlay && <p className="page-note" role="status">운영자는 조사하지 않아요. 에피소드를 열어 친구들의 리더보드를 볼 수 있어요.</p>}
      <div {...segmentPanel("mystery-season", shown.id)} className="segment-stack">
        <SeasonCases key={shown.id} season={shown} current={caseOf(shown)} state={state} demo={demo} viewer={viewer} statusOf={statusOf} open={open} onOpen={setEpisodeId} />
      </div>
    </div>
  </section>;
}

/** A season: the case to go on with as a big card, the others one line each. */
function SeasonCases({ season, current, state, demo, viewer, statusOf, open, onOpen }: {
  season: Season; current: EpisodePublic; state: SeasonState | null; demo: boolean; viewer: Viewer;
  statusOf: (id: string) => EpisodeStatus | undefined; open: (status: EpisodeStatus | undefined) => boolean; onOpen: (episodeId: string) => void;
}) {
  const playable = state?.canPlay ?? true;
  const cases = season.episodes.map(entry => {
    // A server still on a previous season may not list the new episodes yet.
    const status = statusOf(entry.episodeId) ?? { episodeId: entry.episodeId, released: false, unlocked: false, run: "none", progress: NO_PROGRESS };
    const released = demo || status.released, { firstClear } = status.progress;
    const [tone, label] = !state ? ["grey", "확인 중"] : !released ? ["grey", "준비 중"] : !status.unlocked && playable ? ["grey", "잠김"]
      : firstClear ? ["mint", "해결"] : status.run === "playing" ? ["lavender", "조사 중"] : ["peach", "새 사건"];
    return { entry, status, released, canOpen: open(status) || !playable && released, firstClear, tone, label };
  });
  const now = cases.find(item => item.entry === current)!, rest = cases.filter(item => item !== now);
  const solved = cases.filter(item => item.firstClear).length;
  const groups = [{ title: "다음 사건", items: rest.filter(item => !item.firstClear) }, { title: "해결한 사건", items: rest.filter(item => item.firstClear) }].filter(group => group.items.length);
  /** Season 1's photo opens once that season's hidden endings are all found. */
  const trueCount = cases.filter(item => item.status.progress.endingsSeen.includes("true")).length, galleryOpen = trueCount === cases.length;
  return <>
    <header className="mystery-season"><h2>{season.subtitle}</h2><p>{season.about}</p></header>
    <Cover className="mystery-episode is-current" label={`${season.title} 지금 사건`} height={180} picture={<CoverArt episodeId={current.episodeId} />}
      left={<span className={`tab-chip ${now.tone} left`}>{now.label}</span>} right={<span className="tab-chip mint right">{current.estimate}</span>}
      title={current.title} line={<span className="mystery-case-line">{current.number} <Stars episodeId={current.episodeId} /></span>}
      onOpen={now.canOpen ? () => onOpen(current.episodeId) : undefined} openLabel={`${current.number} ${current.title} 열기`} />
    {state && groups.map((group, index) => <section key={group.title} className="card tab-card mystery-cases" aria-label={group.title}>
      <div className="tab-card-head"><h2>{group.title}</h2>{index === 0 && <span>{solved} / {cases.length}편 해결</span>}</div>
      <ol className="person-list" aria-label={`${season.title} ${group.title}`}>{group.items.map(({ entry, status, canOpen, firstClear, tone, label }) => <li key={entry.episodeId}>
        <button type="button" className={`mystery-episode${canOpen ? "" : " is-locked"}`} disabled={!canOpen} onClick={() => onOpen(entry.episodeId)}>
          <span className="mystery-episode-cover"><CoverArt episodeId={entry.episodeId} /></span>
          <span className="mystery-episode-text"><strong>{entry.title}</strong>
            <small>{entry.number} <Stars episodeId={entry.episodeId} />{firstClear && <span>{spanText(firstClear.elapsedMs)} · 엔딩 {status.progress.endingsSeen.length}/2</span>}</small></span>
          <em className={`tab-chip ${tone}`}>{label}</em>
        </button>
      </li>)}</ol>
    </section>)}
    <section className="card setting-list" aria-label="도움말">
      <InfoRow label="게임 방법"><ol className="rule-list">
        {HOW_TO.map((line, index) => <li key={line}><HowToLine index={index} text={line} /></li>)}
        <li>시간 제한도, 게임 오버도 없어요. 틀려도 다시 시도할 수 있어요.</li>
        <li>진행은 조사할 때마다 자동으로 저장돼요. 화면 위의 [저장]을 눌러 직접 저장할 수도 있어요. 게임을 꺼도 저장한 곳에서 이어서 할 수 있어요.</li>
        <li>에피소드마다 처음 클리어한 기록만 리더보드에 올라가요. 클리어한 뒤에도 다시 플레이할 수 있지만 기록과 보상은 바뀌지 않아요.</li>
        <li>처음 클리어하면 난이도 별 하나에 {gold(MYSTERY_RULES.goldPerStar)}씩 한 번 받아요.</li>
        {demo && <li>미리보기에서는 진행과 기록이 이 기기에만 남고 보상은 없어요.</li>}
      </ol></InfoRow>
      {state && season.gallery && <InfoRow label="함께 찍은 사진" value={`${trueCount} / ${cases.length}장`}>
        <div className={`mystery-gallery${galleryOpen ? " is-open" : ""}`}>{galleryOpen
          ? <><div className="mystery-photo" role="img" aria-label={`여섯 사건을 함께한 사람들의 사진. 가운데 이름표에 ${viewer.displayName}라고 적혀 있다.`}>
            <span aria-hidden="true">모모 · 보리 · 두두 · 나루 · 소라 · 산타 · 토리 · 여울 · 가온</span><b>{viewer.displayName}</b></div>
            <p className="rule-text">{season.title}의 숨은 이야기를 모두 찾았어요. 이름표의 빈칸에는 탐정의 이름을 적었어요.</p></>
          : <p className="rule-text">{season.title} 여섯 편의 숨은 이야기를 모두 찾으면 열려요. 지금까지 {trueCount}편을 찾았어요.</p>}</div>
      </InfoRow>}
    </section>
    {state && <BottomBar label="사건 조사">
      <button type="button" className="primary-button" disabled={!now.canOpen} onClick={() => onOpen(current.episodeId)}>
        {!now.released ? "준비 중이에요" : !playable ? "친구들 기록 보기" : !now.canOpen ? "앞 시즌을 마치면 열려요" : now.firstClear ? "기록 보기" : now.status.run === "playing" ? "이어서 조사하기" : "사건 조사하기"}
      </button>
    </BottomBar>}
  </>;
}

/** One episode: its lobby with the board, the play view and the ending. */
function Episode({ episode, client, demo, viewer, next, last, onChanged, onRewarded, onNext, onBack }: {
  episode: EpisodePublic; client: MysteryClient; demo: boolean; viewer: Viewer; next?: EpisodePublic; last: boolean;
  onChanged: () => void; onRewarded?: () => void; onNext: (episodeId: string) => void; onBack: () => void;
}) {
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
  const { sound } = useInvestigationSound();
  useEffect(() => { if (phase === "lobby") sound.stop(); }, [phase, sound]);
  const starting = useRef(false);
  const phaseRef = useRef(phase); phaseRef.current = phase;

  const sync = useCallback(() => { setProgress(client.progress()); setBoard(client.board()); setPersistent(client.persistent()); }, [client]);
  const reload = useCallback(async (): Promise<LoadResult | null> => {
    try {
      const result = await client.load();
      setLoaded(result); sync(); setError("");
      setView(result.status === "ready" ? result.view : null);
      return result;
    } catch (failure) { setError(messageOf(failure, "진행 기록을 불러오지 못했어요.")); return null; }
  }, [client, sync]);
  useEffect(() => { void reload(); }, [reload]);
  // The preview's save lives in this browser: another tab may write it. Never
  // overwrite that; while playing, ask to load the latest instead.
  useEffect(() => {
    if (!demo) return;
    const changed = (event: StorageEvent) => {
      if (event.key !== null && !event.key.startsWith("yegoom:mystery:v1:")) return;
      if (phaseRef.current === "play") { if (client.changedElsewhere()) setConflict(true); }
      else void reload().then(result => { if (phaseRef.current === "ending" && !(result?.status === "ready" && result.view.ending)) setPhase("lobby"); });
    };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, [client, demo, reload]);

  async function begin() {
    if (starting.current) return;
    sound.start();
    starting.current = true; setConfirmNew(false); setBusy(true);
    try {
      const started = await client.start();
      setView(started); setLoaded({ status: "ready", view: started }); sync(); setError("");
      setIntro(true); setPhase("play");
    } catch (failure) { sound.stop(); setError(messageOf(failure, "새 조사를 시작하지 못했어요.")); setPhase("lobby"); }
    finally { starting.current = false; setBusy(false); }
  }
  async function loadLatest() {
    setConflict(false);
    const result = await reload();
    if (!(result?.status === "ready" && result.view.run.status === "playing")) setPhase(result?.status === "ready" && result.view.ending ? "ending" : "lobby");
  }
  const toLobby = () => { setPhase("lobby"); void reload(); };
  const replayed = progress.endingsSeen.length > 0;
  /** The lobby shows the run as last saved by the play view, not as first loaded. */
  const current: LoadResult | null = loaded?.status === "ready" && view ? { status: "ready", view } : loaded;

  return <section className="page mystery-page">
    <Toolbar title={phase === "ending" ? "조사 결과" : episode.number} onBack={phase === "ending" ? toLobby : onBack} />
    {phase === "ending" && view?.ending
      ? <EndingView episode={episode} view={view} progress={progress} player={viewer.displayName} next={next} last={last} onAgain={() => void begin()} onLobby={toLobby} onNext={onNext} />
      : <Lobby episode={episode} loaded={current} progress={progress} board={board} me={viewer.username} persistent={persistent} canPlay={client.canPlay()} demo={demo}
        error={error} busy={busy} onRetry={() => void reload()}
        onContinue={() => { sound.start(); setIntro(false); setPhase("play"); }} onResult={() => { sound.start(); setPhase("ending"); }}
        onNew={() => (current?.status === "ready" && current.view.run.status === "playing" ? setConfirmNew(true) : void begin())} />}
    {phase === "play" && view && view.run.status === "playing" && <Play key={view.run.runId} episode={episode} client={client} view={view} intro={intro} replayed={replayed} persistent={persistent}
      onView={updated => { setView(updated); setPersistent(client.persistent()); }} onConflict={() => setConflict(true)}
      onFinished={finished => {
        setView(finished); setPhase("ending"); sync(); onChanged();
        const first = client.progress().firstClear;
        if (first?.runId === finished.run.runId && first.rewardGold > 0) onRewarded?.();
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

function Lobby({ episode, loaded, progress, board, me, persistent, canPlay, demo, error, busy, onRetry, onContinue, onNew, onResult }: {
  episode: EpisodePublic; loaded: LoadResult | null; progress: EpisodeProgress; board: BoardEntry[]; me: string; persistent: boolean; canPlay: boolean; demo: boolean;
  error: string; busy: boolean; onRetry: () => void; onContinue: () => void; onNew: () => void; onResult: () => void;
}) {
  const run = loaded?.status === "ready" ? loaded.view.run : null;
  const { firstClear, firstStartedAt } = progress;
  const note = (children: ReactNode, tone = "") => <p className={`mystery-lobby-note ${tone}`} role={tone ? "note" : "status"}>{children}</p>;
  return <div className="page-body">
    <Cover className="mystery-lobby" label="에피소드" height={201} picture={<CoverArt episodeId={episode.episodeId} />}
      left={<span className="tab-chip lavender left">{episode.number}</span>} right={<span className="tab-chip mint right">{episode.estimate}</span>}
      title={episode.title} line={episode.tagline}>
      <FactRow label="사건 정보" facts={[["인원", "1인"], ["난이도", <Stars key="stars" episodeId={episode.episodeId} />], ["첫 클리어 보상", demo ? "미리보기는 없음" : gold(mysteryRewardGold(episode.episodeId))]]} />
      {error && <p className="form-message error" role="alert">{error} <button type="button" className="mystery-inline-button" onClick={onRetry}>다시 불러오기</button></p>}
      {!loaded ? !error && note("진행 기록을 불러오는 중…")
        : !canPlay ? note("운영자는 조사하지 않아요. 친구들의 리더보드만 볼 수 있어요.")
        : loaded.status === "corrupt" ? <p className="form-message error" role="alert">진행을 읽지 못했어요. 새로 시작할 수 있어요.</p>
        : loaded.status === "outdated" ? note("게임 내용이 바뀌어서 이전 진행은 이어갈 수 없어요. 새로 시작해 주세요. 이미 본 엔딩과 리더보드 기록은 그대로예요.")
        : run?.status === "playing" ? note(<><strong>조사 중</strong> · 플레이 시간 {clockText(run.elapsedActiveMs)} · 기록 {run.evidenceIds.length}개<br />마지막 저장 {at(run.updatedAt)}</>)
        : run ? note("지난 조사를 마쳤어요.") : null}
      {loaded && canPlay && note(firstClear ? "이미 클리어한 에피소드예요. 다시 플레이할 수 있지만 리더보드와 보상에는 반영되지 않아요."
        : <>{firstStartedAt !== null ? `처음 시작 ${at(firstStartedAt)}. ` : ""}리더보드 시간은 처음 조사를 시작한 순간부터 클리어할 때까지 흐르고, 게임을 꺼 둔 시간도 포함돼요.</>, "is-after")}
      {loaded && !persistent && <p className="mystery-lobby-note is-warning" role="status">{STORAGE_NOTE}</p>}
      <AudioControls />
    </Cover>
    <Board board={board} me={me} demo={demo} />
    <section className="mystery-endings card tab-card" aria-label="완료한 엔딩">
      <div className="tab-card-head"><h2>완료한 엔딩</h2><span>{progress.endingsSeen.length} / 2</span></div>
      <ul>{(["normal", "true"] as const).map((ending: Ending, index) => {
        const done = progress.endingsSeen.includes(ending);
        return <li key={ending} className={done ? "is-done" : ""}>
          <strong>{done ? `엔딩 ${index + 1}` : "???"}</strong>
          <small>{done ? firstClear?.ending === ending ? "처음 클리어한 엔딩" : "다시 플레이해서 본 엔딩" : "아직 보지 못한 엔딩"}</small>
        </li>;
      })}</ul>
    </section>
    {loaded && canPlay && <BottomBar label="조사">
      {run && <button type="button" className="secondary-button" disabled={busy} onClick={onNew}>{run.status === "completed" ? "다시 조사하기" : "새로 시작"}</button>}
      {run?.status === "playing" ? <button type="button" className="primary-button" onClick={onContinue}>이어하기</button>
        : run ? <button type="button" className="primary-button" onClick={onResult}>결과 보기</button>
        : <button type="button" className="primary-button" disabled={busy} onClick={onNew}>조사 시작</button>}
    </BottomBar>}
  </div>;
}

/** Who has cleared the episode, fastest first. Only a player's first clear is listed. */
function Board({ board, me, demo }: { board: BoardEntry[]; me: string; demo: boolean }) {
  const name = useDisplayNameLookup();
  return <section className="mystery-board card tab-card" aria-label="리더보드">
    <div className="tab-card-head"><h2>리더보드</h2><span>{demo ? "미리보기는 내 기록만" : "처음 클리어까지 걸린 시간"}</span></div>
    {!board.length ? <p className="list-empty">아직 클리어한 탐정이 없어요. 첫 번째가 되어 보세요!</p>
      : <ol className="person-list">{board.map((entry, index) => <PersonRow key={entry.username} username={entry.username} place={index + 1} me={entry.username === me}
        name={name(entry.username) || entry.displayName} detail={<>{at(entry.clearedAt)}<br />힌트 {entry.hintSteps}단계 · 오답 {entry.wrongAttempts}번</>}
        side={spanText(entry.elapsedMs)} />)}</ol>}
  </section>;
}

function EndingView({ episode, view, progress, player, next, last, onAgain, onLobby, onNext }: {
  episode: EpisodePublic; view: MysteryView; progress: EpisodeProgress; player: string; next?: EpisodePublic; last: boolean;
  onAgain: () => void; onLobby: () => void; onNext: (episodeId: string) => void;
}) {
  const ending = view.ending!, totals = totalsOf(view.run);
  const first = progress.firstClear, registered = first?.runId === view.run.runId;
  const named = (line: string) => line.replaceAll("{player}", player);
  return <div className="page-body">
    <section className="mystery-ending card tab-card" aria-label="조사 결과">
      <div className="mystery-ending-art"><EndingArt episodeId={episode.episodeId} ending={ending.id} /></div>
      <AudioControls />
      <span className={`tab-chip ${ending.id === "true" ? "yellow" : "peach"}`}>{ending.title}</span>
      <h2>사건 종료</h2>
      <p className="mystery-ending-text">{ending.text}</p>
      {ending.scene.length > 0 && <div className="mystery-scene-lines">{ending.scene.map(line => <p key={line}>{named(line)}</p>)}</div>}
      {episode.episodeId === "ep18" && <Listen excerpt={encore(ending.id === "true")} />}
      <FactRow label="내 조사" facts={[["플레이 시간", clockText(totals.elapsedActiveMs)], ["힌트", `${totals.hintSteps}단계`], ["오답", `${totals.wrongAttempts}번`]]} />
      {registered && first ? <p className="mystery-registered" role="status"><strong>리더보드에 등록됐어요</strong>
        처음 시작부터 클리어까지 {spanText(first.elapsedMs)}{first.rewardGold > 0 && ` · 보상 +${gold(first.rewardGold)}`}</p>
        : <p className="mystery-registered is-replay" role="status"><strong>다시 플레이한 기록이에요</strong>리더보드와 보상에는 반영되지 않아요. 처음 클리어한 기록이 그대로 남아 있어요.</p>}
      <div className="mystery-ending-records">
        <h3>얻은 기록 {totals.evidence}개</h3>
        <ul>{view.run.evidenceIds.map(id => <li key={id}>{view.clues[id]?.name ?? id}</li>)}</ul>
      </div>
      <p className="mystery-lobby-note">지금까지 본 엔딩 {progress.endingsSeen.length}/2</p>
    </section>
    {view.bridge && <section className="mystery-bridge card tab-card" aria-label="다음 사건으로">
      <span className="tab-chip lavender">이어지는 이야기</span>
      <h2>{view.bridge.title}</h2>
      {view.bridge.quote && <blockquote className="mystery-paper">{view.bridge.quote}</blockquote>}
      {view.bridge.lines.map(line => <p key={line}>{named(line)}</p>)}
    </section>}
    {last && <section className="mystery-bridge card tab-card is-finale" aria-label="시즌 종료">
      <span className="tab-chip yellow">사건 해결</span>
      <h2>예굼탐정단 {seasonOf(episode.episodeId).title}</h2>
      <p>{seasonOf(episode.episodeId).subtitle}</p>
    </section>}
    <div className="mystery-ending-actions">
      {next && <button type="button" className="small-button" onClick={onAgain}>다시 조사하기</button>}
      <button type="button" className="small-button grey" onClick={onLobby}>에피소드 로비로</button>
    </div>
    <BottomBar label="다음">
      {next ? <button type="button" className="primary-button" onClick={() => onNext(next.episodeId)}>다음 사건: {next.number} {next.title}</button>
        : <button type="button" className="primary-button" onClick={onAgain}>다시 조사하기</button>}
    </BottomBar>
  </div>;
}
