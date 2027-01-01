import { useState } from "react";
import type { AdminState } from "../../shared/admin";
import { formatDateTime } from "../format";
import { Card, Chip, DatePick, Row, Seg, Switch, dayText } from "./controls";
import { consoleSubject } from "../../shared/console-fields";
import { Cards } from "./Games";
import type { OpsClient } from "./client";
import { dollars, explain, nextDay } from "./dates";

/** The market outside the settings: its closed days, the writer of its news, and the news that is out. */
export function Market({ state, client, onState, open }: { state: AdminState; client: OpsClient; onState: (state: AdminState) => void; open: (path: string) => void }) {
  const [date, setDate] = useState(nextDay(state.today)), [reason, setReason] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState<{ at: string; text: string } | null>(null);
  const { ai, news } = state.stock;
  async function run(at: string, action: () => Promise<AdminState>, done?: () => void) {
    setBusy(true); setError(null);
    try { onState(await action()); done?.(); } catch (cause) { setError({ at, text: explain(cause) }); } finally { setBusy(false); }
  }
  const failed = (at: string) => error?.at === at && <p className="ops-error" role="alert">{error.text}</p>;
  return <div className="ops-detail"><Cards cards={consoleSubject("stock")!.cards} /><div className="ops-columns">
    <Card title="시장이 쉬는 날" right={<Chip tone="now">바로 적용</Chip>} desc="주말과 공휴일에는 늘 쉬어요. 선거일처럼 더 쉬는 날만 적어 주세요.">
      {state.marketHolidays.length > 0 && <ul className="ops-rows">{state.marketHolidays.map(day => <li key={day.date}><span><strong>{dayText(day.date)}</strong><small>{day.reason}</small></span>
        <button type="button" className="ops-button soft small" disabled={busy} onClick={() => void run("day", () => client.marketDay(day.date, null))}>지우기</button></li>)}</ul>}
      <form className="ops-form" onSubmit={event => { event.preventDefault(); void run("day", () => client.marketDay(date, reason.trim()), () => setReason("")); }}>
        <DatePick value={date} label="휴장일" min={state.today} onChange={setDate} />
        <label className="ops-label">이유 <input value={reason} maxLength={20} disabled={busy} placeholder="예: 선거일" onChange={event => setReason(event.target.value)} /></label>
        <p className="ops-note">이미 장이 열린 날은 바꿀 수 없어요.</p>{failed("day")}
        <button type="submit" className="ops-button soft" disabled={busy || !reason.trim()}>휴장일 더하기</button>
      </form>
    </Card>
    <Card title="AI 뉴스" right={<><Chip tone="now">바로 적용</Chip><Switch on={ai.enabled} label="AI 뉴스" disabled={busy} onChange={enabled => void run("ai", () => client.stockAi({ enabled }))} /></>} desc={ai.enabled ? undefined : "꺼 두었어요. 미리 써 둔 뉴스만 나가요."}>
      <Row label="글 쓰는 AI" desc={`OpenAI 키 ${ai.keys.openai ? "있음" : "없음"}, Claude 키 ${ai.keys.anthropic ? "있음" : "없음"}`}><Seg label="글 쓰는 AI" value={ai.provider} options={[["openai", "OpenAI"], ["anthropic", "Claude"]]} disabled={busy} onChange={provider => { if (provider !== ai.provider) void run("ai", () => client.stockAi({ provider })); }} /></Row>
      <Row label="오늘 쓴 돈" desc={`${ai.today.calls}번 불렀어요`}><span className="ops-said">{dollars(ai.today.costMicroUsd)}</span></Row>
      <Row label="이번 달 쓴 돈" desc={`${ai.month.calls}번 불렀어요`}><span className="ops-said">{dollars(ai.month.costMicroUsd)}</span></Row>
      {ai.enabled && !ai.keyConfigured && <p className="ops-note">고른 AI의 키가 없어서 미리 써 둔 뉴스가 나가고 있어요.</p>}{failed("ai")}
    </Card>
    <Card className="wide" title="나간 뉴스" right={<button type="button" className="ops-text-button" onClick={() => open("/stock")}>주식 시장 열어 보기</button>} desc="앞으로 나올 뉴스와 주가는 운영자에게도 보이지 않아요.">
      {news.length ? <ul className="ops-rows">{news.map(item => <li key={item.id} className={item.hidden ? "faded" : ""}><span><strong>{item.headline}</strong><small>{formatDateTime(item.publishAt).slice(6)} · {item.source === "ai" ? "AI가 씀" : "미리 써 둔 글"}{item.hidden ? " · 숨김" : ""}</small></span>
        <button type="button" className="ops-button soft small" disabled={busy} onClick={() => void run("news", () => client.hideNews(item.id, !item.hidden))}>{item.hidden ? "다시 보이기" : "숨기기"}</button></li>)}</ul> : <p className="ops-note">아직 나간 뉴스가 없어요.</p>}{failed("news")}
    </Card>
  </div></div>;
}
