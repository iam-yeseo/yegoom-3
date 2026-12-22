import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BINGO_RULES } from "../../shared/balance";
import { CELLS, bingoMarks, bingoWordsProblem, completedLines, BINGO_LINES, randomBingoBoard, usableBingoWords } from "../../shared/bingo";
import type { AdminBingoConfig } from "../../shared/admin";
import { BINGO_CHOICES, BINGO_ITEMS, bingoHandLimit } from "../../shared/bingo-plus";
import type { BingoAction, BingoCreateInput, BingoGameView, BingoInput, BingoItem, BingoPollResponse, BingoResponse, BingoState, BingoSummary, CatchmindPlayer, LedgerEntry, User } from "../../shared/types";
import { api, ApiFailure, refusedByServer } from "../api";
import { previewBingo } from "../bingo-preview";
import { useGameViewer } from "./use-game-viewer";
import { Avatar, Segmented, Toolbar, honorific, useDisplayNameLookup } from "../components/UI";
import { ItemEvents, ItemGuide, ItemHand, StartingItems, TargetPicker } from "./BingoItems";
import "../bingo.css";

/** What the home row needs, taken from the board the screen already holds. */
function summaryOf(state: BingoState, me: string): BingoSummary {
  const game = state.game, short = (player: CatchmindPlayer | null | undefined) => (player ? { username: player.username, displayName: player.displayName } : null);
  const live = game?.status === "filling" || game?.status === "playing";
  return {
    status: !game || game.status === "cancelled" ? "idle" : game.status, topic: game && game.status !== "cancelled" ? game.topic : null,
    leader: short(live ? game!.leader : state.leader), turn: short(game?.status === "playing" ? game.turn : null),
    winner: short(game?.status === "ended" ? game.seats.find(seat => seat.rank === 1)?.player : null),
    joined: !!game?.seats.some(seat => seat.player.id === me), players: game?.seats.length ?? 0,
  };
}
const minutesLeft = (until: number, now: number) => Math.max(1, Math.ceil((until - now) / 60_000));

