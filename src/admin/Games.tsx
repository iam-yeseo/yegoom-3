import { useState } from "react";
import { BINGO_RULES, CATCHMIND_RULES, CLAW_RULES, PREDICTION_RULES, SOLO_HOURS, TOILET_RULES, VAULT_RULES, YACHT_RULES, restReason, rewardText, type RestGame } from "../../shared/balance";
import type { AdminState } from "../../shared/admin";
import { showTime } from "./controls";
import type { Card as CardData, Subject } from "../../shared/console";
import { consoleSubject } from "../../shared/console-fields";
import type { SwitchId } from "../../shared/game-switches";
import { useDesktop } from "../desktop/viewport";
import { Card, Chip, Icon, Row, Seg, Switch } from "./controls";
import { useDraft } from "./draft";
import { CardView } from "./Fields";
import { LinkEffect } from "./LinkEffect";
import { TextsPanel } from "./Texts";
import type { GameId } from "../../shared/types";
import { GAME_GROUPS, GAMES, type OpsGame } from "./catalog";
import type { Screen } from "./Console";
import { Picture } from "./Today";

/** One line on how a game is set now. */
export function gameNote(id: SwitchId): string {
  switch (id) {
    case "wake": case "commute": case "offwork": case "luck": return `${showTime(PREDICTION_RULES[id].deadline)} 마감`;
    case "catchmind": return `맞히면 ${CATCHMIND_RULES.score}점`;
    case "vault": return `하루 ${VAULT_RULES.rounds}번`;
    case "quiz": return "시각은 비공개";
    case "bingo": return `낱말 ${BINGO_RULES.words}개`;
    case "toilet": return TOILET_RULES.open.am && TOILET_RULES.open.pm ? "오전과 오후" : TOILET_RULES.open.am ? "오전만" : "오후만";
    case "snack": return "21시 마감";
    case "yacht": return `1등 ${rewardText(YACHT_RULES.rankScores[0]!, YACHT_RULES.rankGold[0]!)}`;
    case "yacht-single": return YACHT_RULES.singleGold ? `첫 굴림 ${YACHT_RULES.singleGold}G` : "보상 없음";
    case "claw": return `인형 ${rewardText(CLAW_RULES.dollScore, CLAW_RULES.dollGold)}`;
    case "freethrow": case "curling": case "penalty": case "subway": case "bungeo": return `${SOLO_HOURS[id].intervalHours}시간마다`;
    case "olympics": return "1월 10일까지";
    default: return "";
  }
}
const REST_TEXT = { weekend: "오늘은 주말이라 쉬어요", holiday: "오늘은 공휴일이라 쉬어요", extra: "오늘은 쉬는 날이에요" };

export function GameList({ state, selected, go }: { state: AdminState; selected?: string; go: (screen: Screen) => void }) {
  const [find, setFind] = useState(""), draft = useDraft(), word = find.trim();
  return <nav className="ops-list" aria-label="게임 목록">
    <input className="ops-find" type="search" value={find} placeholder="게임 찾기" aria-label="게임 찾기" onChange={event => setFind(event.target.value)} />
    {GAME_GROUPS.map(([group, games]) => { const shown = games.filter(game => game.name.includes(word)); return shown.length > 0 && <section key={group}>
      <h2>{group}</h2>
      {shown.map(game => <button type="button" key={game.id} aria-current={game.id === selected ? "page" : undefined} onClick={() => go(`games/${game.id}`)}>
        <Picture {...game} /><span><strong>{game.name}{draft.subjects.has(game.id) && <i className="ops-dot" aria-label="저장하지 않은 값이 있어요" />}</strong>
          {state.switches[game.id] ? <small>{gameNote(game.id)}</small> : <small className="off">꺼짐</small>}</span><Icon name="right" size={16} width={2.6} /></button>)}
    </section>; })}
    {!GAMES.some(game => game.name.includes(word)) && <p className="ops-note">그런 이름의 게임이 없어요.</p>}
  </nav>;
}

