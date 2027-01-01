import { useEffect, useState } from "react";
import type { AdminState } from "../../shared/admin";
import { LOTTO_RULES, PLAY_RULES, PREDICTION_RULES, REST_GAMES, VAULT_RULES, restReason, type RestGame } from "../../shared/balance";
import { CONSOLE_FIELDS } from "../../shared/console-fields";
import { isTradingDay } from "../../shared/market-calendar";
import { STOCK_RULES } from "../../shared/stocks";
import { Card, Chip, Icon, Switch, dayText, type IconName } from "./controls";
import { dollars, kstClock } from "./dates";
import { GAMES } from "./catalog";
import type { Screen } from "./Console";

interface Bar { name: string; from: number; to: number; text: string; tone: string; hidden?: boolean }
const minutes = (time: string) => { const [h, m] = time.split(":").map(Number); return h! * 60 + m!; };
const at = (minute: number) => `${Math.floor(minute / 60)}시${minute % 60 ? ` ${minute % 60}분` : ""}`;
/** What opens and closes today, by today's rules. Openings drawn in secret show only the hours they can fall in. */
function schedule(state: AdminState): Bar[] {
  const rest = (id: RestGame) => !!restReason(id, state.today) || !state.switches[id];
  const bars: (Bar & { id?: RestGame })[] = [
    ...(["wake", "commute", "offwork", "luck"] as const).map(id => { const end = minutes(PREDICTION_RULES[id].deadline); return { id, name: GAMES.find(game => game.id === id)!.name, from: 0, to: end, text: `${at(end)} 마감`, tone: "coral" }; }),
    { id: "lotto", name: "데일리 로또", from: 0, to: minutes(LOTTO_RULES.drawTime), text: `${at(minutes(LOTTO_RULES.drawTime))} 추첨`, tone: "lav" },
    { id: "vault", name: "금고 털기", from: VAULT_RULES.firstHour * 60, to: VAULT_RULES.lastHour * 60 + VAULT_RULES.durationMs / 60_000, text: "열리는 시각은 비공개", tone: "", hidden: true },
  ];
  return [...bars.filter(bar => !bar.id || !rest(bar.id)),
    ...(isTradingDay(state.today, new Map(state.marketHolidays.map(day => [day.date, day.reason]))) ? [{ name: "주식 시장", from: minutes(STOCK_RULES.openTime), to: minutes(STOCK_RULES.closeTime), text: `${at(minutes(STOCK_RULES.openTime))}부터 ${at(minutes(STOCK_RULES.closeTime))}까지`, tone: "mint" }] : [])];
}
const hours = [0, 3, 6, 9, 12, 15, 18, 21];