export function Bingo({ user, onBack, demo = false, previewConfig, onSummary, onPreviewChange, onScored, onAccountChanged }: {
  user: User; onBack: () => void; demo?: boolean; previewConfig?: AdminBingoConfig;
  onAccountChanged?: () => void;
  onSummary?: (summary: BingoSummary) => void;
  onPreviewChange?: (summary: BingoSummary, score: number, ledger: LedgerEntry[]) => void;
  /** A place was settled: refresh the reader's score (signed in only). */
  onScored?: () => void;
}) {
  const admin = user.role === "admin";
  const viewer = useMemo<CatchmindPlayer>(() => ({ id: user.id, username: user.username, displayName: user.displayName, photoVersion: user.photoVersion ?? null, character: user.character ?? "axolotl" }),
    [user.id, user.username, user.displayName, user.photoVersion, user.character]);
  const engine = useMemo(() => (demo ? previewBingo(viewer, admin, previewConfig) : null), [demo, viewer, admin, previewConfig]);
  const [snapshot, setSnapshot] = useState<BingoResponse | null>(null);
  const state = snapshot?.bingo;
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [closed, setClosed] = useState(false);
  const [now, setNow] = useState(Date.now());
  const version = useRef<number | null>(null);
  const offset = useRef(0);
  const writing = useRef(false);
  const callbacks = useRef({ onSummary, onPreviewChange, onScored });
  callbacks.current = { onSummary, onPreviewChange, onScored };
  const myPoints = useRef<number | null>(null);
  const withViewer = useGameViewer(user.id, () => {
    version.current = null; myPoints.current = null;
    setSnapshot(null); setError("로그인한 계정을 다시 확인하고 있어요.");
  }, onAccountChanged);

  const apply = useCallback((next: BingoPollResponse) => {
    // An earlier poll may finish after a move. Never put a spent item back.
    if (next.viewerId !== user.id || (version.current !== null && next.version < version.current)) return;
    offset.current = Date.parse(next.serverTime) - Date.now();
    setClosed(next.play.closed); setNow(Date.now() + offset.current);
    if ("unchanged" in next) return;
    version.current = next.version;
    setSnapshot(next);
    const summary = summaryOf(next.bingo, user.id);
    if (engine) callbacks.current.onPreviewChange?.(summary, engine.score, [...engine.ledger]);
    else {
      callbacks.current.onSummary?.(summary);
      // My place in this game was just settled: the weekly score changed.
      const mine = next.bingo.game?.seats.find(seat => seat.player.id === user.id)?.points ?? 0;
      if (myPoints.current !== null && mine > myPoints.current) callbacks.current.onScored?.();
      myPoints.current = mine;
    }
  }, [engine, user.id]);
  const refresh = useCallback(async () => {
    if (writing.current) return;
    try {
      let next = await withViewer("read", () => engine ? engine.read(version.current ?? undefined) : api.bingo(user.id, version.current ?? undefined));
      // A read alone never changes a game. The server rechecks eligibility and
      // version in this repair, so two viewers cannot both pass the lead.
      if (!engine && next && "bingo" in next && next.bingo.needsRecovery && next.bingo.game) {
        const input = { gameId: next.bingo.game.id, expectedVersion: next.version, expectedUserId: user.id };
        next = await withViewer("write", () => api.bingoAction(user.id, "recover", input));
      }
      if (!next) return;
      if (version.current === null) setError("");
      apply(next);
    }
    catch (failure) { if (version.current === null) setError(failure instanceof Error ? failure.message : LOAD_ERROR); }
  }, [apply, engine, withViewer, user.id]);
  // Entry, then a poll while the screen is visible: faster while a game is on.
  const live = state?.game?.status === "filling" || state?.game?.status === "playing";
  useEffect(() => {
    void refresh();
    const tick = () => { if (!document.hidden) void refresh(); };
    const timer = window.setInterval(tick, engine ? 700 : live ? BINGO_RULES.pollIntervalMs : BINGO_RULES.idlePollIntervalMs);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", tick); };
  }, [refresh, live, engine]);

  /** Opening a game reports the AI's words as they arrive (signed in); the preview
   * has no AI, so it only acts the wait out. */
  const create = useCallback(async (input: BingoCreateInput, onProgress: (words: number, of: number) => void) => {
    if (!engine) return api.bingoCreate(user.id, input, onProgress);
    if (!input.words) {
      const count = engine.wordCount;
      for (let words = 0; words < count; words += 5) {
        onProgress(words, count);
        await new Promise(resolve => setTimeout(resolve, words ? 70 : 500));
      }
      onProgress(count, count);
    }
    return engine.mutate("create", input);
  }, [engine, user.id]);
  const act = useCallback(async (action: BingoAction, input: BingoInput, onProgress?: (words: number, of: number) => void): Promise<boolean> => {
    if (writing.current) return false;
    writing.current = true; setBusy(true); setError("");
    try {
      const owned = { ...input, expectedUserId: user.id };
      const next = await withViewer("write", () => action === "create" ? create(owned as BingoCreateInput, onProgress ?? (() => {}))
        : engine ? engine.mutate(action, owned) : api.bingoAction(user.id, action, owned));
      if (!next) return false;
      apply(next);
      return true;
    }
    catch (failure) {
      setError(failure instanceof Error ? failure.message : "요청을 처리하지 못했어요.");
      // The board moved on under this request, or its answer never came: show where it is now.
      if (failure instanceof ApiFailure && (failure.status === 409 || failure.code === "NOT_LEADER" || failure.code === "TIMEOUT")) {
        // Reactivating a waiting leader can change permissions without a board write.
        if (failure.code === "NOT_LEADER") version.current = null;
        writing.current = false;
        void refresh();
      }
      throw failure;
    } finally { writing.current = false; setBusy(false); }
  }, [apply, engine, refresh, create, user.id, withViewer]);
  const attempt = (action: BingoAction, input: BingoInput) => act(action, input).catch(() => false);

  const game = state?.game ?? null;
  const itemCount = live && game ? game.itemCount : state?.itemCount ?? 0;
  return <section className="bingo-page">
    <Toolbar title="빙고 플러스" onBack={onBack} gold={user.gold} />
    {!snapshot || !state ? <p className="bingo-note card">{error || "빙고판을 불러오는 중…"}</p> : <>
      {error && <p className="bingo-error card" role="alert">{error}</p>}
      {live && !game?.plus && <p className="bingo-note card">이번 판은 아이템 없이 진행해요.</p>}
      {game?.status === "filling" && <Filling key={game.id} game={game} state={state} me={user.id} admin={admin} busy={busy} now={now} attempt={attempt} />}
      {game?.status === "playing" && <Playing key={game.id} game={game} state={state} version={snapshot.version} me={user.id} busy={busy} closed={closed} now={now} attempt={attempt} />}
      {!live && <>
        {game?.status === "ended" && <Result game={game} me={user.id} />}
        {game?.status === "cancelled" && <p className="bingo-note card">{game.number}번째 빙고 「{game.topic}」는 {game.startedAt ? "진행할 참가자가 없어 무효가 됐어요." : "리더가 취소했어요."}</p>}
        <Lead state={state} me={user.id} admin={admin} busy={busy} now={now} act={act} attempt={attempt} />
      </>}
      {itemCount > 0 && <ItemGuide />}
      <Rules wordCount={live && game ? game.words.length : state.wordCount} itemCount={itemCount} />
    </>}
  </section>;
}
const LOAD_ERROR = "빙고판을 불러오지 못했어요.";

