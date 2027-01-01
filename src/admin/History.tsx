import { useEffect, useRef, useState } from "react";
import type { AdminState } from "../../shared/admin";
import { changeText, fieldText, type ConsoleChange, type ConsoleSave } from "../../shared/console";
import { CONSOLE_FIELDS, consoleSubject } from "../../shared/console-fields";
import { isSwitchId, switchGameName } from "../../shared/game-switches";
import { formatDayAndTime, formatDay } from "../format";
import { Card, Chip, Drop, Window } from "./controls";
import type { OpsClient } from "./client";
import { explain, momentText } from "./dates";
import { Change } from "./draft";
import { stockName } from "./stocks";

const KINDS = [["", "모든 기록"], ["console", "게임과 상점 설정"], ["switch", "켜고 끄기"], ["account", "계정"], ["post", "공지"], ["report", "신고"]] as const;
type Kind = typeof KINDS[number][0];
/** What an old record is about, in the words of the screens that exist now. */
export function changeName(target: string, after: Record<string, unknown> = {}): string {
  const [kind, id = ""] = target.split(":");
  if (kind === "account") return id === "everyone" ? "모든 플레이어" : typeof after.name === "string" ? after.name : "계정";
  if (kind === "post") return "공지";
  if (kind === "report") return "신고";
  if (kind === "console") return consoleSubject(id)?.name ?? "설정";
  if ((kind === "switch" || kind === "game") && isSwitchId(id)) return switchGameName(id);
  if (kind === "operation") return consoleSubject(id)?.name ?? (id === "dailyFree" ? "하루 무료 이용" : "설정");
  return { claw: "캐릭터 뽑기", bingo: "빙고 플러스", "commute-location": "회사 위치", "market-holiday": "시장이 쉬는 날", "stock-ai": "AI 뉴스", "stock-news": "주식 뉴스" }[kind!] ?? "설정";
}
const plain = (value: unknown): string => value === null || value === undefined ? "없음" : typeof value === "boolean" ? (value ? "켜짐" : "꺼짐") : typeof value === "object" ? "바뀐 내용" : String(value);
/** What was done to an account. A correction or a gift has no value from before. */
function accountLines({ before, after }: ConsoleChange): [name: string, from: string, to: string][] {
  const signed = (value: unknown, unit: string) => `${Number(value) > 0 ? "+" : "−"}${Math.abs(Number(value)).toLocaleString("ko-KR")}${unit}`, yes = (value: unknown, on: string, off: string) => value ? on : off;
  return Object.entries(after).flatMap(([key, value]): [string, string, string][] => {
    if (key === "name") return before?.name !== undefined && before.name !== value ? [["이름", String(before.name), String(value)]] : [];
    if (key === "gold") return [[after.created ? "처음 골드" : "골드 정정", "", signed(value, "G")]];
    if (key === "score") return [["점수 정정", "", signed(value, "점")]];
    if (key === "gift") return [["보낸 것", "", String(value)]];
    if (key === "created") return [["새 계정", "", String(value)]];
    if (key === "password") return [["비밀번호", "", "초기화"]];
    if (key === "logout") return [["모든 기기", "", "로그아웃"]];
    if (key === "suspended") return [["이용", yes(before.suspended, "정지", "이용 중"), yes(value, "정지", "이용 중")]];
    if (key === "rankHidden") return [["랭킹", yes(before.rankHidden, "빠짐", "보임"), yes(value, "빠짐", "보임")]];
    return key === "chatOff" ? [["수다방", yes(before.chatOff, "읽기만", "쓸 수 있음"), yes(value, "읽기만", "쓸 수 있음")]] : [];
  });
}
function lines(change: ConsoleChange): [name: string, from: string, to: string][] {
  if (change.target.startsWith("account:")) return accountLines(change);
  const { before, after } = change;
  if (change.target.startsWith("report:")) return change.target === "report:photo" ? [[`${after.name}의 마이룸 사진`, "", after.hidden ? "내림" : "그대로 둠"]]
    : [[`${after.name}의 ${change.target === "report:chat" ? "수다방 메시지" : "방명록 글"}`, before.hidden ? "가림" : "보임", after.hidden ? "가림" : "보임"]];
  if (change.target === "commute-location") return [["회사 위치", "", "바꿈"]];
  if (change.target === "market-holiday") { const day = after.date ? after : before, name = `${formatDay(String(day.date))}${day.reason ? ` (${day.reason})` : ""}`; return [[name, after.date ? "" : "쉬는 날", after.date ? "쉬는 날" : "지움"]]; }
  if (change.target === "stock-news" && typeof after.name === "string") return [[after.name, before.hidden ? "숨김" : "보임", after.hidden ? "숨김" : "보임"]];
  if (change.target.startsWith("post:")) {
    const title = String(after.title ?? before.title ?? ""), moment = (value: unknown) => typeof value === "string" ? momentText(value) : "";
    if (after.deleted) return [[title, "", "지움"]];
    return [before.title === undefined ? [title, "", after.at && Date.parse(String(after.at)) > Date.parse(change.createdAt) ? "예약" : "올림"] : before.title === after.title ? [title, "", "고침"] : ["제목", String(before.title), title],
      ...(before.title !== undefined && before.at !== after.at ? [["올리는 때", moment(before.at), moment(after.at)] as [string, string, string]] : []),
      ...(!!before.pinned !== !!after.pinned ? [["맨 위에 고정", before.pinned ? "켜짐" : "", after.pinned ? "켜짐" : "꺼짐"] as [string, string, string]] : []),
      ...(!!before.push !== !!after.push ? [["알림", "", after.push ? "보내기" : "보내지 않기"] as [string, string, string]] : [])];
  }
  const keys = [...new Set([...Object.keys(change.before ?? {}), ...Object.keys(change.after ?? {})])];
  return keys.filter(key => JSON.stringify(change.before?.[key]) !== JSON.stringify(change.after?.[key])).map(key => {
    const field = CONSOLE_FIELDS.get(key)?.field, from = change.before?.[key], to = change.after?.[key];
    const [a, b] = field && from !== undefined && to !== undefined ? changeText(field, from, to, stockName) : [plain(from), plain(to)];
    return [field?.label ?? (key === "enabled" ? "운영" : { provider: "글 쓰는 AI", hidden: "숨김", reason: "이유", date: "날짜" }[key] ?? "설정"), a, b];
  });
}