export function Today({ state, reports, go, onFlip, flipping }: { state: AdminState; reports: number | null; go: (screen: Screen) => void; onFlip: (id: string, on: boolean) => void; flipping: string | null }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(timer); }, []);
  const minute = minutes(kstClock(now)), bars = schedule(state), planned = state.planned.flatMap(change => Object.keys(change.values));
  const coming = bars.filter(bar => !bar.hidden && bar.to > minute).sort((a, b) => a.to - b.to).slice(0, 5);
  const resting = GAMES.filter(game => (REST_GAMES as string[]).includes(game.id) && restReason(game.id as RestGame, state.today));
  const todo: { icon: IconName; tone: string; title: string; text: string; to: Screen }[] = [
    ...(reports ? [{ icon: "notice" as const, tone: "coral", title: `확인할 신고 ${reports}건`, text: "사진, 방명록, 수다방", to: "notices" as const }] : []),
    ...(planned.length ? [{ icon: "history" as const, tone: "lav", title: `곧 바뀌는 설정 ${planned.length}개`, text: planned.slice(0, 2).map(key => CONSOLE_FIELDS.get(key)?.field.label ?? "").filter(Boolean).join(", "), to: "history" as const }] : []),
    ...(!state.stock.ai.enabled || !state.stock.ai.keyConfigured ? [{ icon: "market" as const, tone: "yel", title: "AI 뉴스를 쓰지 않는 중", text: state.stock.ai.enabled ? "고른 AI의 키가 없어요" : "준비된 뉴스만 나가요", to: "market" as const }] : []),
  ];
  return <>
    <div className="ops-today">
      <Card title="오늘 시간표" right={<small className="ops-sub">모든 게임은 {at(minutes(PLAY_RULES.closeTime))}에 마감해요</small>}>
        <div className="ops-plan" role="img" aria-label={bars.map(bar => `${bar.name} ${bar.text}`).join(", ")}>
          <div className="ops-plan-hours">{hours.map(hour => <span key={hour} style={{ left: `${hour / .24}%` }}>{hour}시</span>)}</div>
          {bars.map(bar => <div className="ops-plan-row" key={bar.name}><span>{bar.name}</span>
            <div>{hours.map(hour => <i key={hour} style={{ left: `${hour / .24}%` }} />)}<b className={`${bar.tone}${bar.hidden ? " hidden-time" : ""}`} style={{ left: `${bar.from / 14.4}%`, width: `${(bar.to - bar.from) / 14.4}%` }}><em>{bar.text}</em></b></div></div>)}
          <div className="ops-plan-now"><div><span style={{ left: `${minute / 14.4}%` }}><b style={{ transform: `translateX(${minute < 90 ? 0 : minute > 1340 ? -100 : -50}%)` }}>지금 {at(minute)}</b></span></div></div>
        </div>
        {!coming.length && <p className="ops-note ops-next-none">오늘 남은 일정이 없어요.</p>}
        <ul className="ops-next">{coming.map(bar => <li key={bar.name}><strong>{at(bar.to)}</strong><i className={bar.tone} /><span>{bar.name} {bar.name === "데일리 로또" ? "추첨" : bar.tone === "mint" ? "장 마감" : "마감"}</span></li>)}</ul>
      </Card>
      <div className="ops-stack">
        <Card title="먼저 볼 일">
          {todo.length ? todo.map(item => <button type="button" className="ops-link-row" key={item.title} onClick={() => go(item.to)}><span className={`ops-badge ${item.tone}`}><Icon name={item.icon} /></span><span><strong>{item.title}</strong><small>{item.text}</small></span><Icon name="right" size={16} width={2.6} /></button>)
            : <p className="ops-note">지금 확인할 일이 없어요.</p>}
        </Card>
        <Card title="AI 사용액">
          <p className="ops-money"><b>{dollars(state.stock.ai.today.costMicroUsd)}</b><span>오늘 {state.stock.ai.today.calls}회 · 이번 달 {dollars(state.stock.ai.month.costMicroUsd)}</span></p>
          <p className="ops-note">주식 뉴스와 빙고 낱말에 쓴 돈이에요.</p>
        </Card>
      </div>
    </div>
    <Card title="게임 켜고 끄기" right={<Chip tone="now">바로 적용</Chip>} desc="끄면 새로 시작할 수 없어요. 하던 판은 끝까지 할 수 있어요.">
      {resting.length > 0 && <p className="ops-note">오늘은 {resting.map(game => game.name).join(", ")} 쉬는 날이에요.</p>}
      <ul className="ops-switches">{GAMES.map(game => <li key={game.id}><Picture {...game} /><span>{game.name}</span>
        <Switch on={state.switches[game.id]!} label={`${game.name} 운영`} disabled={flipping !== null} onChange={on => onFlip(game.id, on)} /></li>)}</ul>
    </Card>
  </>;
}
export const todayTitle = (today: string) => dayText(today);
export function Picture({ image, tint, size }: { image: string; tint: string; size?: number }) {
  return <span className="ops-pic" style={{ background: tint, ...(size ? { width: size, height: size } : {}) }}><img src={image} alt="" /></span>;
}