function Rules({ wordCount, itemCount }: { wordCount: number; itemCount: number }) {
  const plus = itemCount > 0;
  const [first, second, third] = BINGO_RULES.rankScores;
  return <details className="bingo-rules card"><summary>게임 방법 &amp; 점수</summary><ol>
    <li>리더가 주제와 승리 줄 수(3줄 또는 5줄)를 정하면 AI가 주제에 맞는 단어 {wordCount}개를 만들어요. 리더는 판마다 돌아가며 맡아요.</li>
    <li><b>랜덤 채우기</b>를 누르면 단어 {CELLS}개를 무작위로 뽑아 5×5 판을 채워요. 게임 시작 전까지 몇 번이든 다시 섞고 제출할 수 있어요.</li>
    <li>{plus ? `시작 아이템은 ${itemCount}개예요. 엿보기로 볼 수 있는 가로 한 줄 외에는 내 판을 나만 볼 수 있어요.` : "내 판은 끝날 때까지 나만 볼 수 있어요."}</li>
    {plus && <>
      <li>내 차례에 단어를 부르기 전 아이템을 하나 쓸 수 있어요. 빈자리가 있으면 새로 완성한 줄마다 무작위로 하나씩 받아요. 최대 {bingoHandLimit(itemCount)}개까지 보관해요. 아이템으로 목표에 도달해도 바로 등수가 정해져요.</li>
      <li>완성한 줄은 바뀌지 않아요. 공격을 받으면 방어막으로 막았어도 내 다음 차례가 끝날 때까지 추가 공격을 받지 않아요. 엿보기는 공격에 포함되지 않아요.</li>
    </>}
    <li>차례가 오면 내 판에서 단어 하나를 고르고 <b>확정</b>을 눌러요. 그 단어는 같은 단어가 있는 모든 사람의 판에서 지워져요.</li>
    <li>가로·세로·대각선 한 줄이 모두 지워지면 1줄이에요. 정해진 줄 수를 먼저 채운 순서대로 등수가 정해져요. 한 단어로 여럿이 동시에 채우면 그 단어를 지운 사람이 먼저예요.</li>
    <li>1등 {first}점, 2등 {second}점, 3등 {third}점을 등수가 정해지는 순간 바로 받아요. 판을 낸 사람만 받을 수 있어요.</li>
    <li>차례가 10분 넘게 멈춰 있으면 다른 참가자가 차례를 넘길 수 있어요. 밤 11시 50분부터 자정까지는 {plus ? "아이템을 쓰거나 단어를 지울 수 없어요." : "단어를 지울 수 없어요."}</li>
  </ol></details>;
}

