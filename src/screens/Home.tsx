import type { YachtSummary } from "../../shared/yacht";
import type { VaultSummary } from "../../shared/vault";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode, type RefObject } from "react";
import { LAUNCH_GIFT, PLAY_RULES, attendanceRewardLabel } from "../../shared/balance";
import { unreadLabel } from "../../shared/notifications";
import type { StockHomeSummary } from "../../shared/stock-types";
import type { ArcadeSummary, BingoSummary, CatchmindSummary, ClawSummary, FreeThrowSummary, GameState, KujiSummary, LottoNotice, SantaSummary, SubwaySummary, ToiletSummary } from "../../shared/types";
import { useAttendance } from "../attendance";
import { useServerOffset } from "../clock";
import { Avatar, CharacterSprite, Chevron, PersonName, art, artSrc, preloadSprites, useCharacter, useDisplayNameLookup, type CharState } from "../components/UI";
import { PAUSED, SHORT_NAMES, gameIdOf, gameTodos, soloStatus, togetherStatus, type Todo } from "../home-status";
import { useLaunchGift, waitForAttendanceEffects } from "../launch-gift";
import { advanceNoticeOffset, hasSeenLotto, lottoSeenKey, markLottoSeen, nextKstMidnight, noticeDate } from "../lotto-notice";
import { anim, coinFly, rise, toast, useCountUp, useOnChange } from "../motion";
import { usePlayClosed } from "../play-window";
import { rankSummary, standings, type RankedPlayer, type RankingPlayer } from "../ranking";
import { kstParts } from "../sample";
import { useSantaPhase } from "../santa/summary";
import { StockMark, gameRows, isEvening, stockTint, useSoloRows, type GameRow } from "./GameLists";
import { NOTICES_PATH } from "./notices-path";
import "../home-shop.css";
import "../home.css";

export type HomePlayer = RankingPlayer;
export interface HomeData {
  userId: string;
  username: string;
  displayName: string;
  /** Legacy identity key; attendance itself is provided by the session context. */
  attendanceKey: string;
  gold: number;
  players: HomePlayer[];
  games: GameState[];
  /** Only the serverless preview uses the original example card. */
  kuji: KujiSummary | null;
  catchmind: CatchmindSummary;
  claw: ClawSummary;
  freethrow: FreeThrowSummary;
  santa: SantaSummary;
  subway: SubwaySummary;
  arcade: { curling: ArcadeSummary; penalty: ArcadeSummary };
  vault: VaultSummary;
  bingo: BingoSummary;
  yacht: YachtSummary;
  toilet: ToiletSummary;
  lottoNotice: LottoNotice | null;
  /** null while the market is not open to players. */
  stock: StockHomeSummary | null;
  /** Games the operator has switched off: their rows and tiles say so. */
  gamesOff: readonly string[];
  /** Unread notifications behind the bell in the top right. */
  unreadNotifications: number;
  serverTime: string;
}
type Go = (path: string) => void;

