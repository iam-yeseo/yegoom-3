import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import type { AdminState } from "../../shared/admin";
import { changesProblem, changeText, startsAt, type ConsoleSave } from "../../shared/console";
import { CONSOLE_FIELDS } from "../../shared/console-fields";
import { POST_RULES } from "../../shared/posts";
import { attach } from "../../shared/words";
import { stockName } from "./stocks";
import { MomentPick, Row, Seg, Switch, Window, WhenChip } from "./controls";
import { emptyPost, type PostDraft } from "./Notices";
import { explain, momentText } from "./dates";

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** What the operator has typed and not saved yet. It stays while they move between screens. */
export interface Draft {
  read: (key: string) => unknown;
  set: (key: string, value: unknown) => void;
  changed: (key: string) => boolean;
  /** How many unsaved values each subject has, for the dots in the list. */
  subjects: ReadonlySet<string>;
  disabled: boolean;
}
const DraftContext = createContext<Draft | null>(null);
export const useDraft = () => useContext(DraftContext)!;

export function DraftProvider({ state, busy, onSave, onPost, screens }: { /** Open 공지 쓰기 with what has just been changed. */ onPost: (draft: PostDraft) => void; state: AdminState; busy: boolean; onSave: (input: ConsoleSave) => Promise<void>; /** The screens; the save bar comes after them. */ screens: ReactNode }) {
  // `from` is what the operator saw when they first touched the value. The server refuses the save if it has moved since.
  const [edits, setEdits] = useState<Record<string, { from: unknown; to: unknown }>>({});
  const [asking, setAsking] = useState(false);
  const draft = useMemo<Draft>(() => ({
    disabled: busy,
    read: key => key in edits ? edits[key]!.to : state.values[key],
    changed: key => key in edits,
    subjects: new Set(Object.keys(edits).map(key => CONSOLE_FIELDS.get(key)!.subject.id)),
    set: (key, value) => setEdits(now => {
      const from = key in now ? now[key]!.from : state.values[key], { [key]: _, ...rest } = now;
      return same(from, value) ? rest : { ...rest, [key]: { from, to: value } };
    }),
  }), [edits, state.values, busy]);
  const keys = Object.keys(edits), one = draft.subjects.size === 1;
  const problem = keys.length ? changesProblem(CONSOLE_FIELDS, Object.fromEntries(keys.map(key => [key, edits[key]!.to])), key => state.values[key]) : null;
  return <DraftContext.Provider value={draft}>
    {screens}
    {keys.length > 0 && <section className="ops ops-savebar" aria-label="바꾼 값">
      <div><strong>바꾼 값 {keys.length}개</strong>
        {problem ? <p role="alert">{problem}</p> : <ul>{keys.slice(0, 3).map(key => { const [from, to] = texts(key, edits[key]!); return <li key={key}>{one ? CONSOLE_FIELDS.get(key)!.field.label : label(key)} {from} → <b>{to}</b></li>; })}{keys.length > 3 && <li>외 {keys.length - 3}개</li>}</ul>}</div>
      <button type="button" className="ops-button ghost" disabled={busy} onClick={() => setEdits({})}>되돌리기</button>
      <button type="button" className="ops-button main" disabled={busy || !!problem} onClick={() => setAsking(true)}>저장</button>
    </section>}
    {asking && <SaveWindow edits={edits} onClose={() => setAsking(false)} onSave={async (input, tell) => { const draft = tell && postAbout(edits, input.at ?? null); await onSave(input); setEdits({}); setAsking(false); if (draft) onPost(draft); }} />}
  </DraftContext.Provider>;
}