/** Between games: the leader names a topic, or everyone waits for them. */
function Lead({ state, me, admin, busy, now, act, attempt }: {
  state: BingoState; me: string; admin: boolean; busy: boolean; now: number;
  act: (action: BingoAction, input: BingoInput, onProgress?: (words: number, of: number) => void) => Promise<boolean>; attempt: (action: BingoAction, input: BingoInput) => void;
}) {
  const name = useDisplayNameLookup();
  /** The AI's progress while a game is being opened: words received so far. */
  const [making, setMaking] = useState<{ words: number; of: number; since: number } | null>(null);
  const [topic, setTopic] = useState("");
  const [lines, setLines] = useState<number>(BINGO_RULES.lineChoices[0]);
  const [manual, setManual] = useState(false);
  const [text, setText] = useState("");
  const pending = useRef<{ key: string; requestId: string } | null>(null);
  const typed = useMemo(() => usableBingoWords(text.split(/[\n,，、]/)), [text]);
  const count = state.wordCount, wordsProblem = bingoWordsProblem(typed, count);
  const skipAt = state.skipAvailableAt ? Date.parse(state.skipAvailableAt) : NaN;
  if (admin) return <p className="bingo-note card">운영자는 빙고에 참여하지 않아요. 진행 중인 판만 볼 수 있어요.</p>;
  if (!state.canCreate) {
    const leader = state.leader;
    return <section className="bingo-card card" aria-label="다음 빙고">
      <h2>다음 빙고를 기다리는 중</h2>
      {leader && <div className="bingo-who"><Avatar username={leader.username} size={38} nameFormat="plain" />
        <p><b>{honorific(name(leader.username, leader.displayName))}</b>이 이번 리더예요. 주제를 정하면 판이 열려요.</p></div>}
      {leader && leader.id !== me && (state.canSkip || now >= skipAt
        ? <button type="button" className="secondary-button" disabled={busy} onClick={() => attempt("skip", { gameId: null, expectedTurnId: leader.id })}>리더 차례 넘기기</button>
        : Number.isFinite(skipAt) && <small className="bingo-hint">{minutesLeft(skipAt, now)}분 뒤부터 리더 차례를 넘길 수 있어요.</small>)}
    </section>;
  }
  const topicReady = topic.trim().length > 0;
  async function open(words?: string[]) {
    const key = JSON.stringify([me, topic, lines, words]);
    if (pending.current?.key !== key) pending.current = { key, requestId: crypto.randomUUID() };
    if (!words) setMaking({ words: 0, of: count, since: Date.now() });
    try {
      const report = (count: number, of: number) => setMaking(current => (current ? { ...current, words: Math.max(current.words, count), of } : current));
      if (await act("create", { requestId: pending.current.requestId, topic, lines, ...(words ? { words } : {}) }, report)) pending.current = null;
    }
    catch (failure) {
      // No AI today (no key, over budget, or it could not answer): the leader writes the words.
      if (failure instanceof ApiFailure && failure.code === "AI_UNAVAILABLE") { setManual(true); pending.current = null; }
      else if (refusedByServer(failure) && !(failure instanceof ApiFailure && failure.code === "CREATE_PENDING")) pending.current = null;
    } finally { setMaking(null); }
  }
  return <section className="bingo-card card" aria-label="새 빙고 열기">
    <h2>{state.leader ? "내가 이번 리더예요" : "첫 빙고를 열어 보세요"}</h2>
    <div className="bingo-intro"><img src="/bingo/tile.webp" alt="" />
      <p className="bingo-hint">AI가 주제에 맞게 만든 단어 {count}개 중 {CELLS}개를 무작위로 뽑아요. {state.itemCount > 0 ? <><b>시작 아이템 {state.itemCount}개</b>로 내 줄을 완성하거나 상대를 방해해 보세요.</> : "이번 판은 아이템 없이 진행해요."}</p></div>
    <label className="bingo-field"><span>주제</span>
      <input type="text" value={topic} maxLength={BINGO_RULES.maxTopicLength} placeholder="예: 분식집 메뉴, 놀이공원, 겨울 하면 생각나는 것" disabled={!!making} onChange={event => setTopic(event.target.value)} /></label>
    <div className="bingo-field"><span>몇 줄을 먼저 채우면 이길까요?</span>
      <Segmented label="승리 줄 수" value={lines} options={BINGO_RULES.lineChoices.map(choice => ({ value: choice, label: `${choice}줄` }))} onChange={setLines} /></div>
    {manual && <label className="bingo-field"><span>단어 직접 적기 ({typed.length}/{count})</span>
      <textarea value={text} rows={6} placeholder={`줄을 바꾸거나 쉼표로 나눠서 ${count}개를 적어 주세요. 단어는 ${BINGO_RULES.maxWordLength}글자까지예요.`} onChange={event => setText(event.target.value)} />
      {typed.length > 0 && wordsProblem && <small className="bingo-hint">{wordsProblem}</small>}</label>}
    {manual
      ? <button type="button" className="primary-button" disabled={busy || !topicReady || !!wordsProblem} onClick={() => void open(typed)}>{busy ? "여는 중…" : "이 단어로 빙고 열기"}</button>
      : making ? <MakingProgress making={making} />
        : <button type="button" className="primary-button" disabled={busy || !topicReady} onClick={() => void open()}>{`AI로 단어 ${count}개 만들기`}</button>}
    <button type="button" className="text-button" disabled={busy} onClick={() => setManual(value => !value)}>{manual ? "AI에게 맡기기" : "단어를 직접 적을래요"}</button>
  </section>;
}

