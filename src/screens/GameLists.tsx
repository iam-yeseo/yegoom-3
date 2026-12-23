import { switchGameName } from "../../shared/game-switches";
import type { YachtSummary } from "../../shared/yacht";
import { vaultClosingTime, type VaultSummary } from "../../shared/vault";
import { useRef, type ReactNode } from "react";
import { CATCHMIND_RULES, KUJI_RULES, YACHT_RULES } from "../../shared/balance";
import { usePlayClosed } from "../play-window";
import { formatTime, formatTimeSeconds } from "../format";
import { arcadeTileText } from "../arcade/summary";
import { soloClockLabel } from "../../shared/solo-hours";
import type { ArcadeSummary, BingoSummary, CatchmindSummary, ToiletSummary, ClawSummary, FreeThrowSummary, GameState, KujiSummary, SantaSummary, SubwaySummary } from "../../shared/types";
import { santaTileText, useSantaPhase } from "../santa/summary";
import { SUBWAY_ART } from "../subway/art";
import { subwayTileText } from "../subway/summary";
import type { StockHomeSummary } from "../../shared/stock-types";
import { STOCKS } from "../../shared/stocks";
import { SectionTitle, art, artSrc, honorific, useDisplayNameLookup, type ArtKey } from "../components/UI";
import { kstDateText, kstParts } from "../sample";
import { flip, useOnChange } from "../motion";
import { chapters } from "../../shared/season";
import { art as escapeArt } from "../escape/pictures";
import type { HomeData } from "./Home";

/** Every game with its picture and state: one row each on the 게임 tab and in
 * the operator's list. Home takes its icons from the same rows. */
type Go = (path: string) => void;

const chips = {
  recruiting: ["모집 중", "#FFE6DF", "#C9533E"],
  entered: ["참여 완료", "#E3F6EE", "#2E8C6E"],
  avail: ["예측 가능", "#E3F6EE", "#2E8C6E"],
  closed: ["마감", "#F3EEE8", "#8A8190"],
  done: ["결과 공개", "#FFF1C7", "#94700A"],
  try: ["도전 가능", "#E3F6EE", "#2E8C6E"],
  open: ["진행 중", "#E3F1FC", "#3B7FB3"],
  host: ["출제", "#EEE8FC", "#7556C4"],
  waiting: ["새 판 대기", "#F3EEE8", "#8A8190"],
  off: ["오늘은 쉬어요", "#F3EEE8", "#8A8190"],
  rest: ["휴무", "#F3EEE8", "#8A8190"],
  paused: ["쉬는 중", "#F3EEE8", "#8A8190"],
} as const;
export type ChipKind = keyof typeof chips;
export const chipStyle = (kind: ChipKind) => chips[kind];
export interface GameRow {
  path: string;
  name: string;
  icon: ArtKey;
  /** A picture of its own instead of a character, with the colour behind it. */
  image?: { src: string; tint: string };
  chip: ChipKind;
  sub: string;
  right: string;
}
const icons: Record<GameState["id"], ArtKey> = {
  wake: "moon",
  offwork: "manta",
  luck: "monkey",
};

export const isEvening = () => kstParts().hour >= 18;

