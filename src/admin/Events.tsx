import { useMemo, useState, type CSSProperties } from "react";
import type { AdminState } from "../../shared/admin";
import { KUJI_EVENT } from "../../shared/balance";
import { changesProblem, type ConsoleSave } from "../../shared/console";
import { CONSOLE_FIELDS } from "../../shared/console-fields";
import { ALL, EVENT_AMOUNTS, EVENT_RULES, EVENT_TARGETS, KIND_NAMES, eventLine, eventPeriod, eventReminder, isOn, targetName, type EventKind, type GameEvent } from "../../shared/events";
import { OLYMPICS } from "../../shared/olympics/rules";
import { EventCard } from "../components/EventCard";
import { Card, Chip, ClockPick, DatePick, Drop, Icon, Row, Seg, Stepper, Switch, Window } from "./controls";
import { explain, kstClock, kstDay, momentText, nextDay } from "./dates";
import type { Screen } from "./Console";

const DAY = 86_400_000, KST = 9 * 3_600_000, STEP = 600_000;
const at = (date: string, time = "00:00") => Date.parse(`${date}T00:00:00+09:00`) + (Number(time.slice(0, 2)) * 60 + Number(time.slice(3))) * 60_000;
/** An end at 0시 is the day before, at 24시. */
const endOf = (until: number): [date: string, time: string] => (until + KST) % DAY ? [kstDay(until), kstClock(until)] : [kstDay(until - 1), "24:00"];
const fresh = (now: number): GameEvent => { const from = at(nextDay(kstDay(now))); return { id: crypto.randomUUID(), name: "", kind: "gold", from, until: from + 3 * DAY, target: ALL, amount: EVENT_AMOUNTS.gold.start, cap: 2000, notice: true, remind: false }; };
const KINDS = Object.entries(KIND_NAMES) as [EventKind, string][];
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Things with a beginning and an end: the operator's own, and the two that are set somewhere else. */
interface Span { id: string; name: string; from: number; until: number; tone: string; open: Screen }
const spans = (list: readonly GameEvent[]): Span[] => [
  { id: "olympics", name: "예굼 올림픽", from: at(OLYMPICS.dates[0]!), until: at(OLYMPICS.dates.at(-1)!) + DAY, tone: "olympics", open: "games/olympics" },
  ...(KUJI_EVENT.on ? [{ id: "kuji", name: `쿠지 ${KUJI_EVENT.name}`, from: at(KUJI_EVENT.from), until: at(KUJI_EVENT.until) + DAY, tone: "kuji", open: "shop/kuji" }] : []),
  ...list.map(event => ({ id: event.id, name: event.name || "새 이벤트", from: event.from, until: event.until, tone: event.kind, open: `events/${event.id}` })),
];
const period = ({ from, until }: Span) => eventPeriod({ from, until });