/** How far the AI is with the word list. Before the first word arrives the
 * model is still thinking: that part of the bar creeps forward with time (it
 * is an estimate); from then on the bar follows the words actually received. */
const THINKING_SHARE = 0.2, THINKING_PACE_MS = 6000;
function MakingProgress({ making }: { making: { words: number; of: number; since: number } }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 200); return () => clearInterval(timer); }, []);
  const thinking = THINKING_SHARE * (1 - Math.exp(-(now - making.since) / THINKING_PACE_MS));
  const share = making.words ? THINKING_SHARE + (1 - THINKING_SHARE) * making.words / making.of : thinking;
  const percent = Math.min(99, Math.round(share * 100)), left = making.of - making.words;
  return <div className="bingo-making" role="status" aria-live="polite">
    <div className="bingo-making-head">
      <strong>{making.words ? `단어 ${making.words}/${making.of}개` : "AI가 주제에 맞는 단어를 떠올리는 중…"}</strong>
      <span>{making.words ? (left > 0 ? `${left}개 남았어요` : "판을 여는 중…") : `${percent}%`}</span>
    </div>
    <div className="bingo-making-bar" role="progressbar" aria-label="단어 만들기 진행" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><i style={{ width: `${percent}%` }} /></div>
    <small className="bingo-hint">보통 10초 안팎이면 끝나요. 화면을 닫지 말고 기다려 주세요.</small>
  </div>;
}

function Seats({ game, me, turn }: { game: BingoGameView; me: string; turn?: string | null }) {
  const name = useDisplayNameLookup();
  return <ol className="bingo-seats">{game.seats.map(seat => <li key={seat.player.id} className={`${seat.player.id === me ? "is-me" : ""} ${seat.player.id === turn ? "is-turn" : ""}`}>
    <Avatar username={seat.player.username} size={34} nameFormat="plain" />
    <span className="bingo-seat-name"><strong>{name(seat.player.username, seat.player.displayName)}</strong>
      <small>{game.status === "filling" ? "판 제출 완료" : `${seat.lines}줄 · ${seat.marked}칸 지움`}
        {game.status === "playing" && !seat.rank && seat.protected && <b className="bingo-protected">보호 중</b>}</small></span>
    {seat.rank ? <b className="bingo-rank">{seat.rank}등{seat.points ? <span>+{seat.points}점</span> : null}</b>
      : game.status === "playing" && <b className="bingo-progress">{Math.min(seat.lines, game.lines)}<span>/{game.lines}줄</span></b>}
  </li>)}</ol>;
}

/** A 5x5 board. `called` words are crossed off; cells on a finished line are tinted. */
function Board({ cells, called, stamped, frozen, swapping, selected, onPick, small = false }: {
  cells: (string | null)[]; called?: ReadonlySet<string>; stamped?: string[]; frozen?: string; swapping?: boolean;
  selected?: number[]; onPick?: (index: number) => void; small?: boolean;
}) {
  const marked = bingoMarks(called ?? new Set(), stamped);
  const full = cells.every(cell => cell !== null) ? completedLines(cells as string[], marked) : [];
  const lined = new Set(full.flatMap(line => BINGO_LINES[line]!));
  return <div className={`bingo-board ${small ? "is-small" : ""}`} role="grid" aria-label="빙고판">
    {cells.map((cell, index) => {
      const crossed = !!cell && marked.has(cell), picked = !!selected?.includes(index);
      const icy = cell === frozen && !crossed, stamp = !!cell && stamped?.includes(cell);
      const state = `${crossed ? "is-called" : ""} ${lined.has(index) ? "is-line" : ""} ${picked ? "is-picked" : ""} ${cell ? "" : "is-empty"} ${icy ? "is-frozen" : ""} ${stamp ? "is-stamped" : ""}`;
      const label = icy ? `${cell} · 얼음 땡` : stamp ? `${cell} · 행운의 도장` : undefined;
      return onPick
        ? <button type="button" key={index} role="gridcell" className={`bingo-cell ${state}`} aria-label={label} aria-selected={picked} disabled={swapping ? lined.has(index) : crossed || icy} onClick={() => onPick(index)}>{cell ?? ""}</button>
        : <span key={index} role="gridcell" className={`bingo-cell ${state}`} aria-label={label}>{cell ?? ""}</span>;
    })}
  </div>;
}

