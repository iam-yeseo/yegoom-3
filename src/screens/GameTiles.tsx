import { useLayoutEffect, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Chevron, art, artSrc, useDisplayNameLookup } from "../components/UI";
import { quizAt } from "../../shared/quiz";
import { useServerOffset } from "../clock";
import { PAUSED, SHORT_NAMES, gameIdOf, gameTodos, soloStatus, togetherStatus } from "../home-status";
import { anim, rise } from "../motion";
import { usePlayClosed } from "../play-window";
import { useSantaPhase } from "../santa/summary";
import { StockMark, gameRows, isEvening, stockTint, useSoloRows, type GameRow } from "./GameLists";
import type { HomeData } from "./Home";
import "../home.css";

/** What the tab screens are built from: a titled section, the fold button, and
 * the games as icons. Home and the 게임 tab draw the same tiles from here. */

export function Section({ title, count = 0, dot = false, note, more, children }: { title: string;
  /** How many there are in all, folded ones too. */
  count?: number;
  /** Something here has the red dot: say what it means. */
  dot?: boolean;
  note?: string;
  /** The fold button. It keeps its place while the section opens and closes below it. */
  more?: ReactNode; children: ReactNode }) {
  return <section className="home-section" aria-label={title}>
    <div className="home-section-title">
      <h2>{title}{count > 0 && <> <span className="home-count">{count}<span className="sr-only">개</span></span></>}</h2>
      {dot && <span className="home-legend"><i className="home-dot" aria-hidden="true" />할 일 있음</span>}
      {note && <span className="home-note">{note}</span>}
      {more}
    </div>
    {children}
  </section>;
}

/** Sections left open stay open while the app runs, so a game opened from one
 * of the extra rows is still there on the way back. */
const opened = new Set<string>();
export function useExpanded(id: string) {
  const [open, setOpen] = useState(() => opened.has(id));
  const toggle = () => {
    if (open) opened.delete(id); else opened.add(id);
    setOpen(!open);
  };
  return [open, toggle] as const;
}
/** Sits under a long list. `inTitle` puts it on the title's line instead. */
export function ExpandButton({ label, open, dot = false, inTitle = false, controls, onClick }: { label: string; open: boolean; dot?: boolean; inTitle?: boolean; controls: string; onClick: () => void }) {
  return <button type="button" className={inTitle ? "home-more" : "home-expand"} aria-expanded={open} aria-controls={controls} onClick={onClick}>
    {open ? "접기" : label}
    {dot && !open && <><i className="home-dot" aria-hidden="true" /><span className="sr-only">할 일 있음</span></>}
    <Chevron direction="right" size={16} width={3.2} />
  </button>;
}
/** Items that stay slide to their new place; the ones that just came rise in. */
export function useListMotion(list: RefObject<HTMLElement | null>, keys: string) {
  const places = useRef<Map<Element, number> | null>(null);
  useLayoutEffect(() => {
    const before = places.current;
    places.current = new Map([...(list.current?.children ?? [])].map(item => [item, (item as HTMLElement).offsetTop]));
    if (!before) return;
    let fresh = 0;
    for (const [item, top] of places.current) {
      const from = before.get(item);
      if (from === undefined) rise(item, { delay: Math.min(fresh++, 6) * 45, fill: "backwards" });
      else if (from !== top) anim(item, [{ translate: `0 ${from - top}px` }, { translate: "0 0" }], { dur: 260, fill: "none" });
    }
  }, [list, keys]);
}

export type Tile = Pick<GameRow, "path" | "icon" | "image"> & {
  /** The market has a drawn mark instead of a picture. */
  market?: "open" | "closed" };
export function TileIcon({ tile }: { tile: Tile }) {
  const fallback = artSrc(tile.icon);
  return <span className="home-icon" style={{ background: tile.market ? stockTint(tile.market === "open") : tile.image?.tint ?? art[tile.icon].tint }}>
    {tile.market ? <StockMark open={tile.market === "open"} />
      : <img className={tile.image ? "picture" : undefined} src={tile.image?.src ?? fallback} alt="" loading="lazy" decoding="async"
        onError={event => { if (!event.currentTarget.src.endsWith(fallback)) event.currentTarget.src = fallback; }} />}
  </span>;
}

export interface GridTile { tile: Tile; id: string; name: string; status: string; todo: boolean; paused: boolean }
export function GameTile({ tile: { tile, name, status, todo, paused }, go }: { tile: GridTile; go: (path: string) => void }) {
  return <button type="button" className={`home-tile${paused ? " paused" : ""}`} onClick={() => go(tile.path)}>
    <span className="home-tile-icon"><TileIcon tile={tile} />{todo && <i className="home-dot" aria-hidden="true" />}</span>
    <strong>{name}</strong>
    <small>{status}</small>
    {todo && <span className="sr-only">할 일 있음</span>}
  </button>;
}

/** Draws again every minute, so a closing time counts down on an open screen,
 * and at `next`, the moment something can no longer be played. */
function useMinute(next: number | null) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (next === null) return;
    const timer = window.setTimeout(() => tick(value => value + 1), Math.max(0, next - Date.now()) + 20);
    return () => clearTimeout(timer);
  }, [next]);
  useEffect(() => {
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") tick(value => value + 1); }, 60_000);
    return () => clearInterval(timer);
  }, []);
}

/** Every game as it stands this minute: the rows and tiles, and what is waiting for the reader. */
export function useGames(home: HomeData, mystery: boolean) {
  const nameOf = useDisplayNameLookup();
  const offset = useServerOffset(home.serverTime), now = Date.now() + offset;
  // The quiz runs out between two answers from the server.
  const quiz = quizAt(home.quiz, now), data = quiz === home.quiz ? home : { ...home, quiz };
  const ends = quiz.solveUntil ?? quiz.open?.closesAt;
  useMinute(ends ? Date.parse(ends) - offset : null);
  const closed = usePlayClosed();
  const evening = isEvening();
  const phase = useSantaPhase(data.santa.serverNow);
  // After 23:50 nothing can be played, so no game is waiting for anyone.
  const todos = closed ? [] : gameTodos(data, nameOf, now);
  const waiting = new Set(todos.map(todo => todo.id));
  const rows = gameRows(data.games, data.username, data.catchmind, data.kuji, nameOf, data.bingo, data.toilet, data.vault, data.gamesOff, data.yacht, data.quiz);
  const together = rows.map((tile): GridTile => {
    const id = gameIdOf(tile.path);
    const status = togetherStatus(id, data, nameOf, { evening, closed });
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
  return { data, rows, together, alone, todos, closed, evening, nameOf };
}