export function Events({ state, picked, wide, onSave, go }: { state: AdminState; picked?: string; wide: boolean; onSave: (input: ConsoleSave) => Promise<void>; go: (screen: Screen) => void }) {
  const now = Date.parse(state.serverTime), list = state.values["event.list"] as GameEvent[];
  const [draft, setDraft] = useState<GameEvent | null>(null);
  const stored = list.find(event => event.id === picked), ended = list.filter(event => event.until <= now).sort((a, b) => b.until - a.until);
  const event = draft && (picked === "new" || draft.id === picked) ? draft : stored ?? (picked === "new" ? fresh(now) : null);
  const shown = event && !(stored && stored.until <= now) ? event : null;
  // The one being written is drawn where it would go.
  const all = spans(shown ? [...list.filter(entry => entry.id !== shown.id), shown] : list).filter(span => span.until > now);
  const start = (from?: GameEvent) => {
    const base = fresh(now), days = from ? from.until - from.from : 0;
    setDraft(from ? { ...from, id: base.id, from: base.from + (from.from + KST) % DAY, until: base.from + (from.from + KST) % DAY + days } : base); go("events/new");
  };
  const past = ended.length > 0 && <Card title="끝난 이벤트"><ul className="ops-rows">{ended.slice(0, 6).map(old => <li key={old.id}><div><strong>{old.name}</strong><small>{eventPeriod(old)}, {targetName(old.kind, old.target)} {old.amount}{EVENT_AMOUNTS[old.kind].unit}</small></div>
    <button type="button" className="ops-button soft small" onClick={() => start(old)}>복사해서 만들기</button></li>)}</ul></Card>;
  const add = <div className="ops-tools one"><button type="button" className="ops-button main" onClick={() => start()}><Icon name="plus" size={16} width={2.6} />새 이벤트</button></div>;
  const editor = shown && <Editor key={shown.id} event={shown} stored={stored} list={list} now={now} wide={wide} onDraft={setDraft} onSave={onSave} go={go} read={key => state.values[key]} />;
  if (!wide) return editor || <>{add}
    <Card title="다가오는 이벤트">{all.length ? all.map(span => <button type="button" className="ops-link-row" key={span.id} onClick={() => go(span.open)}><i className="ops-bar" data-tone={span.tone} /><span><strong>{span.name}</strong><small>{period(span)}</small></span>
      <Chip tone={span.from <= now ? "now" : "board"}>{span.from <= now ? "열림" : "예약"}</Chip><Icon name="right" size={16} width={2.4} /></button>) : <p className="ops-note">예정된 이벤트가 없어요.</p>}</Card>{past}</>;
  return <>{add}<Timeline spans={all} now={now} writing={shown && !stored ? shown.id : undefined} picked={shown?.id} go={go} />
    {editor || <Card title="이벤트 고치기"><p className="ops-note">위의 막대를 눌러 고치거나 새 이벤트를 만들어 주세요. 기간이 끝나면 보상과 가격이 저절로 원래대로 돌아와요.</p></Card>}{past}</>;
}

/** Six weeks from a few days ago. What is longer runs off the edge. */
function Timeline({ spans: all, now, writing, picked, go }: { spans: Span[]; now: number; writing?: string; picked?: string; go: (screen: Screen) => void }) {
  const first = at(kstDay(now)) - 3 * DAY, width = 42 * DAY, left = (time: number) => Math.min(100, Math.max(0, (time - first) / width * 100));
  const ticks = Array.from({ length: 42 }, (_, i) => kstDay(first + i * DAY)).filter(date => ["01", "08", "15", "22"].includes(date.slice(8)));
  return <Card title="다가오는 일정" right={<span className="ops-sub">막대를 누르면 아래에서 고칠 수 있어요</span>}>
    <div className="ops-line">
      {ticks.map(date => <i key={date} style={{ left: `${left(at(date))}%` }}>{date.endsWith("01") ? `${Number(date.slice(5, 7))}월 1일` : `${Number(date.slice(8))}일`}</i>)}
      <b style={{ left: `${left(now)}%` }} aria-hidden="true" />
      {all.length === 0 && <p className="ops-note">예정된 이벤트가 없어요.</p>}
      {all.map(span => { const a = left(span.from), b = left(span.until), late = a > 62; return <button type="button" key={span.id} aria-current={span.id === picked || undefined} onClick={() => go(span.open)} aria-label={`${span.name}, ${period(span)}`}
        className={late ? "late" : ""} style={{ "--from": `${a}%`, "--to": `${b}%` } as CSSProperties}><em className="ops-bar" data-tone={span.tone} /><span><strong>{span.name}</strong> {span.id === writing ? "작성 중" : span.from <= now ? "열림" : "예약"}</span></button>; })}
    </div>
  </Card>;
}