/** Shuffles are local until submitted. Only a draw ID and starting items go to the server. */
function Filling({ game, state, me, admin, busy, now, attempt }: {
  game: BingoGameView; state: BingoState; me: string; admin: boolean; busy: boolean; now: number; attempt: (action: BingoAction, input: BingoInput) => Promise<boolean>;
}) {
  const name = useDisplayNameLookup();
  const saved = game.seats.find(seat => seat.player.id === me)?.cells ?? null;
  const [draft, setDraft] = useState<{ shuffleId: string; cells: string[] } | null>(null);
  const [shuffling, setShuffling] = useState(false);
  const [failed, setFailed] = useState(false);
  const cells = draft?.cells ?? saved;
  const savedItems = game.plus?.mine?.hand;
  const [chosenItems, setChosenItems] = useState<BingoItem[] | null>(null);
  const items = chosenItems ?? savedItems ?? (game.itemCount === BINGO_CHOICES.length ? [...BINGO_CHOICES] : []);
  const dirty = !!draft || savedItems?.some((item, i) => item !== items[i]);
  async function shuffle() {
    setShuffling(true); setFailed(false);
    try {
      const shuffleId = crypto.randomUUID();
      setDraft({ shuffleId, cells: await randomBingoBoard(game.words, game.id, me, shuffleId) });
    } catch { setFailed(true); }
    finally { setShuffling(false); }
  }
  async function submit() {
    if (await attempt("board", { gameId: game.id, ...(draft && { shuffleId: draft.shuffleId }), ...(game.plus && { items }) })) {
      setDraft(null); setChosenItems(null);
    }
  }
  const startAt = state.startAvailableAt ? Date.parse(state.startAvailableAt) : NaN;
  const canStart = state.canStart || (!!saved && game.seats.length >= BINGO_RULES.minPlayers && now >= startAt);
  return <>
    <section className="bingo-card card" aria-label="이번 빙고">
      <div className="bingo-head"><strong>「{game.topic}」</strong><span className="bingo-chip">{game.lines}줄 빙고</span></div>
      <p className="bingo-hint">리더 {honorific(name(game.leader.username, game.leader.displayName))} · {game.source === "ai" ? "AI가 만든" : "리더가 적은"} 단어 {game.words.length}개 중 {CELLS}개를 무작위로 뽑아요. {game.plus && `시작 아이템은 ${game.itemCount}개예요. `}모두 판을 내면 바로 시작해요.</p>
      {game.seats.length ? <Seats game={game} me={me} /> : <p className="bingo-hint">아직 판을 낸 사람이 없어요.</p>}
      {canStart ? <button type="button" className="secondary-button" disabled={busy} onClick={() => attempt("start", { gameId: game.id })}>지금 판 낸 사람끼리 시작하기</button>
        : saved && game.seats.length >= BINGO_RULES.minPlayers && Number.isFinite(startAt) && game.leader.id !== me && <small className="bingo-hint">{minutesLeft(startAt, now)}분 뒤부터 기다리지 않고 시작할 수 있어요.</small>}
      {state.canCancel && <button type="button" className="text-button" disabled={busy} onClick={() => attempt("cancel", { gameId: game.id })}>이번 판 취소하기</button>}
    </section>
    {!admin && <section className="bingo-card card" aria-label="내 빙고판 채우기">
      <div className="bingo-head"><strong>내 빙고판</strong><span className="bingo-count">{cells?.length ?? 0}/{CELLS}</span></div>
      <Board cells={cells ?? Array(CELLS).fill(null)} />
      <p className="bingo-hint">{saved && dirty ? "다시 내기 전까지는 먼저 낸 판으로 시작해요." : "게임 시작 전까지 몇 번이든 다시 섞을 수 있어요."}</p>
      {failed && <p className="bingo-error" role="alert">판을 섞지 못했어요. 다시 시도해 주세요.</p>}
      <button type="button" className="secondary-button bingo-shuffle" disabled={busy || shuffling} onClick={shuffle}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 5h2c6 0 8 14 14 14h2m-3-3 3 3-3 3M3 19h2c2 0 3.4-1.5 4.8-3.5M14.2 8.5C15.6 6.5 17 5 19 5h2m-3-3 3 3-3 3"/>
        </svg>
        {cells ? "다시 섞기" : "랜덤 채우기"}
      </button>
      {game.plus && <StartingItems count={game.itemCount} items={items} disabled={busy} onChange={setChosenItems} />}
      <button type="button" className="primary-button" disabled={busy || shuffling || !cells || !dirty || items.length !== game.itemCount} onClick={submit}>
        {busy ? "내는 중…" : saved ? (dirty ? "고친 판 다시 내기" : "판을 냈어요 · 시작을 기다리는 중") : "이 판으로 내기"}</button>
    </section>}
  </>;
}