function left(deadline: string, roundDate: string) {
  const at = /^\d{2}:\d{2}:\d{2}$/.test(deadline)
    ? Date.parse(`${roundDate}T${deadline}+09:00`)
    : Date.parse(deadline);
  const minutes = Math.max(0, Math.floor((at - Date.now()) / 60_000));
  const h = Math.floor(minutes / 60);
  return h ? `${h}시간 ${minutes % 60}분 남음` : `${minutes}분 남음`;
}
function predictionRow(game: GameState, me: string): GameRow {
  const unit = (value: string | null) =>
    value === null ? "" : game.id === "luck" ? `${value}점` : formatTimeSeconds(value);
  const row = {
    path: `/game/${game.id}`,
    name: game.title,
    icon: icons[game.id],
  };
  if (game.dayOff) return { ...row, chip: "rest", sub: "월요일에 다시 열려요", right: "" };
  if (!game.rules.enabled) return { ...row, chip: "off", sub: "오늘은 이 게임을 쉬어요", right: "" };
  const author = game.authorUsername === me;
  if (game.phase === "revealed") {
    const mine = game.results.find((result) => result.username === me);
    const answer = `정답 ${unit(game.answer)}`;
    return {
      ...row,
      chip: "done",
      sub: answer,
      right: mine ? `+${mine.score}점` : "",
    };
  }
  if (author)
    return {
      ...row,
      chip: "host",
      sub:
        game.id === "wake"
          ? game.answerEntered
            ? "정답 입력 완료"
            : "기상했어요로 바로 공개"
          : game.id === "offwork"
            ? "퇴근하면 자동 공개"
            : `${formatTime(game.rules.revealTime!)} 공개`,
      right: formatTime(game.rules.deadline),
    };
  if (game.phase === "closed")
    return {
      ...row,
      chip: "closed",
      sub: game.prediction ? `내 예측 ${unit(game.prediction)}` : "결과 대기",
      right: formatTime(game.rules.deadline),
    };
  return {
    ...row,
    chip: "avail",
    sub: game.prediction
      ? `내 예측 ${unit(game.prediction)}`
      : game.id === "luck" && game.hint
        ? `힌트 「${game.hint.split(/[.。]/)[0]}」`
        : left(game.rules.deadline, game.roundDate),
    right: formatTime(game.rules.deadline),
  };
}
/** What a switched-off game's row or tile says. */
const PAUSED_TEXT = "잠시 쉬는 중이에요";
type DisplayNameLookup = (username: string, fallback?: string) => string;
function catchmindRow(game: CatchmindSummary, me: string, displayNameOf: DisplayNameLookup): GameRow {
  const row = { path: "/play/catchmind", name: "캐치마인드", icon: "bread" as const, right: "" };
  if (game.status === "idle") return {
    ...row, chip: "try", sub: game.turn ? `${honorific(displayNameOf(game.turn.username, game.turn.displayName))}의 그리기 차례` : "먼저 그리기를 맡아 보세요",
  };
  const drawer = honorific(game.drawer ? displayNameOf(game.drawer.username, game.drawer.displayName) : "출제자");
  const mine = game.drawer?.username === me;
  if (game.status === "draft") return {
    ...row, chip: mine ? "host" : "open", sub: mine ? "내가 그림 그리는 중" : `${drawer}이 그림 그리는 중`,
  };
  if (game.status === "open") return {
    ...row, chip: mine ? "host" : "try", sub: `${mine ? "내 그림" : `${drawer}의 그림`} · 오답 ${game.wrongCount}회`,
  };
  const answer = game.answer ? `정답 「${game.answer}」` : "판 종료";
  return {
    ...row, chip: "done",
    sub: game.winner
      ? `${answer} · ${game.winner.username === me ? "내가 맞힘" : `${honorific(displayNameOf(game.winner.username, game.winner.displayName))} 정답`} · 다음 출제 ${game.turn ? honorific(displayNameOf(game.turn.username, game.turn.displayName)) : "대기"}`
      : `${answer} · 다음 출제 ${game.turn ? honorific(displayNameOf(game.turn.username, game.turn.displayName)) : drawer}`,
    right: game.winner?.username === me ? game.winnerScored ? `+${CATCHMIND_RULES.score}점` : `+${CATCHMIND_RULES.gold}G` : "",
  };
}
export function vaultRow({ open, mine, completedToday, roundsToday }: VaultSummary): GameRow {
  const row = { path: "/play/vault", name: "금고 털기", icon: "bunny" as const,
    image: { src: "/vault/tile.webp", tint: open ? "#FFF1C7" : "#EEE8FC" }, right: "" };
  if (open) {
    const minutes = (Date.parse(open.closesAt) - Date.parse(open.opensAt)) / 60_000;
    return { ...row, chip: mine === null ? "recruiting" : "entered",
      sub: mine === null ? `${open.total.toLocaleString("ko-KR")}G · ${minutes === 60 ? "한 시간" : minutes + "분"}만!` : "마감 후에 금액을 공개해요",
      right: `${vaultClosingTime(open.closesAt)} 마감` };
  }
  // "결과 공개" is about today's vaults only, like the other rows.
  const visits = roundsToday === 2 ? "하루 두 번, " : roundsToday ? `오늘 ${roundsToday}회, ` : "";
  return { ...row, chip: completedToday ? "done" : "waiting",
    sub: completedToday && completedToday >= roundsToday ? "오늘 금고는 모두 마감했어요" : visits + "깜짝 개방!" };
}
/** The bingo row: what the reader can do there right now. */
export function bingoRow(game: BingoSummary, me: string, displayNameOf: DisplayNameLookup): GameRow {
  const row = { path: "/play/bingo", name: "빙고 플러스", icon: "bunny" as const, image: { src: "/bingo/tile.webp", tint: "#FFF1D6" }, right: "" };
  const who = (person: { username: string; displayName: string } | null) => (person ? honorific(displayNameOf(person.username, person.displayName)) : "");
  if (game.status === "filling") return { ...row, chip: game.joined ? "open" : "try", sub: `「${game.topic}」 · ${game.joined ? `판 제출 완료 · ${game.players}명 참여` : "빙고판을 채워 주세요"}` };
  if (game.status === "playing") {
    const mine = game.turn?.username === me;
    return { ...row, chip: mine ? "try" : "open", sub: `「${game.topic}」 · ${mine ? "내가 단어를 지울 차례" : `${who(game.turn)} 차례`}` };
  }
  const next = game.leader ? (game.leader.username === me ? "내가 다음 리더예요" : `다음 리더 ${who(game.leader)}`) : "첫 판을 열어 보세요";
  if (game.status === "ended") return { ...row, chip: game.leader?.username === me ? "host" : "done", sub: `「${game.topic}」 ${game.winner?.username === me ? "내가 1등" : `${who(game.winner)} 1등`} · ${next}` };
  return { ...row, chip: !game.leader ? "try" : game.leader.username === me ? "host" : "waiting", sub: next };
}
const YACHT_IMAGE = { src: "/yacht/tile.webp", tint: "#EEE8FC" };
export function yachtRow(game: YachtSummary, me: string, displayNameOf: DisplayNameLookup): GameRow {
  const row = { path: "/play/yacht", name: "야추다이스", icon: "axolotl" as const, image: YACHT_IMAGE, right: "" };
  if (!game.enabled) return { ...row, chip: "paused", sub: game.status === "playing" ? `${game.round}라운드 · 족보 보기` : game.status === "ended" ? "최종 순위 확인" : "다시 열리면 시작할 수 있어요" };
  if (game.status === "idle") return { ...row, chip: "try", sub: "다 같이 주사위를 굴려 봐요" };
  if (game.status === "ended") return { ...row, chip: "done", sub: "최종 순위 확인 · 새 판 열기", right: game.points ? `+${game.points}점` : "" };
  const mine = game.controller?.username === me;
  const who = (player: YachtSummary["turn"]) => player ? honorific(displayNameOf(player.username, player.displayName)) : "친구";
  const text = game.controller?.id === game.turn?.id ? `${mine ? "내" : who(game.turn)} 차례`
    : mine ? `${who(game.turn)} 대신 굴리는 중` : `${who(game.controller)}이 대신 굴리는 중`;
  return { ...row, chip: mine ? "try" : "open", sub: `${game.round}라운드 · ${text}` };
}
/** The 변기 폭파 row: whose turn it is in this half day's round, or how it ended. */
export function toiletRow(game: ToiletSummary, me: string, displayNameOf: DisplayNameLookup): GameRow {
  const row = { path: "/play/toilet", name: "변기 폭파", icon: "monkey" as const, image: { src: "/toilet/tile.webp", tint: "#E3F1FC" }, right: "" };
  const who = (person: { username: string; displayName: string } | null) => (person ? honorific(displayNameOf(person.username, person.displayName)) : "");
  if (game.status === "closed") return { ...row, chip: "closed", sub: "자정에 오전 판이 열려요" };
  if (!game.slots) return { ...row, chip: "waiting", sub: "플레이어가 2명 이상이어야 열려요" };
  if (game.status === "burst") return {
    ...row, chip: "done", sub: `${game.label} 판 · ${game.loser?.username === me ? "내 차례에 펑!" : `${who(game.loser)} 차례에 펑!`}`,
    right: game.points ? `${game.points > 0 ? "+" : ""}${game.points}점` : "",
  };
  if (game.status === "void") return { ...row, chip: "waiting", sub: `${game.label} 판은 무효예요` };
  const mine = game.turn?.username === me;
  const turn = mine ? "내가 볼일 볼 차례 · " : game.turn ? `${who(game.turn)} 차례 · ` : "";
  return { ...row, chip: mine ? "try" : "open", sub: `${game.label} 판 · ${turn}수위 ${game.pushes}/${game.slots}` };
}
export function gameRows(games: GameState[], me: string, catchmind: CatchmindSummary, kuji: KujiSummary | null, displayNameOf: DisplayNameLookup = (username, fallback) => fallback ?? username, bingo?: BingoSummary, toilet?: ToiletSummary, vault?: VaultSummary, gamesOff: readonly string[] = [], yacht?: YachtSummary): GameRow[] {
  const rows: GameRow[] = [
    ...games.map((game) => predictionRow(game, me)),
    catchmindRow(catchmind, me, displayNameOf),
    ...(vault ? [vaultRow(vault)] : []),
    ...(bingo ? [bingoRow(bingo, me, displayNameOf)] : []),
    ...(yacht ? [yachtRow(yacht, me, displayNameOf)] : []),
    ...(toilet ? [toiletRow(toilet, me, displayNameOf)] : []),
    {
      path: "/play/kuji",
      name: "예굼쿠지",
      icon: "drop",
      chip: kuji?.remaining === 0 ? "waiting" : "open",
      sub: kuji !== null ? `남은 쿠지 ${kuji.remaining} / ${KUJI_RULES.size}` : isEvening() ? "41 / 100칸 남음" : "63 / 100칸 남음",
      right: "",
    },
  ];
  // A game the operator switched off says so, whatever state it stopped in.
  return rows.map(row => gamesOff.includes(row.path.replace("/play/", "")) ? { ...row, chip: "paused", sub: PAUSED_TEXT, right: "" } : row);
}

