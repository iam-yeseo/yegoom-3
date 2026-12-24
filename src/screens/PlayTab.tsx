import { useEffect, useRef } from "react";
import { artSrc, art } from "../components/UI";
import { canStart, gameIdOf, waitingText } from "../home-status";
import { GameRowButton } from "./GameLists";
import { GameTile, Section, TODO_NOTE, takeSoloFirst, useGames, useListMotion } from "./GameTiles";
import type { HomeData } from "./Home";
import "../tabs.css";

/** 게임 tab: what can be played now as cards, most urgent first, then one short
 * list of the games that wait for someone else, then the solo games as icons. */
export function PlayTab({ data: home, go, mystery = false }: { data: HomeData; go: (path: string) => void; mystery?: boolean }) {
  const { data, rows, together, alone, todos, closed } = useGames(home, mystery);
  const cards = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const solo = useRef<HTMLDivElement>(null);
  // Opened from 전체 보기 on home. The screen has been put at its top by now.
  useEffect(() => {
    if (takeSoloFirst()) solo.current?.scrollIntoView({ block: "start", behavior: "instant" });
  }, []);
  const status = new Map(together.map(tile => [tile.id, tile.status]));
  const order = [...todos.map(todo => todo.id), ...together.filter(tile => canStart(tile.status)).map(tile => tile.id)];
  const ready = [...new Set(order)].flatMap(id => rows.filter(row => gameIdOf(row.path) === id));
  const waiting = rows.filter(row => !ready.includes(row));
  useListMotion(cards, ready.map(row => row.path).join());
  useListMotion(list, waiting.map(row => row.path).join());
  return <div className="tab-body">
    <Section title="지금 할 수 있어요" note={ready.length ? `${ready.length}개` : undefined}>
      <div className="play-cards" ref={cards}>
        {ready.map(row => <GameRowButton key={row.path} row={row} go={go} />)}
        {!ready.length && <p className="card play-none">{closed ? <>오늘 게임은 모두 마감했어요.<br />자정에 다시 열려요.</>
          : <>같이 하는 게임은 모두 다음 차례를 기다리고 있어요.<br />그동안 혼자 하기는 어때요?</>}</p>}
      </div>
    </Section>
    {waiting.length > 0 && <Section title="기다리는 중" note={`${waiting.length}개`}>
      <div className="card waiting-list" ref={list}>
        {waiting.map(row => <button type="button" className="game-row waiting-row" key={row.path} onClick={() => go(row.path)}>
          <span className="waiting-icon" style={{ background: row.image?.tint ?? art[row.icon].tint }}>
            <img src={row.image?.src ?? artSrc(row.icon)} alt="" loading="lazy" decoding="async" />
          </span>
          <strong>{row.name}</strong>
          <span>{waitingText(gameIdOf(row.path), status.get(gameIdOf(row.path))!, data)}</span>
        </button>)}
      </div>
    </Section>}
    <div ref={solo}>
      <Section title="혼자 하기" note={TODO_NOTE}>
        <div className="card home-card"><div className="home-grid">{alone.map(tile => <GameTile key={tile.id} tile={tile} go={go} />)}</div></div>
      </Section>
    </div>
  </div>;
}