interface PlayProps {
  game: BingoGameView; version: number; me: string; busy: boolean; closed: boolean;
  attempt: (action: BingoAction, input: BingoInput) => void;
}
function Playing({ game, state, version, me, busy, closed, now, attempt }: PlayProps & { state: BingoState; now: number }) {
  const name = useDisplayNameLookup();
  const mine = game.seats.find(seat => seat.player.id === me) ?? null;
  const myTurn = state.canCall && !mine?.rank;
  // The submit button sits at the bottom of the item list, far below the turn prompt.
  useEffect(() => { window.scrollTo({ top: 0 }); }, []);
  const last = game.calls[game.calls.length - 1];
  const caller = last ? game.seats.find(seat => seat.player.id === last.by)?.player : null;
  const turn = game.turn;
  const skipAt = state.skipAvailableAt ? Date.parse(state.skipAvailableAt) : NaN;
  const canSkip = !!mine && !!turn && turn.id !== me && (state.canSkip || now >= skipAt);
  return <>
    <section className={`bingo-card card ${myTurn ? "is-my-turn" : ""}`} aria-label="진행 상황">
      <div className="bingo-head"><strong>「{game.topic}」</strong><span className="bingo-chip">{game.lines}줄 빙고</span></div>
      {turn && <div className="bingo-who"><Avatar username={turn.username} size={38} nameFormat="plain" />
        <p role="status" aria-live="polite">{myTurn ? <b>내 차례예요! {game.plus?.mine?.used ? "이제 지울 단어를 골라 주세요." : "지울 단어를 고르고 확정을 눌러 주세요."}</b> : <><b>{honorific(name(turn.username, turn.displayName))}</b>이 지울 단어를 고르는 중이에요.</>}</p></div>}
      {last && <p className="bingo-last">방금 {caller ? honorific(name(caller.username, caller.displayName)) : "누군가"}이 <b>「{last.word}」</b>를 지웠어요.</p>}
      {closed && <p className="bingo-hint">밤 11시 50분부터 자정까지는 잠시 쉬어 가요. 자정에 이어서 해요.</p>}
      {canSkip ? <button type="button" className="secondary-button" disabled={busy} onClick={() => attempt("skip", { gameId: game.id, expectedTurnId: turn!.id, expectedVersion: version })}>기다리던 차례 넘기기</button>
        : mine && turn && turn.id !== me && Number.isFinite(skipAt) && skipAt - now < BINGO_RULES.skipAfterMs - 60_000 && <small className="bingo-hint">{minutesLeft(skipAt, now)}분 뒤부터 이 차례를 넘길 수 있어요.</small>}
    </section>
    {mine?.cells ? <section className="bingo-card card" aria-label="내 빙고판">
      <div className="bingo-head"><strong>내 빙고판</strong><span className="bingo-count">{mine.rank ? `${mine.rank}등 확정` : `${Math.min(mine.lines, game.lines)}/${game.lines}줄`}</span></div>
      <MyBoard key={version} game={game} version={version} cells={mine.cells} me={me} busy={busy} closed={closed} attempt={attempt} myTurn={myTurn} ranked={!!mine.rank} />
    </section> : <p className="bingo-note card">이번 판에는 참여하지 않았어요. 다음 판에서 판을 내 주세요.</p>}
    <section className="bingo-card card" aria-label="참가자">
      <h2>참가자</h2>
      <Seats game={game} me={me} turn={turn?.id} />
      <ItemEvents game={game} />
    </section>
    {game.calls.length > 0 && <section className="bingo-card card" aria-label="지워진 단어">
      <h2>지워진 단어 {game.calls.length}개</h2>
      <div className="bingo-pool is-called">{game.calls.map(call => <span key={call.word} className="bingo-word">{call.word}</span>)}</div>
    </section>}
  </>;
}