export interface DetailProps { state: AdminState; go: (screen: Screen) => void; open: (path: string) => void; onFlip: (id: string, on: boolean) => void; flipping: string | null }
/** The card at the top of a game or a product: its picture, how it is now, and its switch. */
export function Head({ item, note, state, onFlip, flipping, shop = false }: { item: OpsGame; note: string; shop?: boolean } & Pick<DetailProps, "state" | "onFlip" | "flipping">) {
  const on = state.switches[item.id]!;
  return <header className="ops-card ops-head"><Picture {...item} size={64} /><div><h2>{item.name}</h2><p>{on ? note : shop ? "꺼 두었어요. 새로 살 수 없어요" : "꺼 두었어요. 새로 시작할 수 없어요"}</p></div>
    <Chip tone="now">바로 적용</Chip><b>{shop ? "판매" : "운영"}</b><Switch on={on} label={`${item.name} ${shop ? "판매" : "운영"}`} disabled={flipping !== null} onChange={value => onFlip(item.id, value)} /></header>;
}
/** Each card goes under the shorter of the two columns. */
function balanced(cards: readonly CardData[]): CardData[][] {
  const columns: CardData[][] = [[], []], heights = [0, 0];
  for (const card of cards) { const at = heights[1]! < heights[0]! ? 1 : 0; columns[at]!.push(card); heights[at]! += 2 + card.lines.length * (card.lines.length === 1 && "type" in card.lines[0]! && card.lines[0]!.type === "table" ? 8 : 1); }
  return columns;
}
/** Runs of cards that share the two columns; a wide card stands between them. */
const blocks = (cards: readonly CardData[]) => cards.reduce<CardData[][]>((all, card) => { const last = all.at(-1); if (!card.wide && last && !last[0]!.wide) last.push(card); else all.push([card]); return all; }, []);
/** A subject's cards, in two columns on a PC and under tabs on a phone. */
export function Cards({ cards, texts, extra }: { cards: readonly CardData[]; /** The subject whose 설명 글 is one more tab. */ texts?: Subject; extra?: (card: CardData) => React.ReactNode }) {
  const wide = useDesktop(), kinds = (["보상", "시간", "주가"] as const).filter(name => cards.some(card => (card.tab ?? "보상") === name)), written = !!texts?.texts;
  const tabs: readonly string[] = [...(wide && kinds.length ? ["보상"] : kinds), ...(written ? ["설명 글"] : [])], [picked, setTab] = useState(tabs[0] ?? ""), tab = tabs.includes(picked) ? picked : tabs[0];
  const shown = wide || kinds.length < 2 ? cards : cards.filter(card => (card.tab ?? "보상") === tab);
  const draw = (card: CardData) => <CardView key={card.title} card={card}>{extra?.(card)}</CardView>;
  // One kind of card by itself, or all of them together on a PC, is simply 설정.
  const names: Record<string, string> = wide || kinds.length === 1 ? Object.fromEntries(kinds.map(name => [name, "설정"])) : kinds.length === 2 && !cards.some(card => card.tab === "보상") ? { 보상: "설정" } : {};
  return <>
    {tabs.length > 1 && <Seg full={!wide} label="설정 종류" value={tab!} options={tabs.map(name => [name, names[name] ?? name] as const)} onChange={setTab} />}
    {tab === "설명 글" && texts ? <TextsPanel key={texts.id} subject={texts} /> : wide ? blocks(cards).map((block, at) => block.length === 1 ? draw(block[0]!) : <div className="ops-columns" key={at}>{balanced(block).map((column, index) => <div className="ops-stack" key={index}>{column.map(draw)}</div>)}</div>)
      : <div className="ops-stack">{shown.map(draw)}</div>}
  </>;
}

export function GameDetail({ id, state, go, open, ...flip }: { id: SwitchId } & DetailProps) {
  const game = GAMES.find(item => item.id === id)!, subject = consoleSubject(id);
  const rest = id === "olympics" ? null : restReason(id as RestGame, state.today);
  return <div className="ops-detail">
    <Head item={game} note={rest ? REST_TEXT[rest] : gameNote(id) || "운영하고 있어요"} state={state} {...flip} />
    {subject && <Cards key={id} cards={subject.cards} texts={subject} extra={card => card.title === "쉬는 날" ? <button type="button" className="ops-text-button" onClick={() => go("rest")}>달력 열기<Icon name="right" size={14} width={2.6} /></button>
      : id === "commute" && card.title === "시간과 장소" ? <Row label="회사 위치" desc="주소는 기록에 남지 않아요"><button type="button" className="ops-button soft" onClick={() => open("/admin/commute-location")}>위치 바꾸기</button></Row>
      : card.tab === "주가" ? <LinkEffect game={id as GameId} /> : null} />}
    {id === "olympics" && <Card title="대회 규칙" right={<Chip>바꿀 수 없음</Chip>}><p className="ops-note">대회가 열리는 동안에는 모두가 같은 규칙으로 겨루도록 잠가 두었어요. 1월 10일까지 켜고 끄기만 할 수 있어요.</p></Card>}
    {!subject && id !== "olympics" && <Card title="설정"><p className="ops-note">지금은 켜고 끄기만 할 수 있어요.</p></Card>}
    <button type="button" className="ops-text-button start" onClick={() => open(game.path)}>게임 열어 보기<Icon name="right" size={14} width={2.6} /></button>
  </div>;
}
