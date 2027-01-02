import type { YachtSummary } from "../../shared/yacht";
import type { VaultSummary } from "../../shared/vault";
import type { QuizSummary } from "../../shared/quiz";
import type { SnackSummary } from "../../shared/snack";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { LAUNCH_GIFT, PLAY_RULES, attendanceRewardLabel } from "../../shared/balance";
import { unreadLabel } from "../../shared/notifications";
import type { StockHomeSummary } from "../../shared/stock-types";
import type { ArcadeSummary, BingoSummary, CatchmindSummary, ClawSummary, FreeThrowSummary, GameState, KujiSummary, LottoNotice, SantaSummary, SubwaySummary, ToiletSummary } from "../../shared/types";
import { useAttendance } from "../attendance";
import { Avatar, CharacterSprite, Chevron, PersonName, preloadSprites, useCharacter, useDisplayNameLookup, type CharState } from "../components/UI";
import { gameIdOf, type Todo } from "../home-status";
import { useLaunchGift, waitForAttendanceEffects } from "../launch-gift";
import { advanceNoticeOffset, hasSeenLotto, lottoSeenKey, markLottoSeen, nextKstMidnight, noticeDate } from "../lotto-notice";
import { coinFly, reduced, toast, useCountUp, useOnChange } from "../motion";
import { placeOf, rankSummary, standings, type RankedPlayer, type RankingPlayer } from "../ranking";
import { kstParts } from "../sample";
import { SHOP_ART } from "../shop-art";
import type { GameRow } from "./GameLists";
import type { OlympicsSummary } from "../../shared/olympics/types";
import { EventCards } from "../components/EventCard";
import { OlympicsHomeCard } from "../olympics/HomeCard";
import { ExpandButton, GameTile, Section, TODO_NOTE, TileIcon, openSoloGames, useExpanded, useGames, useListMotion, type GridTile } from "./GameTiles";
import { NOTICES_PATH } from "./notices-path";
import "../home-shop.css";

const LOTTO_TILE = { path: "/shop/lotto", icon: "bread", image: SHOP_ART.lotto } as const;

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
  /** 제1회 예굼 올림픽, from its release until a day after it ends. */
  olympics: OlympicsSummary | null;
  santa: SantaSummary;
  subway: SubwaySummary;
  arcade: { curling: ArcadeSummary; penalty: ArcadeSummary };
  vault: VaultSummary;
  quiz: QuizSummary;
  snack: SnackSummary;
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
  /** 수다방's change counter. The PC home reads the room again when it moves. */
  chatVersion: number;
  serverTime: string;
}
type Go = (path: string) => void;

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

function TodoText({ name, sub, urgent = false, alert = false }: { name: string; sub: string; urgent?: boolean; alert?: boolean }) {
  return <span className="todo-text">
    <strong>{name}</strong>
    <small className={urgent || alert ? "urgent" : undefined} role={alert ? "alert" : undefined}>{sub}</small>
  </span>;
}

const TODO_SHOWN = 3;
/** What is waiting for the reader, most urgent first. 출석, the opening gift and
 * a finished lotto draw come before the games: each takes a single tap. */
export function TodoCard({ data, todos, tiles, go, onClaimed, desktop }: { desktop?: boolean; data: HomeData; todos: Todo[]; tiles: Map<string, GameRow>; go: Go; onClaimed?: () => Promise<void> }) {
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
        await onClaimed?.();
        await waitForAttendanceEffects(card.current?.closest(".home") ?? null);
      } else toast("오늘 출석은 이미 완료했어요");
    } catch (e) {
      if (mounted.current) setError(e instanceof Error ? e.message : "출석하지 못했어요. 다시 시도해 주세요.");
    } finally {
      pending.current = false;
      if (mounted.current) {
        setStep("idle");
        // The row that takes its place comes to rest before a gift opens over it.
        await waitForAttendanceEffects(card.current?.closest(".home") ?? null);
      }
      finishGiftWait();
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
      <TileIcon tile={LOTTO_TILE} />
      <TodoText name="런칭 선물" sub={`로또·스피또 이용권 ${LAUNCH_GIFT.lottoTickets}장씩`} />
    </span>
    <button type="button" className="todo-action yellow" onClick={gift.openGift}>선물 받기</button>
  </div> });
  const row = (id: string, icon: ReactNode, text: ReactNode, action: string, tone: string, open: () => void) => ({ id, row:
    <button type="button" className={`todo-row todo-${id}`} onClick={open}>
      <span className="todo-open">{icon}{text}</span>
      <span className={`todo-action ${tone}`}>{action}</span>
    </button> });
  if (lotto) items.push(row("lotto", <TileIcon tile={LOTTO_TILE} />,
    <TodoText name="데일리 로또" sub={`오늘 산 ${lotto.tickets}장 추첨 완료`} />, "결과 보기", "yellow",
    () => { markLottoSeen(data.userId, lotto.drawDate); go("/shop/lotto"); }));
  // Only the one that closes first gets the strong button.
  const first = todos.find(todo => todo.urgent);
  for (const todo of todos) {
    const tile = tiles.get(todo.id);
    if (tile) items.push(row(todo.id, <TileIcon tile={tile} />, <TodoText name={tile.name} sub={todo.sub} urgent={todo.urgent} />,
      todo.action, todo === first ? "strong" : todo.urgent ? "coral" : "green", () => go(tile.path)));
  }
  const shown = open ? items : items.slice(0, TODO_SHOWN);
  const extra = items.length - TODO_SHOWN;
  useListMotion(list, shown.map(item => item.id).join());
  return <Section title="지금 할 일" note={desktop ? items.length + "개" : items.length > 1 ? "급한 것부터" : undefined}>
    <div className="todo-card" ref={card} aria-busy={busy}>
      {items.length ? <ul className="todo-list" id="home-todo" ref={list}>{shown.map(item => <li key={item.id}>{item.row}</li>)}</ul>
        : <button type="button" className="todo-row todo-empty" onClick={() => go("/attendance")}>
          <span className="todo-open">
            <Avatar username={data.username} size={48} radius="18px" />
            <TodoText name={claimed ? "오늘 할 일을 다 했어요" : "지금은 할 일이 없어요"}
              sub={claimed ? `출석 ${cycleDay}일째 · 새 할 일은 여기에 떠요` : "새로 할 일이 생기면 여기에 떠요"} />
          </span>
          <Chevron direction="right" size={16} />
        </button>}
      {extra > 0 && <ExpandButton label={`${extra}개 더 펼치기`} open={open} controls="home-todo" onClick={toggle} />}
    </div>
  </Section>;
}