/** Choices belong to this exact board version, even if the move keeps the turn. */
function MyBoard({ game, version, cells, me, busy, closed, attempt, myTurn, ranked }: PlayProps & { cells: string[]; myTurn: boolean; ranked: boolean }) {
  const [slot, setSlot] = useState<number | null>(null);
  const [picked, setPicked] = useState<number[]>([]);
  const inventory = game.plus?.mine;
  const item = slot === null ? undefined : inventory?.hand[slot];
  const blocked = busy || closed;
  const onBoard = !item || item === "swap" || item === "stamp";
  const word = picked.length ? cells[picked[0]!] : undefined;
  const request = { gameId: game.id, expectedVersion: version };
  function select(index: number) {
    setPicked(current => current.includes(index) ? current.filter(i => i !== index)
      : item === "swap" && current.length === 1 ? [...current, index] : [index]);
  }
  return <>
    {inventory && !ranked && <ItemHand inventory={inventory} game={game} myTurn={myTurn} disabled={blocked}
      slot={slot} onChange={next => { setSlot(next); setPicked([]); }} />}
    {item && !onBoard && <TargetPicker key={item} game={game} me={me} item={item} disabled={blocked}
      onConfirm={extra => attempt("item", { ...request, item, ...extra })} />}
    <Board cells={cells} called={new Set(game.calls.map(call => call.word))} stamped={inventory?.stamped}
      frozen={inventory?.frozen} swapping={item === "swap"} selected={picked} onPick={myTurn && !blocked && onBoard ? select : undefined} />
    {myTurn && onBoard && (item
      ? <button type="button" className="primary-button" disabled={blocked || picked.length !== (item === "swap" ? 2 : 1)}
        onClick={() => attempt("item", { ...request, item, cells: picked })}>{BINGO_ITEMS[item].name} 사용하기</button>
      : <button type="button" className="primary-button" disabled={blocked || !word} onClick={() => word && attempt("call", { ...request, word })}>
        {busy ? "지우는 중…" : word ? `「${word}」 지우기 확정` : "지울 단어를 골라 주세요"}</button>)}
  </>;
}

function Result({ game, me }: { game: BingoGameView; me: string }) {
  const called = useMemo(() => new Set(game.calls.map(call => call.word)), [game.calls]);
  const mine = game.seats.find(seat => seat.player.id === me);
  return <section className="bingo-card card" aria-label="지난 빙고 결과">
    <div className="bingo-head"><strong>{game.number}번째 빙고 「{game.topic}」</strong><span className="bingo-chip">{game.lines}줄 빙고</span></div>
    {mine?.rank === 1 && <img className="bingo-result-art" src="/bingo/result.webp" alt="" />}
    <p className="bingo-hint">{mine?.rank ? `${mine.rank}등으로 마쳤어요${mine.points ? ` · +${mine.points}점` : ""}.` : "이번 판 결과예요."} 단어 {game.calls.length}개가 지워졌어요.</p>
    <Seats game={game} me={me} />
    <ItemEvents game={game} />
    <details className="bingo-reveal"><summary>모두의 빙고판 보기</summary>
      {game.seats.map(seat => seat.cells && <div key={seat.player.id} className="bingo-reveal-board">
        <small>{seat.player.displayName} · {seat.lines}줄</small><Board cells={seat.cells} called={called} stamped={seat.stamped} small /></div>)}
    </details>
  </section>;
}
