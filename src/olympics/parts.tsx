import { OLYMPICS, type OlympicMoment, type OlympicSport, OLYMPIC_SPORTS, SPORT_NAME, MEDAL_NAME } from "../../shared/olympics/rules";
import type { OlympicStanding } from "../../shared/olympics/types";
import { PersonRow } from "../components/Page";
import { useDisplayNameByIdLookup, useUsernameByIdLookup } from "../components/UI";
import { MEDAL_ART, SPORT_ART } from "./art";

const WEEKDAY = ["월", "화", "수", "목", "금", "토", "일"];
/** The seven days: done, today, still to come. */
export function WeekStrip({ moment }: { moment: OlympicMoment }) {
  const today = moment.phase === "before" ? 0 : moment.phase === "ended" ? 8 : moment.day;
  return <ol className="olympic-week" aria-label="올림픽 일정">{OLYMPICS.dates.map((date, i) => {
    const state = i + 1 < today || (i + 1 === today && moment.phase === "ceremony") ? "done" : i + 1 === today ? "now" : "next";
    return <li key={date} data-state={state} aria-current={state === "now" ? "date" : undefined}><small>{WEEKDAY[i]}</small><b>{Number(date.slice(8))}</b>
      <span className="sr-only">{state === "done" ? "끝남" : state === "now" ? "오늘" : ""}</span></li>;
  })}</ol>;
}
export function MedalImage({ place, size = 20 }: { place: number; size?: number }) {
  return <img className="olympic-medal" src={MEDAL_ART[place - 1]} alt={MEDAL_NAME[place - 1]} width={size} height={Math.round(size * 480 / 359)} />;
}
/** 금 6 · 은 4 · 동 3, as small medals. */
export function MedalCounts({ gold, silver, bronze }: { gold: number; silver: number; bronze: number }) {
  return <span className="olympic-counts">{[gold, silver, bronze].map((count, i) => <span key={i}><MedalImage place={i + 1} size={13} />{count}</span>)}</span>;
}
export function useNames(me: string) {
  const name = useDisplayNameByIdLookup(), username = useUsernameByIdLookup();
  return {
    username: (id: string) => username(id) ?? undefined,
    name: (id: string) => name(id, "친구"),
    /** "yeseo (나)" in a list. */
    listed: (id: string) => `${name(id, "친구")}${id === me ? " (나)" : ""}`,
  };
}
export function StandingRows({ standings, me }: { standings: readonly OlympicStanding[]; me: string }) {
  const names = useNames(me);
  return <ol className="person-list">{standings.map(row => <PersonRow key={row.userId} userId={row.userId} username={names.username(row.userId)} me={row.userId === me} place={row.place}
    name={names.listed(row.userId)} detail={<MedalCounts {...row} />} side={<b className="score">{row.points}<small>점</small></b>} />)}</ol>;
}
export interface SportTileView { sport: OlympicSport; status?: string; /** Can be played now. */ todo?: boolean }
/** The eight sports, four to a line. Without `open` they are only shown. */
export function SportGrid({ tiles, open }: { tiles: readonly SportTileView[]; open?: (sport: OlympicSport) => void }) {
  return <div className="home-grid olympic-sports">{tiles.map(({ sport, status, todo }) => {
    const { src, tint } = SPORT_ART[sport];
    const inside = <><span className="home-icon" style={{ background: tint }}><img src={src} alt="" /></span><strong>{SPORT_NAME[sport]}</strong>{status && <small>{status}</small>}</>;
    return open ? <button key={sport} type="button" className={`home-tile${todo ? " todo" : ""}`} onClick={() => open(sport)}>{inside}{todo && <span className="sr-only">지금 할 수 있음</span>}</button>
      : <div key={sport} className="home-tile">{inside}</div>;
  })}</div>;
}
export const plainTiles: readonly SportTileView[] = OLYMPIC_SPORTS.map(sport => ({ sport }));