const label = (key: string) => { const { field, subject } = CONSOLE_FIELDS.get(key)!; return `${subject.name} ${field.label}`; };
const texts = (key: string, { from, to }: { from: unknown; to: unknown }) => changeText(CONSOLE_FIELDS.get(key)!.field, from, to, stockName);
/** The first words of a 공지 about a change. What a player never sees is for the operator to take out. */
function postAbout(edits: Record<string, { from: unknown; to: unknown }>, wanted: string | null): PostDraft {
  const keys = Object.keys(edits), names = [...new Set(keys.map(key => CONSOLE_FIELDS.get(key)!.subject.name))], now = Date.now();
  const at = Math.max(...keys.map(key => startsAt(CONSOLE_FIELDS.get(key)!.card.when, now, wanted ? Date.parse(wanted) : null)));
  const what = names.length > 2 ? `${names[0]} 등 ${names.length}가지` : names.join(", ");
  const lines = keys.slice(0, POST_RULES.lines).map(key => { const [from, to] = texts(key, edits[key]!), name = names.length > 1 ? label(key) : CONSOLE_FIELDS.get(key)!.field.label; return key.startsWith("text.") ? `${attach(name, "를")} 새로 썼어요.` : `${name}: ${from}에서 ${attach(to, "로")} 바뀌어요.`.slice(0, POST_RULES.lineMax); });
  return { ...emptyPost(), title: `${attach(what, "가")} 달라져요`.slice(0, POST_RULES.titleMax), summary: at > now ? `${momentText(at)}부터 바뀌어요.` : "지금부터 바뀌었어요.", lines, when: at > now ? "date" : "now", ...(at > now && { at }) };
}
/** One changed value, before and after. The change history draws its rows with it too. */
export function Change({ name, from, to, side }: { name: string; from: string; to: string; side?: ReactNode }) {
  return <li className="ops-change"><span>{name}</span><span>{from && <><s>{from}</s> → </>}<b>{to}</b></span>{side}</li>;
}

function SaveWindow({ edits, onClose, onSave }: { edits: Record<string, { from: unknown; to: unknown }>; onClose: () => void; onSave: (input: ConsoleSave, tell: boolean) => Promise<void> }) {
  const [tell, setTell] = useState(false);
  const [mode, setMode] = useState<"soon" | "date">("soon"), [at, setAt] = useState(() => startsAt("tomorrow", Date.now()));
  const [note, setNote] = useState(""), [saving, setSaving] = useState(false), [error, setError] = useState("");
  const keys = Object.keys(edits), whens = new Set(keys.map(key => CONSOLE_FIELDS.get(key)!.card.when));
  const soon = [whens.has("now") && "바로 적용되는 값은 지금부터 달라져요.", whens.has("board") && "하던 판은 지금 설정으로 끝나고 다음 판부터 달라져요.", whens.has("tomorrow") && "내일 0시부터인 값은 오늘까지 지금 그대로예요.", whens.has("week") && "주간 랭킹 보상은 다음 주 월요일에 시작하는 랭킹부터예요.", whens.has("month") && "월간 랭킹 보상은 다음 달 1일에 시작하는 랭킹부터예요."].filter(Boolean).join(" ");
  async function save() {
    setSaving(true); setError("");
    try { await onSave({ changes: edits, at: mode === "date" ? new Date(at).toISOString() : null, note: note.trim() }, tell); }
    catch (cause) { setError(explain(cause)); setSaving(false); }
  }
  return <Window title="이렇게 바꿀까요?" busy={saving} onClose={onClose}>
    <ul className="ops-changes">{keys.map(key => { const [from, to] = texts(key, edits[key]!); return <Change key={key} name={label(key)} from={from} to={to} side={<WhenChip when={CONSOLE_FIELDS.get(key)!.card.when} />} />; })}</ul>
    <div className="ops-form">
      <strong>언제부터 바꿀까요?</strong>
      <Seg full label="언제부터" value={mode} options={[["soon", "가능한 가장 빨리"], ["date", "날짜 고르기"]]} disabled={saving} onChange={setMode} />
      {mode === "date" && <MomentPick value={at} label="바꿀 때" onChange={setAt} />}
      <p className="ops-note">{mode === "soon" ? soon : at <= Date.now() ? "지금보다 뒤를 골라 주세요." : `${momentText(at)}부터 적용해요.${whens.has("tomorrow") ? " 하루 단위로 바뀌는 값은 그날 0시부터예요." : ""}${whens.has("week") || whens.has("month") ? " 랭킹 보상은 그 뒤에 처음 시작하는 랭킹부터예요." : ""}`}</p>
      <label className="ops-label">바꾸는 이유 <small>적어 두면 변경 기록에 남아요</small>
        <input value={note} maxLength={200} disabled={saving} placeholder="예: 참여가 줄어서 1등 골드를 올려요" onChange={event => setNote(event.target.value)} /></label>
      <Row label="공지 초안도 만들기" desc="저장한 뒤 공지 쓰기가 열려요"><Switch on={tell} label="공지 초안도 만들기" disabled={saving} onChange={setTell} /></Row>
    </div>
    {error && <p className="ops-error" role="alert">{error}</p>}
    <div className="ops-pair"><button type="button" className="ops-button soft" disabled={saving} onClick={onClose}>더 고치기</button>
      <button type="button" className="ops-button main" disabled={saving || (mode === "date" && at <= Date.now())} onClick={() => void save()}>{saving ? "저장 중…" : "저장하기"}</button></div>
  </Window>;
}