export function History({ state, client, onState, onSave }: { state: AdminState; client: OpsClient; onState: (state: AdminState) => void; onSave: (input: ConsoleSave) => Promise<void> }) {
  const [kind, setKind] = useState<Kind>(""), [find, setFind] = useState(""), [list, setList] = useState<ConsoleChange[] | null>(null), [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState(""), [busy, setBusy] = useState(false), [back, setBack] = useState<ConsoleChange | null>(null), serial = useRef(0);
  async function read(before: string | null) {
    const mine = ++serial.current;
    setError("");
    try { const page = await client.history({ kind: kind || undefined, before }); if (mine === serial.current) { setList(now => before ? [...now ?? [], ...page.changes] : page.changes); setNext(page.nextBefore); } }
    catch (cause) { if (mine === serial.current) { setError(explain(cause)); setList(now => now ?? []); } }
  }
  useEffect(() => { setList(null); void read(null); return () => { serial.current++; }; }, [kind, state.version]);
  async function run(action: () => Promise<void>) { setBusy(true); setError(""); try { await action(); setBack(null); await read(null); } catch (cause) { setError(explain(cause)); } finally { setBusy(false); } }
  const word = find.trim(), shown = list?.filter(change => !word || [changeName(change.target, change.after), change.adminName, change.note, ...lines(change).map(([name]) => name)].some(text => text.includes(word)));
  const restorable = (change: ConsoleChange) => change.target.startsWith("console:") && !change.canceledAt && Date.parse(change.effectiveFrom) <= Date.parse(state.serverTime) && Object.keys(change.before).every(key => key in state.values && JSON.stringify(state.values[key]) === JSON.stringify(change.after[key]));
  return <>
    {state.planned.length > 0 && <Card title="예약한 변경" desc="정한 때가 되면 저절로 바뀌어요. 그 전에는 취소할 수 있어요.">
      <ul className="ops-rows">{state.planned.map(plan => <li key={plan.id + plan.at}><div><strong>{momentText(plan.at)}</strong><ul className="ops-changes">{Object.entries(plan.values).map(([key, value]) => { const place = CONSOLE_FIELDS.get(key); return <li key={key} className="ops-change"><span>{place ? `${place.subject.name} ${place.field.label}` : "설정"}</span><span><b>{place ? fieldText(place.field, value, stockName) : plain(value)}</b></span></li>; })}</ul></div>
        <button type="button" className="ops-button soft small" disabled={busy} onClick={() => void run(async () => onState(await client.cancel(plan.id)))}>취소하기</button></li>)}</ul>
    </Card>}
    <Card title="지난 기록">
      <div className="ops-filter"><Drop value={kind} options={KINDS} label="기록 종류" onChange={setKind} /><input className="ops-find" type="search" value={find} placeholder="이름이나 이유로 찾기" aria-label="기록 찾기" onChange={event => setFind(event.target.value)} /></div>
      {error && <p className="ops-error" role="alert">{error}</p>}
      {!shown ? <p className="ops-note" role="status">불러오는 중이에요.</p> : !shown.length ? <p className="ops-note">{word ? "찾는 기록이 없어요. 아래에서 더 불러와 보세요." : "아직 바꾼 기록이 없어요."}</p>
        : <ol className="ops-log">{shown.map(change => <li key={change.id}><time dateTime={change.createdAt}>{formatDay(change.createdAt)}<b>{formatDayAndTime(change.createdAt)[1]}</b></time>
          <div><p><strong>{changeName(change.target, change.after)}</strong>{change.canceledAt ? <Chip>취소함</Chip> : Date.parse(change.effectiveFrom) > Date.parse(state.serverTime) ? <Chip tone="tomorrow">{momentText(change.effectiveFrom)}부터</Chip> : null}<small>{change.adminName}</small></p>
            <ul className="ops-changes">{lines(change).map(([name, from, to]) => <Change key={name} name={name} from={from} to={to} />)}</ul>
            {change.note && <p className="ops-note">{change.note}</p>}</div>
          {restorable(change) && <button type="button" className="ops-button soft small" disabled={busy} onClick={() => setBack(change)}>이전 값으로</button>}</li>)}</ol>}
      {next && <button type="button" className="ops-button soft" onClick={() => void read(next)}>더 보기</button>}
    </Card>
    {back && <Window title="이전 값으로 돌릴까요?" busy={busy} onClose={() => setBack(null)}>
      <ul className="ops-changes">{lines(back).map(([name, from, to]) => <Change key={name} name={name} from={to} to={from} />)}</ul>
      <p className="ops-note">새 변경으로 저장하고, 이 기록은 그대로 남아요.</p>{error && <p className="ops-error" role="alert">{error}</p>}
      <div className="ops-pair"><button type="button" className="ops-button soft" disabled={busy} onClick={() => setBack(null)}>그만두기</button><button type="button" className="ops-button main" disabled={busy} onClick={() => void run(() => onSave({ changes: Object.fromEntries(Object.keys(back.before).map(key => [key, { from: back.after[key], to: back.before[key] }])), note: "이전 값으로 되돌림" }))}>{busy ? "저장 중…" : "되돌리기"}</button></div>
    </Window>}
  </>;
}