/** Home keeps names short. The games tab includes each game's current status. */
export function GameGrid({ title, note, more, tiles, go, showStatus = false, id }: { title: string; note?: string; more?: ReactNode; tiles: GridTile[]; go: Go; showStatus?: boolean; id?: string }) {
  return <Section title={title} note={note} more={more}>
    <div className="home-grid five" id={id}>{tiles.map(tile => <GameTile key={tile.id} tile={tile} plain={!showStatus} go={go} />)}</div>
  </Section>;
}

/** The desktop preview has ten places. The filter includes every playable game, even past those ten. */
export function TogetherGrid({ tiles, go, more, limit }: { tiles: GridTile[]; go: Go; more?: ReactNode; limit?: number }) {
  const [filtered, setFiltered] = useState(false);
  const ready = tiles.filter(tile => tile.todo);
  const previousTop = useRef<number | null>(null);
  const active = filtered && ready.length > 0;
  useLayoutEffect(() => {
    if (!active && previousTop.current !== null) {
      // A shorter filtered list can move the viewport up at the end of the page.
      // Restore it on explicit toggles only. Closing time may pass while reading elsewhere.
      if (!filtered) window.scrollTo({ top: previousTop.current, behavior: "instant" });
      previousTop.current = null;
      if (filtered) setFiltered(false);
    }
  }, [active, filtered]);
  const toggle = <button className="home-filter" type="button" aria-pressed={active}
    disabled={!ready.length} aria-controls="home-together" aria-describedby="home-legend"
    onClick={() => {
      if (!active) previousTop.current = window.scrollY;
      setFiltered(!active);
    }}>
    <span>지금 참여 가능 {ready.length}개
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <path d={active ? "M4 4l8 8M4 12l8-8" : "M2 4h12M4 8h8M6 12h4"} />
      </svg>
    </span>
  </button>;
  return <GameGrid title="같이 하기" id="home-together" tiles={active ? ready : tiles.slice(0, limit)} go={go}
    more={<>{toggle}<span id="home-legend" className="sr-only">{TODO_NOTE}</span>{more}</>} />;
}

/** The solo games on home, one line of them; the rest are in the 게임 tab. */
const ALONE_SHOWN = 5;

