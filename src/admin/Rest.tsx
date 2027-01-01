import { useState } from "react";
import { REST_GAMES, type RestGame } from "../../shared/balance";
import type { AdminState } from "../../shared/admin";
import { holidayName, isWeekend } from "../../shared/holidays";
import { switchGameName } from "../../shared/game-switches";
import { Card, Chip, Icon, MonthGrid, Row, Switch, WhenChip, dayText } from "./controls";
import { nextDay } from "./dates";
import { useDraft } from "./draft";
import { GAMES, PRODUCTS } from "./catalog";
import { Picture } from "./Today";

type RestDay = { date: string; name: string };
const kinds = [["weekend", "주말"], ["holiday", "공휴일"], ["extra", "고른 날"]] as const;
/** The calendar every game's 쉬는 날 switches look at, and those switches side by side. */
export function Rest({ state }: { state: AdminState }) {
  const draft = useDraft(), days = draft.read("rest.days") as RestDay[], open = draft.read("rest.open") as string[];
  const tomorrow = nextDay(state.today), [month, setMonth] = useState(tomorrow.slice(0, 7)), [picked, setPicked] = useState(tomorrow);
  const mine = days.find(day => day.date === picked), holiday = holidayName(picked), weekend = isWeekend(picked), past = picked < tomorrow;
  const putDays = (next: RestDay[]) => draft.set("rest.days", [...next].sort((a, b) => a.date.localeCompare(b.date)));
  const coming = [...days.map(day => ({ ...day, mine: true })), ...Array.from({ length: 120 }, (_, i) => nextDay(tomorrow, i)).flatMap(date => { const name = holidayName(date); return name && !days.some(day => day.date === date) ? [{ date, name, mine: false }] : []; })]
    .filter(day => day.date >= tomorrow).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 8);
  const resting = (game: RestGame) => weekend && !!draft.read(`rest.games.${game}.weekend`) || !!holiday && !open.includes(picked) && !!draft.read(`rest.games.${game}.holiday`) || !!mine && !!draft.read(`rest.games.${game}.extra`);
  const closed = REST_GAMES.filter(resting);
  const all = [...GAMES, ...PRODUCTS].filter(item => (REST_GAMES as string[]).includes(item.id));
  return <>
    <div className="ops-columns rest">
      <Card title="달력" right={<WhenChip when="tomorrow" />} desc="날짜를 누르면 그날을 쉬는 날로 바꿀 수 있어요.">
        <MonthGrid month={month} onMonth={setMonth} day={date => { const own = days.find(day => day.date === date), name = holidayName(date), opened = open.includes(date); return {
          className: `${date === picked ? "on " : ""}${own ? "own " : name && !opened ? "holiday " : ""}${date === state.today ? "today" : ""}`, pressed: date === picked,
          label: [own?.name ?? name, own && "직접 고른 쉬는 날", opened && "쉬지 않음", date === state.today && "오늘"].filter(Boolean).join(", ") || undefined, note: own?.name ?? name ?? undefined, onPick: () => setPicked(date) }; }} />
      </Card>
      <div className="ops-stack">
        <Card title={dayText(picked)} right={holiday ? <Chip tone="coral">{holiday}</Chip> : weekend ? <Chip>주말</Chip> : undefined}>
          {past ? <p className="ops-note">{picked === state.today ? "오늘은 이미 시작해서 바꿀 수 없어요." : "지난 날은 바꿀 수 없어요."} 내일부터 바꿀 수 있어요.</p> : <>
            <Row label="이날 쉬기" desc="고른 날에도 쉬는 게임이 모두 쉬어요"><Switch on={!!mine} label={`${dayText(picked)} 쉬기`} disabled={draft.disabled} onChange={on => putDays(on ? [...days, { date: picked, name: holiday ?? "쉬는 날" }] : days.filter(day => day.date !== picked))} /></Row>
            {mine && <label className="ops-label">이름 <input value={mine.name} maxLength={20} disabled={draft.disabled} onChange={event => putDays(days.map(day => day.date === picked ? { ...day, name: event.target.value } : day))} /></label>}
            {holiday && !weekend && !mine && <Row label="공휴일이지만 열기" desc="공휴일에 쉬는 게임도 이날은 열려요"><Switch on={open.includes(picked)} label={`${dayText(picked)} 공휴일에도 열기`} disabled={draft.disabled} onChange={on => draft.set("rest.open", on ? [...open, picked].sort() : open.filter(date => date !== picked))} /></Row>}
            <p className="ops-note">{closed.length ? `이날은 ${closed.map(id => switchGameName(id)).join(", ")} 게임이 쉬어요.` : "이날은 쉬는 게임이 없어요."}</p>
          </>}
        </Card>
        <Card title="다가오는 쉬는 날">
          <ul className="ops-coming">{coming.map(day => <li key={day.date}><button type="button" onClick={() => { setPicked(day.date); setMonth(day.date.slice(0, 7)); }}><strong>{dayText(day.date)}</strong><span>{day.name}</span>{day.mine ? <Chip tone="tomorrow">직접 고름</Chip> : open.includes(day.date) ? <Chip tone="now">열어요</Chip> : <Chip>공휴일</Chip>}<Icon name="right" size={14} width={2.6} /></button></li>)}</ul>
        </Card>
      </div>
    </div>
    <Card title="게임마다 쉬는 날" right={<WhenChip when="tomorrow" />} desc="쉬는 날에는 새로 시작할 수 없고, 차례를 기다리는 시간도 흐르지 않아요.">
      <table className="ops-table rest-table"><thead><tr><th scope="col">게임</th>{kinds.map(([id, name]) => <th scope="col" key={id}>{name}</th>)}</tr></thead>
        <tbody>{all.map(item => <tr key={item.id}><th scope="row"><span><Picture {...item} size={34} />{item.name}</span></th>{kinds.map(([kind, name]) => { const key = `rest.games.${item.id}.${kind}`; return <td key={kind}>{key in state.values ? <Switch on={!!draft.read(key)} label={`${item.name} ${name}에 쉬기`} disabled={draft.disabled} onChange={on => draft.set(key, on)} /> : <span aria-label="정할 수 없음">–</span>}</td>; })}</tr>)}</tbody></table>
    </Card>
  </>;
}