function Editor({ event, stored, list, now, wide, onDraft, onSave, go, read }: { event: GameEvent; stored?: GameEvent; list: GameEvent[]; now: number; wide: boolean; onDraft: (event: GameEvent | null) => void; onSave: (input: ConsoleSave) => Promise<void>; go: (screen: Screen) => void; read: (key: string) => unknown }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [asking, setAsking] = useState(false), [tried, setTried] = useState(false);
  const running = !!stored && isOn(stored, now), { kind } = event, amount = EVENT_AMOUNTS[kind], [endDay, endTime] = endOf(event.until), startDay = kstDay(event.from), whole = kind === "free";
  const put = (next: Partial<GameEvent>) => { setError(""); onDraft({ ...event, ...next }); };
  const begin = (from: number) => put({ from, until: event.until > from ? event.until : from + Math.max(STEP, event.until - event.from) });
  const turn = (next: EventKind) => put({ kind: next, amount: EVENT_AMOUNTS[next].start, cap: next === "gold" ? 2000 : 0, target: EVENT_TARGETS[next].includes(event.target) ? event.target : ALL,
    ...(next === "free" && { from: at(startDay), until: at(endDay) + DAY }) });
  const next = useMemo(() => {
    const keep = list.filter(entry => entry.id !== event.id && entry.until > now - EVENT_RULES.keepDays * DAY).sort((a, b) => a.from - b.from);
    while (keep.length >= EVENT_RULES.count && keep.some(entry => entry.until <= now)) keep.splice(keep.findIndex(entry => entry.until <= now), 1);
    return [...keep, { ...event, name: event.name.trim() }].sort((a, b) => a.from - b.from);
  }, [list, event, now]);
  const problem = event.until <= now ? "끝나는 때가 이미 지났어요." : changesProblem(CONSOLE_FIELDS, { "event.list": next }, read);
  const unchanged = !!stored && same(stored, event), reminder = eventReminder({ ...event, remind: true });
  async function save(to: GameEvent[]) {
    setBusy(true); setError("");
    try { await onSave({ changes: { "event.list": { from: list, to } }, at: null, note: "" }); onDraft(null); go(wide && to.some(entry => entry.id === event.id) ? `events/${event.id}` : "events"); }
    catch (cause) { setError(explain(cause)); setBusy(false); setAsking(false); }
  }
  /** One that has begun ends at the last ten-minute mark, so what was paid stays as it was. */
  function end() {
    const until = whole ? at(kstDay(now)) : Math.floor(now / STEP) * STEP;
    void save(running && until > stored.from ? list.map(entry => entry.id === event.id ? { ...entry, until } : entry) : list.filter(entry => entry.id !== event.id));
  }
  return <div className="ops-columns rest">
    <Card title={stored ? "이벤트 고치기" : "새 이벤트"} right={<Chip tone={running ? "now" : "board"}>{running ? "열림" : stored ? "예약" : "작성 중"}</Chip>}>
      <div className="ops-form">
        <label className="ops-label">이름<input value={event.name} maxLength={EVENT_RULES.nameMax} disabled={busy} placeholder="예: 설날 골드 잔치" onChange={change => put({ name: change.target.value })} /></label>
        <div><span className="ops-label">무엇을 할까요?</span><Seg full label="이벤트 종류" value={kind} options={KINDS} disabled={busy || running} onChange={turn} /></div>
        <div className="ops-period">
          <div><span className="ops-label">시작</span><div className="ops-moment"><DatePick value={startDay} label="시작하는 날" min={running ? undefined : kstDay(now)} disabled={busy || running} onChange={date => begin(at(date, whole ? "00:00" : kstClock(event.from)))} />
            {!whole && <ClockPick value={kstClock(event.from)} label="시작" disabled={busy || running} onChange={time => begin(at(startDay, time))} />}</div></div>
          <div><span className="ops-label">끝</span><div className="ops-moment"><DatePick value={endDay} label="끝나는 날" min={startDay} disabled={busy} onChange={date => put({ until: at(date, whole ? "24:00" : endTime) })} />
            {!whole && <ClockPick value={endTime} label="끝" min="00:10" max="24:00" disabled={busy} onChange={time => put({ until: at(endDay, time) })} />}</div></div>
        </div>
      </div>
      <Row label={kind === "sale" || kind === "free" ? "무엇에" : "어디에"}><Drop value={event.target} label="대상" disabled={busy} options={EVENT_TARGETS[kind].map(target => [target, targetName(kind, target)] as const)} onChange={target => put({ target })} /></Row>
      <Row label={amount.label} desc={kind === "free" ? "날마다 주는 무료 이용에 더해요" : undefined}><Stepper field={{ ...amount, label: amount.label }} value={event.amount} disabled={busy} onChange={value => put({ amount: value })} /></Row>
      {(kind === "gold" || kind === "score") && <Row label="한 사람이 하루에 더 받는 한도" desc={kind === "gold" ? "골드가 너무 많이 풀리지 않게 막아요" : "한 사람이 너무 앞서가지 않게 막아요"}>
        <Stepper field={{ label: "하루 한도", unit: kind === "gold" ? "G" : "점", min: 0, max: kind === "gold" ? 1_000_000 : 1000, step: kind === "gold" ? 100 : .5, zero: "한도 없음" }} value={event.cap} disabled={busy} onChange={cap => put({ cap })} /></Row>}
      <Row label="시작할 때 공지 올리기" desc="공지 목록에 이벤트 소개가 저절로 올라가요"><Switch on={event.notice} label="시작할 때 공지 올리기" disabled={busy} onChange={notice => put({ notice })} /></Row>
      <Row label="끝나기 전날 알림 보내기" desc={reminder ? `${momentText(reminder.at)}에 모두에게 보내요` : "이 기간에는 보낼 수 없어요"}><Switch on={event.remind} label="끝나기 전날 알림 보내기" disabled={busy || !reminder && !event.remind} onChange={remind => put({ remind })} /></Row>
      {(error || problem && (tried || event.name)) && <p className="ops-error" role="alert">{error || problem}</p>}
      <div className="ops-pair"><button type="button" className="ops-button main" disabled={busy || unchanged || (tried || !!event.name) && !!problem} onClick={() => { if (problem) setTried(true); else void save(next); }}>{busy ? "저장 중…" : stored ? "저장하기" : event.from > now ? "예약하기" : "지금 시작하기"}</button>
        {stored ? <button type="button" className="ops-button warn fixed" disabled={busy} onClick={() => setAsking(true)}>{running ? "지금 끝내기" : "지우기"}</button>
          : <button type="button" className="ops-button soft fixed" disabled={busy} onClick={() => { onDraft(null); go("events"); }}>그만두기</button>}</div>
    </Card>
    <div className="ops-stack">
      <Card title="플레이어에게는 이렇게 보여요"><EventCard event={event} /></Card>
      <Card title="알아 두세요"><ul className="ops-tips">{(kind === "gold" || kind === "score" ? [`보상을 받는 순간에 이벤트가 열려 있으면 ‘${event.name || "이벤트 이름"} 보너스’로 따로 더 줘요.`, kind === "gold" ? "로또, 스피또, 슬롯머신, 쿠지 당첨금과 주식, 랭킹 보상, 도전과제에는 더하지 않아요. 출석체크는 대상에서 따로 골라요." : "쿠지에서 얻은 점수에는 더하지 않아요."]
        : kind === "sale" ? ["상품에 원래 할인이 있으면 둘 중 큰 쪽으로 팔아요.", "쿠지 이벤트판은 판에 정한 가격 그대로예요."] : ["0시부터 24시까지 하루 단위로 열려요.", "남은 무료 이용은 다음 날로 넘어가지 않아요."]).map(tip => <li key={tip}>{tip}</li>)}</ul></Card>
    </div>
    {asking && stored && <Window title={running ? "이벤트를 지금 끝낼까요?" : "이 이벤트를 지울까요?"} busy={busy} onClose={() => setAsking(false)}>
      <p className="ops-note">{eventLine(stored)}</p><p className="ops-note">{running ? "이미 준 보너스는 그대로 두고, 지금부터 원래대로 돌아와요." : "아직 시작하지 않아서 플레이어에게는 아무 변화가 없어요."}</p>
      <div className="ops-pair"><button type="button" className="ops-button soft" disabled={busy} onClick={() => setAsking(false)}>그만두기</button><button type="button" className="ops-button main" disabled={busy} onClick={end}>{busy ? "저장 중…" : running ? "끝내기" : "지우기"}</button></div>
    </Window>}
  </div>;
}