export function TodayGames({ data, go }: { data: HomeData; go: Go }) {
  const displayNameOf = useDisplayNameLookup();
  const rows = gameRows(data.games, data.username, data.catchmind, data.kuji, displayNameOf, data.bingo, data.toilet, data.vault, data.gamesOff, data.yacht);
  // Catchmind rounds can span several days; their result is not today's total.
  const earned = data.games.reduce(
    (sum, game) => sum + (game.phase === "revealed" ? game.results.find(result => result.username === data.username)?.score ?? 0 : 0),
    0,
  );
  return (
    <>
      <SectionTitle
        title="오늘의 게임"
        right={isEvening() ? `오늘 +${earned}점` : kstDateText()}
      />
      {rows.map((row) => (
        <GameRowButton key={row.path} row={row} go={go} />
      ))}
    </>
  );
}
/** A game row whose status chip flips when its state changes. */
function GameRowButton({ row, go }: { row: GameRow; go: Go }) {
  const [label, bg, fg] = chips[row.chip];
  const chip = useRef<HTMLSpanElement>(null);
  useOnChange(label, () => flip(chip.current));
  return (
          <button className="card game-row" onClick={() => go(row.path)}>
            <span className="game-row-icon" style={{ background: row.image?.tint ?? art[row.icon].tint }}>
              <img className="character" src={row.image?.src ?? artSrc(row.icon)} alt=""
                onError={event => { const fallback = artSrc(row.icon); if (row.image && !event.currentTarget.src.endsWith(fallback)) event.currentTarget.src = fallback; }} />
            </span>
            <span className="game-row-text">
              <strong>{row.name}</strong>
              <small>{row.sub}</small>
            </span>
            <span className="game-row-side">
              <span className="chip" ref={chip} style={{ background: bg, color: fg }}>
                {label}
              </span>
              {row.right && (
                <b className={row.right.startsWith("+") ? "gain" : ""}>{row.right}</b>
              )}
            </span>
          </button>
  );
}