function HomeSection({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return <section className="home-section" aria-label={title}>
    <div className="home-section-title"><h2>{title}</h2>{note && <span>{note}</span>}</div>
    {children}
  </section>;
}

/** Sections left open stay open while the app runs, so a game opened from one
 * of the extra rows is still there on the way back. */
const opened = new Set<string>();
function useExpanded(id: string) {
  const [open, setOpen] = useState(() => opened.has(id));
  const toggle = () => {
    if (open) opened.delete(id); else opened.add(id);
    setOpen(!open);
  };
  return [open, toggle] as const;
}
function ExpandButton({ count, open, dot = false, controls, onClick }: { count: number; open: boolean; dot?: boolean; controls: string; onClick: () => void }) {
  return <button type="button" className="home-expand" aria-expanded={open} aria-controls={controls} onClick={onClick}>
    {open ? "접기" : `${count}개 더 펼치기`}
    {dot && !open && <><i className="home-dot" aria-hidden="true" /><span className="sr-only">할 일 있음</span></>}
    <Chevron direction="right" size={16} width={2.6} />
  </button>;
}
/** Items that stay slide to their new place; the ones that just came rise in. */
function useListMotion(list: RefObject<HTMLElement | null>, keys: string) {
  const places = useRef<Map<Element, number> | null>(null);
  useLayoutEffect(() => {
    const before = places.current;
    places.current = new Map([...(list.current?.children ?? [])].map(item => [item, (item as HTMLElement).offsetTop]));
    if (!before) return;
    let fresh = 0;
    for (const [item, top] of places.current) {
      const from = before.get(item);
      if (from === undefined) rise(item, { delay: Math.min(fresh++, 6) * 30, fill: "backwards" });
      else if (from !== top) anim(item, [{ translate: `0 ${from - top}px` }, { translate: "0 0" }], { dur: 260, fill: "none" });
    }
  }, [list, keys]);
}

/** The result of today's lotto draw, until this account has looked at it. */
function useLottoNotice(data: HomeData): LottoNotice | null {
  const notice = data.lottoNotice;
  const [revision, setRevision] = useState(0);
  const clock = useRef({ sample: "", offset: 0 });
  if (clock.current.sample !== data.serverTime) clock.current = { sample: data.serverTime,
    offset: advanceNoticeOffset(clock.current.sample ? clock.current.offset : null, data.serverTime, Date.now()) };
  const now = Date.now() + clock.current.offset;
  const current = notice?.drawDate === noticeDate(now);
  const key = notice ? lottoSeenKey(data.userId, notice.drawDate) : null;
  useEffect(() => {
    if (!current) return;
    const timer = window.setTimeout(() => setRevision(value => value + 1), Math.max(1, nextKstMidnight(now) - now));
    return () => clearTimeout(timer);
  }, [current, data.serverTime, notice?.drawDate, revision]);
  useEffect(() => {
    const changed = (event: StorageEvent) => { if (event.key === key || event.key === null) setRevision(value => value + 1); };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, [key]);
  return notice && current && !hasSeenLotto(data.userId, notice.drawDate) ? notice : null;
}

type Tile = Pick<GameRow, "path" | "icon" | "image"> & {
  /** The market has a drawn mark instead of a picture. */
  market?: "open" | "closed" };
function TileIcon({ tile }: { tile: Tile }) {
  const fallback = artSrc(tile.icon);
  return <span className="home-icon" style={{ background: tile.market ? stockTint(tile.market === "open") : tile.image?.tint ?? art[tile.icon].tint }}>
    {tile.market ? <StockMark open={tile.market === "open"} />
      : <img className={tile.image ? "picture" : undefined} src={tile.image?.src ?? fallback} alt="" loading="lazy" decoding="async"
        onError={event => { if (!event.currentTarget.src.endsWith(fallback)) event.currentTarget.src = fallback; }} />}
  </span>;
}
function TodoText({ name, sub, urgent = false, alert = false }: { name: string; sub: string; urgent?: boolean; alert?: boolean }) {
  return <span className="todo-text">
    <strong>{name}</strong>
    <small className={urgent || alert ? "urgent" : undefined} role={alert ? "alert" : undefined}>{sub}</small>
  </span>;
}

const TODO_SHOWN = 3;
/** What is waiting for the reader, most urgent first. 출석, the opening gift and
 * a finished lotto draw come before the games: each takes a single tap. */
function TodoCard({ data, todos, tiles, go, onClaimed }: { data: HomeData; todos: Todo[]; tiles: Map<string, GameRow>; go: Go; onClaimed: () => Promise<void> }) {
  const { today, claimed, cycleDay, reward, canClaim, claim } = useAttendance(data.attendanceKey);
  const gift = useLaunchGift();
  const lotto = useLottoNotice(data);
  const [open, toggle] = useExpanded("todo");
  const [step, setStep] = useState<"idle" | "busy" | "got">("idle");
  const [error, setError] = useState("");
  const mounted = useRef(true);
  const pending = useRef(false);
  const card = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const busy = step !== "idle";
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => { setError(""); }, [today]);
  useEffect(() => { if (claimed && !busy) setError(""); }, [claimed, busy]);
  async function receive(button: HTMLElement) {
    if (pending.current || !canClaim) return;
    pending.current = true;
    const finishGiftWait = gift.beginAttendance();
    setStep("busy");
    setError("");
    try {
      const result = await claim();
      if (!mounted.current) return;
      if (result.awarded) {
        await new Promise<void>(resolve => coinFly(button, document.querySelector(".room-gold"), resolve));
        if (!mounted.current) return;
        setStep("got");
        toast(`+${attendanceRewardLabel(result.attendance.reward, result.attendance.today)} 받았어요`);
        await onClaimed();
        await waitForAttendanceEffects(card.current?.closest(".home") ?? null);
      } else toast("오늘 출석은 이미 완료했어요");
    } catch (e) {
      if (mounted.current) setError(e instanceof Error ? e.message : "출석하지 못했어요. 다시 시도해 주세요.");
    } finally {
      pending.current = false;
      finishGiftWait();
      if (mounted.current) setStep("idle");
    }
  }
  const items: { id: string; row: ReactNode }[] = [];
  if (canClaim || busy) items.push({ id: "attendance", row: <div className="todo-row attendance-card">
    <button type="button" className="todo-open" onClick={() => go("/attendance")}>
      <Avatar username={data.username} size={48} radius="18px" />
      <TodoText name="출석체크" sub={error || `${cycleDay}일째 · ${attendanceRewardLabel(reward, today)}`} alert={!!error} />
    </button>
    <button type="button" className={`todo-action ${step === "got" ? "done" : "yellow"}`} disabled={busy} onClick={(event: MouseEvent<HTMLButtonElement>) => void receive(event.currentTarget)}>
      {step === "got" ? "받음" : step === "busy" ? "받는 중…" : error ? "다시 받기" : "받기"}
    </button>
  </div> });
  if (gift.available && !busy) items.push({ id: "gift", row: <div className="todo-row">
    <span className="todo-open">
      <span className="home-icon lotto-icon" aria-hidden="true"><i>7</i><i>12</i><i>21</i></span>
      <TodoText name="런칭 선물" sub={`로또·스피또 이용권 ${LAUNCH_GIFT.lottoTickets}장씩`} />
    </span>
    <button type="button" className="todo-action yellow" onClick={gift.openGift}>선물 받기</button>
  </div> });
  const row = (id: string, icon: ReactNode, text: ReactNode, action: string, tone: string, open: () => void) => ({ id, row:
    <button type="button" className={`todo-row todo-${id}`} onClick={open}>
      <span className="todo-open">{icon}{text}</span>
      <span className={`todo-action ${tone}`}>{action}</span>
    </button> });
  if (lotto) items.push(row("lotto", <span className="home-icon lotto-icon" aria-hidden="true"><i>7</i><i>12</i><i>21</i></span>,
    <TodoText name="데일리 로또" sub={`오늘 산 ${lotto.tickets}장 추첨 완료`} />, "결과 보기", "yellow",
    () => { markLottoSeen(data.userId, lotto.drawDate); go("/shop/lotto"); }));
  for (const todo of todos) {
    const tile = tiles.get(todo.id);
    if (tile) items.push(row(todo.id, <TileIcon tile={tile} />, <TodoText name={tile.name} sub={todo.sub} urgent={todo.urgent} />,
      todo.action, todo.urgent ? "coral" : "green", () => go(tile.path)));
  }
  const shown = open ? items : items.slice(0, TODO_SHOWN);
  const extra = items.length - TODO_SHOWN;
  useListMotion(list, shown.map(item => item.id).join());
  return <div className="card home-card todo-card" ref={card} aria-busy={busy}>
    {items.length ? <ul className="todo-list" id="home-todo" ref={list}>{shown.map(item => <li key={item.id}>{item.row}</li>)}</ul>
      : <button type="button" className="todo-row todo-empty" onClick={() => go("/attendance")}>
        <span className="todo-open">
          <Avatar username={data.username} size={48} radius="18px" />
          <TodoText name={claimed ? "오늘 할 일을 다 했어요" : "지금은 할 일이 없어요"}
            sub={claimed ? `출석 ${cycleDay}일째 · 새 할 일은 여기에 떠요` : "새로 할 일이 생기면 여기에 떠요"} />
        </span>
        <Chevron direction="right" size={16} />
      </button>}
    {extra > 0 && <ExpandButton count={extra} open={open} controls="home-todo" onClick={toggle} />}
  </div>;
}

interface GridTile { tile: Tile; id: string; name: string; status: string; todo: boolean; paused: boolean }
const TILES_SHOWN = 4;
function GameGrid({ id, tiles, go }: { id: string; tiles: GridTile[]; go: Go }) {
  const [open, toggle] = useExpanded(id);
  const grid = useRef<HTMLDivElement>(null);
  const shown = open ? tiles : tiles.slice(0, TILES_SHOWN);
  const rest = tiles.slice(TILES_SHOWN);
  useListMotion(grid, shown.map(tile => tile.id).join());
  return <div className="card home-card">
    <div className="home-grid" id={`home-${id}`} ref={grid}>
      {shown.map(({ tile, id: game, name, status, todo, paused }) =>
        <button type="button" key={game} className={`home-tile${paused ? " paused" : ""}`} onClick={() => go(tile.path)}>
          <span className="home-tile-icon"><TileIcon tile={tile} />{todo && <i className="home-dot" aria-hidden="true" />}</span>
          <strong>{name}</strong>
          <small>{status}</small>
          {todo && <span className="sr-only">할 일 있음</span>}
        </button>)}
    </div>
    {rest.length > 0 && <ExpandButton count={rest.length} open={open} dot={rest.some(tile => tile.todo)} controls={`home-${id}`} onClick={toggle} />}
  </div>;
}

const rankColors = [
  ["#7A5A00", "#FFD866"],
  ["#7556C4", "#B9A3F0"],
  ["#256F55", "#8FD9C0"],
];
function settleText() {
  const days = 6 - kstParts().weekday;
  return days ? `종료까지 ${days}일` : "오늘 밤 11시 50분 마감";
}
function RankingCard({ table, me, go }: { table: RankedPlayer<HomePlayer>[]; me: string; go: Go }) {
  const max = Math.max(table[0]?.weeklyScore ?? 0, 1);
  return <button type="button" className="card home-card ranking-preview" onClick={() => go("/ranking")}>
    {table.map(player => {
      const [color, bar] = rankColors[Math.min(player.rank, 3) - 1];
      return <span className="ranking-preview-row" key={player.username}>
        <b className="ranking-preview-rank" style={{ color }}>{player.rank}</b>
        <Avatar username={player.username} size={40} radius="16px" nameFormat="plain" />
        <span className="ranking-preview-main">
          <span>
            <strong><PersonName username={player.username} fallback={player.displayName} honorific={false} /></strong>
            {player.username === me && <em>(나)</em>}
            <b>{player.weeklyScore.toLocaleString("ko-KR")}</b>
          </span>
          <span className="bar">
            <i style={{ width: `${Math.min(100, Math.max(0, Math.round((player.weeklyScore / max) * 100)))}%`, background: bar }} />
          </span>
        </span>
      </span>;
    })}
  </button>;
}

function Room({ data, evening, jumpRequest, onJumpDone, go, unreadNotices, children }: {
  unreadNotices: number;
  data: HomeData;
  go: Go;
  evening: boolean;
  jumpRequest: number;
  onJumpDone: () => void;
  /** The score, written on the wall beside the character. */
  children: ReactNode;
}) {
  const chosen = useCharacter(data.username);
  const gold = useCountUp(data.gold);
  const [oneShot, setOneShot] = useState<CharState | null>(null);
  const playJump = useCallback(() => {
    setOneShot((state) => state === "jump" ? state : "jump");
  }, []);
  const finish = useCallback(() => {
    if (oneShot === "jump") onJumpDone();
    setOneShot(null);
  }, [oneShot, onJumpDone]);
  useEffect(() => {
    void preloadSprites(chosen, ["greet", "jump", "sleepy"]);
    // A server character refresh can interrupt a claim celebration. Release
    // its completion promise when this effect cancels the active jump.
    if (oneShot === "jump") onJumpDone();
    setOneShot(null);
    if (evening) return;
    const timer = window.setTimeout(() => setOneShot((state) => state ?? "greet"), 300);
    return () => window.clearTimeout(timer);
    // Reset only when the character or time-of-day scene changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chosen, evening, onJumpDone]);
  useOnChange(jumpRequest, playJump);
  const unread = data.unreadNotifications + unreadNotices;
  return (
    <div className={`room ${evening ? "evening" : ""}`}>
      <div className="room-window" aria-hidden="true">
        <div>
          <i className="room-orb" />
          <i className="room-cloud one" />
          <i className="room-cloud two" />
          <i className="room-bar v" />
          <i className="room-bar h" />
        </div>
      </div>
      <div className="room-floor" />
      <div className="room-rug" />
      <button
        className="room-character-button"
        aria-label="내 캐릭터"
        data-nopress
        onClick={playJump}
      >
        <span className="room-character-wrap">
          <CharacterSprite
            username={data.username}
            state={oneShot ?? (evening ? "sleepy" : "idle")}
            className={`room-character ${evening ? "sleepy" : ""}`}
            onDone={finish}
          />
        </span>
      </button>
      <div className="room-fade" />
      <div className="room-top">
        <span className="room-identity">
          <Avatar username={data.username} size={36} />
          <span className="room-identity-text">
            <span className="room-name"><PersonName username={data.username} fallback={data.displayName} /></span>
            <span className="room-gold"><span className="sr-only">보유 골드 </span>{gold.toLocaleString("ko-KR")}G</span>
          </span>
        </span>
        {/* With nothing new but a notice, the bell opens straight on the 공지 side. */}
        <button type="button" className="room-bell" onClick={() => go(unreadNotices > 0 && !data.unreadNotifications ? NOTICES_PATH : "/notifications")}
          aria-label={unread > 0 ? `알림 ${unreadLabel(unread)}개 안 읽음${unreadNotices > 0 ? ` (공지 ${unreadNotices}개 포함)` : ""}` : "알림"}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.7 21a2 2 0 0 1-3.4 0" />
          </svg>
          {unread > 0 && <span className="room-bell-badge" />}
        </button>
      </div>
      {children}
    </div>
  );
}

/** Draws again every minute, so a closing time counts down on an open screen. */
function useMinute() {
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") tick(value => value + 1); }, 60_000);
    return () => clearInterval(timer);
  }, []);
}

export function Home({ data, go, unreadNotices = 0, mystery = false }: { data: HomeData; go: Go;
  /** 공지 not opened yet: they keep the bell's dot on until each one is read. */
  unreadNotices?: number; mystery?: boolean }) {
  const displayNameOf = useDisplayNameLookup();
  const evening = isEvening();
  const [jumpRequest, setJumpRequest] = useState(0);
  const jumpFinished = useRef<(() => void) | null>(null);
  const finishJump = useCallback(() => {
    jumpFinished.current?.();
    jumpFinished.current = null;
  }, []);
  useEffect(() => finishJump, [finishJump]);
  const celebrateClaim = () => new Promise<void>(resolve => {
    finishJump();
    jumpFinished.current = resolve;
    setJumpRequest(request => request + 1);
  });
  const table = useMemo(() => standings(data.players.map(player => ({
    ...player, displayName: displayNameOf(player.username, player.displayName),
  }))), [data.players, displayNameOf]);
  const score = useCountUp(table.find(player => player.username === data.username)?.weeklyScore ?? 0);
  const summary = rankSummary(table, data.username);

  useMinute();
  const now = Date.now() + useServerOffset(data.serverTime);
  const closed = usePlayClosed();
  const phase = useSantaPhase(data.santa.serverNow);
  // After 23:50 nothing can be played, so no game is waiting for anyone.
  const todos = closed ? [] : gameTodos(data, displayNameOf, now);
  const waiting = new Set(todos.map(todo => todo.id));
  const rows = gameRows(data.games, data.username, data.catchmind, data.kuji, displayNameOf, data.bingo, data.toilet, data.vault, data.gamesOff, data.yacht);
  const together = rows.map((tile): GridTile => {
    const id = gameIdOf(tile.path);
    const status = togetherStatus(id, data, displayNameOf, { evening, closed });
    return { tile, id, name: SHORT_NAMES[id] ?? tile.name, status, todo: waiting.has(id), paused: status === PAUSED };
  });
  const recap = phase === "recap";
  const alone = [
    ...useSoloRows({ claw: data.claw, freethrow: data.freethrow, santa: data.santa, subway: data.subway, arcade: data.arcade, mystery, gamesOff: data.gamesOff }),
    { id: "stock", path: "/stock", icon: "cat" as const, image: undefined },
  ].flatMap(({ id, path, icon, image }): GridTile[] => {
    if (!path) return [];
    const { text, todo } = soloStatus(id, data, { phase, closed });
    return [{ id, tile: { path, icon, image: id === "santa" && recap && image ? { ...image, src: "/santa/result.webp" } : image,
      ...(id === "stock" ? { market: data.stock?.open ? "open" as const : "closed" as const } : {}) },
      name: id === "santa" && recap ? "내 결산" : SHORT_NAMES[id]!, status: text, todo, paused: text === PAUSED }];
  });
  return (
    <div className={`home ${evening ? "evening" : ""}`}>
      <Room data={data} evening={evening} jumpRequest={jumpRequest} onJumpDone={finishJump} go={go} unreadNotices={unreadNotices}>
        <div className="home-score">
          <h1>이번 주 점수</h1>
          <p><strong>{score}</strong><span>점</span></p>
          {summary && <button type="button" className="rank-chip" onClick={() => go("/ranking")}>{summary}</button>}
        </div>
      </Room>
      <div className="home-body">
        {closed && <p className="connection-banner play-closed-banner" role="status">{PLAY_RULES.closedMessage}</p>}
        <HomeSection title="지금 할 일" note="급한 것부터">
          <TodoCard data={data} todos={todos} tiles={new Map(rows.map(row => [gameIdOf(row.path), row]))} go={go} onClaimed={celebrateClaim} />
        </HomeSection>
        <HomeSection title="같이 하기" note="빨간 점은 오늘 할 게 남은 게임"><GameGrid id="together" tiles={together} go={go} /></HomeSection>
        <HomeSection title="혼자 하기"><GameGrid id="alone" tiles={alone} go={go} /></HomeSection>
        <HomeSection title="이번 주 랭킹" note={settleText()}><RankingCard table={table} me={data.username} go={go} /></HomeSection>
      </div>
    </div>
  );
}