function settleText() {
  const days = 6 - kstParts().weekday;
  return days ? `종료까지 ${days}일` : "오늘 밤 11시 50분 마감";
}
export function RankingCard({ table, me, go }: { table: RankedPlayer<HomePlayer>[]; me: string; go: Go }) {
  const max = Math.max(table[0]?.weeklyScore ?? 0, 1);
  return <button type="button" className="ranking-preview" onClick={() => go("/ranking")}>
    {table.map(player => {
      const { ink, bar } = placeOf(player.rank);
      return <span className="ranking-preview-row" key={player.username}>
        <b className="ranking-preview-rank" style={{ color: ink }}>{player.rank}</b>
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
    // A server character refresh can interrupt a claim celebration. Release
    // its completion promise when this effect cancels the active jump.
    if (oneShot === "jump") onJumpDone();
    setOneShot(null);
    // Reset only when the character changes. A jump can carry on into the evening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chosen, onJumpDone]);
  useEffect(() => {
    if (reduced()) return;
    void preloadSprites(chosen, evening ? ["sleepy", "jump"] : ["greet", "jump"]);
    if (evening) return;
    const greet = window.setTimeout(() => setOneShot(state => state ?? "greet"), 300);
    // The room turns to evening at 18:00 KST. Fetch its strip only in the final minute.
    const now = Date.now(), dusk = nextKstMidnight(now) - 6 * 60 * 60_000;
    const sleepy = window.setTimeout(() => {
      if (!reduced()) void preloadSprites(chosen, ["sleepy"]);
    }, Math.max(0, dusk - now - 60_000));
    return () => { window.clearTimeout(greet); window.clearTimeout(sleepy); };
  }, [chosen, evening]);
  useOnChange(jumpRequest, playJump);
  const unread = data.unreadNotifications + unreadNotices;
  return (
    <div className={`room ${evening ? "evening" : ""}`}>
      {/* Only the scenery is cut to the room. What there is to read can make the room taller. */}
      <div className="room-scene" aria-hidden="true">
        <div className="room-window">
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
      </div>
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
      {/* The scenery itself opens 마이룸. The pill says so, and is the one that is read out. */}
      <button type="button" className="room-door" tabIndex={-1} aria-hidden="true" data-nopress onClick={() => go("/myroom")} />
      <button type="button" className="room-enter" onClick={() => go("/myroom")}>내 방
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
      </button>
      <div className="room-top">
        <span className="room-identity">
          <Avatar username={data.username} size={36} />
          <span className="room-identity-text">
            <span className="room-name"><PersonName username={data.username} fallback={data.displayName} /></span>
            <span className="room-gold"><span className="sr-only">보유 골드 </span>{gold.toLocaleString("ko-KR")}G</span>
          </span>
        </span>
        <span className="room-buttons">
          <button type="button" className="room-chat" aria-label="수다방" onClick={() => go("/chat")}>
            <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M11 3.85c-4.49 0-8.07 2.93-8.07 6.6 0 2.2 1.29 4.13 3.3 5.32l-.73 2.75 3.39-1.93c.64.1 1.38.19 2.11.19 4.49 0 8.07-2.85 8.07-6.33S15.49 3.85 11 3.85Z" />
            </svg>
          </button>
          {/* With nothing new but a notice, the bell opens straight on the 공지 side. */}
          <button type="button" className="room-bell" onClick={() => go(unreadNotices > 0 && !data.unreadNotifications ? NOTICES_PATH : "/notifications")}
            aria-label={unread > 0 ? `알림 ${unreadLabel(unread)}개 안 읽음${unreadNotices > 0 ? ` (공지 ${unreadNotices}개 포함)` : ""}` : "알림"}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.7 21a2 2 0 0 1-3.4 0" />
            </svg>
            {unread > 0 && <span className="room-bell-badge" />}
          </button>
        </span>
      </div>
      {children}
    </div>
  );
}

export function Home({ data, go, unreadNotices = 0, mystery = false }: { data: HomeData; go: Go;
  /** 공지 not opened yet: they keep the bell's dot on until each one is read. */
  unreadNotices?: number; mystery?: boolean }) {
  const displayNameOf = useDisplayNameLookup();
  const { rows, together, alone, todos, closed, evening } = useGames(data, mystery);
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

  return (
    <div className={`home ${evening ? "evening" : ""}`}>
      <Room data={data} evening={evening} jumpRequest={jumpRequest} onJumpDone={finishJump} go={go} unreadNotices={unreadNotices}>
        <div className="home-score">
          <h1>이번 주 점수</h1>
          {/* A figure, not a paragraph: a reader's own text spacing adds no gap under it. */}
          <div className="home-points"><strong>{score}</strong><span>점</span></div>
          {summary && <button type="button" className="rank-chip" onClick={() => go("/ranking")}>{summary}</button>}
        </div>
      </Room>
      <div className="home-body">
        {closed && <p className="connection-banner play-closed-banner" role="status">{PLAY_RULES.closedMessage}</p>}
        <EventCards now={Date.now()} go={go} />
        <OlympicsHomeCard userId={data.userId} summary={data.olympics} paused={data.gamesOff.includes("olympics")} go={go} />
        <TodoCard data={data} todos={todos} tiles={new Map(rows.map(row => [gameIdOf(row.path), row]))} go={go} onClaimed={celebrateClaim} />
        <TogetherGrid tiles={together} go={go} />
        <GameGrid title="혼자 하기" tiles={alone.slice(0, ALONE_SHOWN)} go={go}
          more={<button type="button" className="home-more" aria-label="혼자 하기 전체 보기" onClick={() => openSoloGames(go)}>전체 보기<Chevron direction="right" size={12} width={3.2} /></button>} />
        <Section title="이번 주 랭킹" note={settleText()}><RankingCard table={table} me={data.username} go={go} /></Section>
      </div>
    </div>
  );
}