/** Home tile line: whether an official set can be thrown now, else when the next opens. */
export function freeThrowTileText(summary: FreeThrowSummary): string {
  if (summary.isAdmin) return "연습 모드";
  if (summary.available) return "이번 세트 도전 가능";
  const next = `다음 세트 ${soloClockLabel(summary.nextSlotAt, summary.serverNow)}`;
  return summary.completed ? `이번 세트 ${summary.made}골 · ${next}` : next;
}
export const stockTint = (open: boolean) => open ? "#E3F6EE" : "#F3EEE8";
export function StockMark({ open }: { open: boolean }) {
  return <svg width="34" height="26" viewBox="0 0 34 26" fill="none" stroke={open ? "#4FB892" : "#C9C0C8"} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2 20l7-7 6 5 8-10 9 6" />
  </svg>;
}
const yachtSingleTileText = (isAdmin: boolean) => isAdmin ? "플레이어 리더보드" : `매일 첫 굴림 ${YACHT_RULES.singleGold}G`;

const escapeTile = {
  id: "escape", name: switchGameName("escape"), icon: "moon", sub: `시즌 1 · ${chapters.length}편 공개`,
  image: { src: escapeArt("tile"), tint: "#EEE8FC" },
} as const;

/** The solo games one per line, for the operator's game list. Same order, names and status lines as the tiles. */
export function useSoloRows({ claw, freethrow, santa, subway, arcade, mystery = false, gamesOff = [] }: {
  gamesOff?: readonly string[]; claw: ClawSummary; freethrow: FreeThrowSummary; santa: SantaSummary; subway: SubwaySummary;
  arcade: { curling: ArcadeSummary; penalty: ArcadeSummary }; mystery?: boolean;
}): (Pick<GameRow, "name" | "icon" | "image" | "sub"> & { id: string; path?: string })[] {
  const santaPhase = useSantaPhase(santa.serverNow);
  const closed = usePlayClosed();
  const rows = [
    { id: "bungeo", name: "붕어빵 타이쿤", icon: "bread" as const, image: { src: "/bungeo/icon.webp", tint: "#FFECCB" }, sub: closed ? "오늘 영업 마감" : "실험실 · 보상 없음" },
    // Over once the event has ended; the result screen has nothing for an operator, so the row cannot be opened then.
    ...(santaPhase === "ended" ? [] : [{ id: "santa", name: "산타 선물 배달", icon: "bunny" as const, image: { src: "/santa/tile.webp", tint: "#FFE3DE" },
      sub: santaTileText(santa, santaPhase), ...(santaPhase === "play" || !santa.isAdmin ? {} : { path: undefined }) }]),
    { id: "subway", name: "초속 0cm", icon: "manta" as const, image: { src: SUBWAY_ART.tile ?? artSrc("manta"), tint: "#DCE9F7" }, sub: subwayTileText(subway) },
    escapeTile,
    ...(mystery ? [{ id: "mystery", name: "예굼탐정단", icon: "moon" as const, image: { src: "/mystery/tile.webp", tint: "#F6E7CB" }, sub: "시즌 1~3 · 추리 방탈출" }] : []),
    { id: "claw", name: "캐릭터 뽑기", icon: "cat" as const, image: { src: artSrc("cat"), tint: "#FFF4CC" },
      sub: claw.isAdmin ? "무제한 플레이 · 보상 없음" : `코인 ${claw.coins}개 · ${formatTime(new Date(claw.nextGrantAt).toISOString())} 충전` },
    { id: "freethrow", name: "자유투 익스트림", icon: "monkey" as const, image: { src: "/freethrow/tile.webp", tint: "#FFE7DF" }, sub: freeThrowTileText(freethrow) },
    { id: "curling", name: "컬링", icon: "drop" as const, image: { src: "/curling/tile.webp", tint: "#DCECF4" }, sub: arcadeTileText(arcade.curling, "개") },
    { id: "penalty", name: "승부차기", icon: "axolotl" as const, image: { src: "/penalty/tile.webp", tint: "#DDF3E2" }, sub: arcadeTileText(arcade.penalty, "골") },
    { id: "yacht-single", name: "야추다이스 싱글", icon: "axolotl" as const, image: YACHT_IMAGE, sub: yachtSingleTileText(claw.isAdmin) },
  ];
  return rows.map(row => ({ path: `/play/${row.id}`, ...row, sub: gamesOff.includes(row.id) ? PAUSED_TEXT : row.sub }));
}
export function SoloGames({ go, claw, freethrow, santa, subway, arcade, stock, mystery = false, gamesOff = [] }: { go: Go; gamesOff?: readonly string[]; claw: ClawSummary; freethrow: FreeThrowSummary; santa: SantaSummary; subway: SubwaySummary; arcade: { curling: ArcadeSummary; penalty: ArcadeSummary }; stock: StockHomeSummary | null;
  /** Shows the 예굼탐정단 prototype tile (the preview, or once FEATURES.mystery is on). */
  mystery?: boolean }) {
  const nextGrant = formatTime(new Date(claw.nextGrantAt).toISOString());
  const santaPhase = useSantaPhase(santa.serverNow);
  const recap = santaPhase === "recap";
  const closed = usePlayClosed();
  const open = !!stock?.open;
  const pnl = stock ? stock.value - stock.cost : 0;
  const pnlText = `${pnl > 0 ? "+" : pnl < 0 ? "−" : ""}${Math.abs(pnl).toLocaleString("ko-KR")}G`;
  const tile = (game: string) => `card solo-tile${gamesOff.includes(game) ? " paused" : ""}`;
  const line = (game: string, text: ReactNode) => gamesOff.includes(game) ? PAUSED_TEXT : text;
  return (
    <>
      <SectionTitle title="혼자 하기" />
      <div className="tile-grid">
        <button className={`${tile("bungeo")} bungeo-tile`} onClick={() => go("/play/bungeo")}>
          <span className="solo-icon" style={{ background: "#FFECCB" }}>
            <img className="character" src="/bungeo/icon.webp" alt="" />
          </span>
          <span className="solo-text">
            <strong>붕어빵 타이쿤</strong>
            <small>{line("bungeo", closed ? "오늘 영업 마감" : "최대 5분 · 보상 없음")}</small>
          </span>
          <span className="bungeo-tile-badge lavender">실험실</span>
        </button>
        {santaPhase !== "ended" && (santaPhase === "play" || !santa.isAdmin) && <button className={`${tile("santa")} santa-tile`} onClick={() => go("/play/santa")}>
          <span className="solo-icon" style={{ background: "#FFE3DE" }}>
            <img className="character" src={recap ? "/santa/result.webp" : "/santa/tile.webp"} alt="" />
          </span>
          <span className="solo-text">
            <strong>{recap ? "나의 크리스마스 결산" : "산타 선물 배달"}</strong>
            <small>{line("santa", santaTileText(santa, santaPhase))}</small>
          </span>
          {(recap || (santaPhase === "play" && santa.available)) && !gamesOff.includes("santa") && <span className="santa-tile-badge">{recap ? "결산" : "이벤트"}</span>}
        </button>}
        <button className={tile("subway")} onClick={() => go("/play/subway")}>
          <span className="solo-icon" style={{ background: "#DCE9F7" }}>
            {SUBWAY_ART.tile && <img className="character" src={SUBWAY_ART.tile} alt="" />}
          </span>
          <span className="solo-text">
            <strong>초속 0cm</strong>
            <small>{line("subway", subwayTileText(subway))}</small>
          </span>
        </button>
        <button className={tile(escapeTile.id)} onClick={() => go("/play/escape")}>
          <span className="solo-icon" style={{ background: escapeTile.image.tint }}>
            <img className="character" src={escapeTile.image.src} alt="" />
          </span>
          <span className="solo-text">
            <strong>{escapeTile.name}</strong>
            <small>{line(escapeTile.id, escapeTile.sub)}</small>
          </span>
        </button>
        {mystery && <button className={tile("mystery")} onClick={() => go("/play/mystery")}>
          <span className="solo-icon" style={{ background: "#F6E7CB" }}>
            <img className="character" src="/mystery/tile.webp" alt="" />
          </span>
          <span className="solo-text">
            <strong>예굼탐정단</strong>
            <small>{line("mystery", "시즌 1~3 · 추리 방탈출")}</small>
          </span>
        </button>}
        <button className={tile("claw")} onClick={() => go("/play/claw")}>
          <span className="solo-icon" style={{ background: "#FFF4CC" }}>
            <img className="character" src={artSrc("cat")} alt="" />
          </span>
          <span className="solo-text">
            <strong>캐릭터 뽑기</strong>
            <small>{line("claw", claw.isAdmin ? "무제한 플레이 · 보상 없음" : <>코인 {claw.coins}개 · <span className="home-schedule">{nextGrant} 충전</span></>)}</small>
          </span>
        </button>
        <button className={tile("freethrow")} onClick={() => go("/play/freethrow")}>
          <span className="solo-icon" style={{ background: "#FFE7DF" }}>
            <img className="character" src="/freethrow/tile.webp" alt="" />
          </span>
          <span className="solo-text">
            <strong>자유투 익스트림</strong>
            <small>{line("freethrow", freeThrowTileText(freethrow))}</small>
          </span>
        </button>
        <button className={tile("curling")} onClick={() => go("/play/curling")}>
          <span className="solo-icon" style={{ background: "#DCECF4" }}>
            <img className="character" src="/curling/tile.webp" alt="" />
          </span>
          <span className="solo-text">
            <strong>컬링</strong>
            <small>{line("curling", arcadeTileText(arcade.curling, "개"))}</small>
          </span>
        </button>
        <button className={tile("penalty")} onClick={() => go("/play/penalty")}>
          <span className="solo-icon" style={{ background: "#DDF3E2" }}>
            <img className="character" src="/penalty/tile.webp" alt="" />
          </span>
          <span className="solo-text">
            <strong>승부차기</strong>
            <small>{line("penalty", arcadeTileText(arcade.penalty, "골"))}</small>
          </span>
        </button>
        <button className={tile("yacht-single")} onClick={() => go("/play/yacht-single")}>
          <span className="solo-icon" style={{ background: YACHT_IMAGE.tint }}>
            <img className="character" src={YACHT_IMAGE.src} alt="" />
          </span>
          <span className="solo-text">
            <strong>야추다이스 싱글</strong>
            <small>{line("yacht-single", yachtSingleTileText(claw.isAdmin))}</small>
          </span>
        </button>
        <button className="card solo-tile" onClick={() => go("/stock")}>
          <span className="solo-icon" style={{ background: stockTint(open) }}>
            <StockMark open={open} />
          </span>
          <span className="solo-text">
            <strong>주식 시장</strong>
            <small>{!stock ? "곧 문을 열어요" : stock.cost || stock.value ? `내 손익 ${pnlText}` : open ? "지금 거래할 수 있어요" : `${STOCKS.length}종목 상장 중`}</small>
          </span>
          <span className={`market-state ${open ? "open" : ""}`}>
            <i />
            {!stock ? "준비 중" : open ? "장 열림" : stock.holiday ? `휴장(${stock.holiday})` : "장 마감"}
          </span>
        </button>
      </div>
    </>
  );
}
