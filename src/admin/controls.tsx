import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { shownNumber, timeText, type NumberField, type When } from "../../shared/console";
import { openSheet } from "../motion";
import { kstDay } from "./dates";

const ICONS = {
  today: <path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z" />,
  games: <><path d="M7 8h10a5 5 0 0 1 5 5.500A3.500 3.500 0 0 1 15.500 16h-7A3.500 3.500 0 0 1 2 13.500 5 5 0 0 1 7 8z" /><path d="M7 11v3M5.500 12.500h3M16 12h.01M18 13.500h.01" /></>,
  shop: <><path d="M5 8h14l1 12H4z" /><path d="M9 10V7a3 3 0 0 1 6 0v3" /></>,
  people: <><circle cx="9" cy="8" r="3.500" /><path d="M3 20c0-3.500 2.700-6 6-6s6 2.500 6 6M16 5a3.500 3.500 0 0 1 0 6.500M18 14.500c2 .8 3 2.800 3 5.500" /></>,
  event: <><rect x="4" y="11" width="16" height="9.500" rx="2" /><path d="M3 7.500h18V11H3zM12 7.500v13M12 7.500C10.500 3 6 3.500 7 7.500M12 7.500C13.500 3 18 3.500 17 7.500" /></>,
  notice: <path d="M4 10v4h3l8 4V6L7 10zM18 9.500a4 4 0 0 1 0 5" />,
  market: <path d="M3 17l5-5 4 3 8-9M15 6h5v5" />,
  history: <path d="M4 12a8 8 0 1 0 2.500-5.800L4 8.500M4 4v4.500h4.500M12 8v4.500l3 2" />,
  rank: <path d="M4 20V11h5v9M9.500 20V5h5v15M15 20v-6h5v6M3 20h18" />,
  rest: <><rect x="3.500" y="5" width="17" height="15.500" rx="3" /><path d="M3.500 10h17M8 3v4M16 3v4M9 15h6" /></>,
  text: <path d="M5 5h14v4M5 5v4M12 5v14M9 19h6" />,
  more: <path d="M5 12h.01M12 12h.01M19 12h.01" />, back: <path d="M15 5l-7 7 7 7" />, right: <path d="M9 5l7 7-7 7" />, down: <path d="M5 9l7 7 7-7" />, check: <path d="M5 12.500l4.500 4.500L19 7.500" />,
  up: <path d="M6 15l6-6 6 6" />,
  plus: <path d="M12 5v14M5 12h14" />, minus: <path d="M5 12h14" />, close: <path d="M6 6l12 12M18 6L6 18" />,
  lock: <><rect x="5" y="11" width="14" height="9" rx="2.500" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
};
export type IconName = keyof typeof ICONS;
export function Icon({ name, size = 22, width = 2 }: { name: IconName; size?: number; width?: number }) {
  return <svg className="ops-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={name === "more" ? 3.5 : width} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[name]}</svg>;
}

const WHEN: Record<When | "lock", string> = { now: "바로 적용", board: "다음 판부터", tomorrow: "내일 0시부터", week: "다음 주부터", month: "다음 달부터", lock: "바꿀 수 없음" };
export const WhenChip = ({ when }: { when: When | "lock" }) => <span className={`ops-chip ${when}`}>{WHEN[when]}</span>;
export const Chip = ({ tone = "plain", children }: { tone?: "plain" | "now" | "board" | "tomorrow" | "coral"; children: ReactNode }) => <span className={`ops-chip ${tone}`}>{children}</span>;

export function Card({ title, right, desc, className = "", children }: { title?: ReactNode; right?: ReactNode; desc?: ReactNode; className?: string; children?: ReactNode }) {
  const heading = useId();
  return <section className={`ops-card ${className}`} aria-labelledby={title ? heading : undefined}>
    {(title || right) && <header className="ops-card-head"><h2 id={heading}>{title}</h2>{right && <div>{right}</div>}</header>}
    {desc && <p className="ops-card-desc">{desc}</p>}
    {children}
  </section>;
}
/** One thing that can be set: what it is on the left, the control on the right (or below, when it is a wide one). */
export function Row({ label, desc, stack = false, children }: { label: ReactNode; desc?: ReactNode; stack?: boolean; children?: ReactNode }) {
  return <div className={`ops-row${stack ? " stack" : ""}`}>
    <div className="ops-row-text"><strong>{label}</strong>{desc && <small>{desc}</small>}</div>
    {children}
  </div>;
}

export function Switch({ on, label, disabled, onChange }: { on: boolean; label: string; disabled?: boolean; onChange: (on: boolean) => void }) {
  return <button type="button" role="switch" className="ops-switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}><i /></button>;
}

/** Typing may pass through values that are not allowed yet; the limits are checked when the field is left. */
export function Stepper({ field, value, disabled, changed, wide, onChange }: { field: Pick<NumberField, "label" | "unit" | "min" | "max" | "step" | "scale" | "zero">; value: unknown; disabled?: boolean; changed?: boolean; wide?: boolean; onChange: (value: number) => void }) {
  const shown = shownNumber(field as NumberField, value);
  const [typed, setTyped] = useState<string | null>(null);
  const low = Math.min(field.min, field.max), fine = Math.min(field.step, 1);
  const put = (next: number) => onChange(Math.round(Math.min(field.max, Math.max(low, Math.round(next / fine) * fine)) * (field.scale ?? 1) * 1e6) / 1e6);
  // −/+ lands on the next whole step: 103G goes to 110G, not 113G.
  const go = (side: 1 | -1) => { setTyped(null); const at = shown / field.step; put((side > 0 ? Math.floor(at + 1e-9) + 1 : Math.ceil(at - 1e-9) - 1) * field.step); };
  const finish = () => { if (typed !== null) { const next = Number(typed); if (typed.trim() && Number.isFinite(next)) put(next); setTyped(null); } };
  return <span className={`ops-stepper${changed ? " changed" : ""}${wide ? " wide" : ""}`}>
    <button type="button" aria-label={`${field.label} 줄이기`} disabled={disabled || shown <= low} onClick={() => go(-1)}><Icon name="minus" size={16} width={2.6} /></button>
    <input inputMode={fine < 1 ? "decimal" : "numeric"} aria-label={field.label} disabled={disabled} value={typed ?? shown.toLocaleString("ko-KR")}
      style={{ width: `${Math.max(2, String(typed ?? shown.toLocaleString("ko-KR")).length) + 1}ch` }}
      onFocus={event => { const input = event.currentTarget; setTyped(String(shown)); requestAnimationFrame(() => input.select()); }}
      onChange={event => setTyped(event.target.value.replace(/[^0-9.]/g, "").slice(0, 10))} onBlur={finish}
      onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); if (event.key === "ArrowUp" || event.key === "ArrowDown") { event.preventDefault(); go(event.key === "ArrowUp" ? 1 : -1); } }} />
    <em>{field.unit}</em>
    <button type="button" aria-label={`${field.label} 늘리기`} disabled={disabled || shown >= field.max} onClick={() => go(1)}><Icon name="plus" size={16} width={2.6} /></button>
    {!shown && field.zero && <small className="ops-zero">{field.zero}</small>}
  </span>;
}

/** What opens under a field. It turns upward when the room below runs out, and closes on a tap elsewhere or Esc. */
function usePopup() {
  const [open, setOpen] = useState(false), [up, setUp] = useState(false), [right, setRight] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (!open || !root.current) return;
    const field = root.current.getBoundingClientRect(), list = root.current.querySelector<HTMLElement>(".ops-pop")!;
    const bar = document.querySelector(".ops-savebar, .ops-tabs")?.getBoundingClientRect().top ?? innerHeight;
    setUp(field.bottom + list.offsetHeight + 12 > bar && field.top - list.offsetHeight > 70);
    setRight(field.left + list.offsetWidth > innerWidth - 12);
    root.current.querySelector<HTMLElement>('[aria-selected="true"], [aria-pressed="true"]')?.scrollIntoView({ block: "nearest" });
    const away = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  const keys = (event: KeyboardEvent) => {
    if (!open) return;
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setOpen(false); root.current?.querySelector("button")?.focus(); }
    const side = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!side) return;
    event.preventDefault();
    const all = [...root.current!.querySelectorAll<HTMLElement>("[data-option]:not([disabled])")];
    if (all.length) all[(all.indexOf(document.activeElement as HTMLElement) + side + all.length) % all.length]!.focus();
  };
  const shut = () => { setOpen(false); root.current?.querySelector("button")?.focus({ preventScroll: true }); };
  return { open, setOpen, shut, props: { ref: root, onKeyDown: keys }, className: `ops-pop${up ? " above" : ""}${right ? " right" : ""}` };
}

/** One value out of a list. */
export function Drop<T extends string | number>({ value, options, label, disabled, changed, full, shown = options.find(([id]) => id === value)?.[1] ?? "고르기", onChange }: { value: T; /** What the button says, when it does not show a value. */ shown?: string; options: readonly (readonly [T, string])[]; label: string; disabled?: boolean; changed?: boolean; full?: boolean; onChange: (value: T) => void }) {
  const popup = usePopup(), list = useId();
  return <span className={`ops-drop${full ? " full" : ""}`} {...popup.props}>
    <button type="button" className={`ops-field${changed ? " changed" : ""}`} aria-haspopup="listbox" aria-expanded={popup.open} aria-controls={popup.open ? list : undefined} aria-label={`${label}, ${shown}`} disabled={disabled} onClick={() => popup.setOpen(!popup.open)}>
      <span>{shown}</span><Icon name="down" size={16} width={2.6} /></button>
    {popup.open && <span id={list} role="listbox" aria-label={label} className={`${popup.className} ops-list`}>
      {options.map(([id, text]) => <button type="button" key={id} role="option" data-option aria-selected={id === value} onClick={() => { onChange(id); popup.shut(); }}>
        <span>{text}</span>{id === value && <Icon name="check" size={16} width={2.6} />}</button>)}
    </span>}
  </span>;
}

const two = (value: number) => String(value).padStart(2, "0");
const minutesOf = (value: string) => { const [h, m] = value.split(":").map(Number); return h! * 60 + m!; };
/** A time of day, 시 and 분 apart and in ten-minute steps. A value from before the steps stays on the list until it is changed. */
export function ClockPick({ value, min = "00:00", max = "23:50", label, disabled, changed, onChange }: { value: string; min?: string; max?: string; label: string; disabled?: boolean; changed?: boolean; onChange: (value: string) => void }) {
  const at = minutesOf(value), low = minutesOf(min), high = minutesOf(max), h = Math.floor(at / 60), m = at % 60;
  const put = (next: number) => onChange(`${two(Math.floor(next / 60))}:${two(next % 60)}${value.length > 5 ? ":00" : ""}`);
  const fit = (next: number) => put(Math.min(high, Math.max(low, Math.floor(next / 10) * 10)));
  const hours = Array.from({ length: Math.floor(high / 60) - Math.floor(low / 60) + 1 }, (_, i) => Math.floor(low / 60) + i);
  const minutes = [...new Set([...[0, 10, 20, 30, 40, 50].filter(x => h * 60 + x >= low && h * 60 + x <= high), m])].sort((a, b) => a - b);
  return <span className="ops-clock">
    <Drop value={h} options={hours.map(x => [x, `${x}시`])} label={`${label} 시`} disabled={disabled} changed={changed} onChange={x => x !== h && fit(x * 60 + m)} />
    <Drop value={m} options={minutes.map(x => [x, `${two(x)}분`])} label={`${label} 분`} disabled={disabled} changed={changed} onChange={x => x !== m && put(h * 60 + x)} />
  </span>;
}

const week = ["일", "월", "화", "수", "목", "금", "토"];
/** One month, Sunday first. Shared by the date field and the 쉬는 날 calendar. */
export function MonthGrid({ month, onMonth, day }: { month: string; onMonth: (month: string) => void; day: (date: string, weekday: number) => { className?: string; label?: string; note?: string; pressed?: boolean; disabled?: boolean; onPick: () => void } }) {
  const [year, index] = month.split("-").map(Number) as [number, number];
  const first = new Date(Date.UTC(year, index - 1, 1)).getUTCDay(), count = new Date(Date.UTC(year, index, 0)).getUTCDate();
  const move = (side: number) => onMonth(new Date(Date.UTC(year, index - 1 + side, 1)).toISOString().slice(0, 7));
  return <div className="ops-month">
    <div className="ops-month-head"><button type="button" aria-label="이전 달" onClick={() => move(-1)}><Icon name="back" size={18} width={2.4} /></button>
      <strong aria-live="polite">{year}년 {index}월</strong>
      <button type="button" aria-label="다음 달" onClick={() => move(1)}><Icon name="right" size={18} width={2.4} /></button></div>
    <div className="ops-month-grid">
      {week.map(name => <b key={name} aria-hidden="true">{name}</b>)}
      {Array.from({ length: first }, (_, i) => <span key={`b${i}`} />)}
      {Array.from({ length: count }, (_, i) => {
        const date = `${month}-${two(i + 1)}`, weekday = (first + i) % 7, { className = "", label, note, pressed, disabled, onPick } = day(date, weekday);
        return <button type="button" key={date} data-option aria-pressed={pressed} disabled={disabled} className={`w${weekday} ${className}`} aria-label={`${index}월 ${i + 1}일 ${week[weekday]}요일${label ? `, ${label}` : ""}`} onClick={onPick}><span>{i + 1}</span>{note && <small>{note}</small>}</button>;
      })}
    </div>
  </div>;
}
export const dayText = (date: string) => `${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일 ${week[new Date(`${date}T00:00:00Z`).getUTCDay()]}요일`;
export function DatePick({ value, label, min, disabled, changed, onChange }: { value: string; label: string; min?: string; disabled?: boolean; changed?: boolean; onChange: (value: string) => void }) {
  const popup = usePopup(), [month, setMonth] = useState(value.slice(0, 7));
  return <span className="ops-drop full" {...popup.props}>
    <button type="button" className={`ops-field${changed ? " changed" : ""}`} disabled={disabled} aria-haspopup="dialog" aria-expanded={popup.open} aria-label={`${label}, ${dayText(value)}`} onClick={() => { setMonth(value.slice(0, 7)); popup.setOpen(!popup.open); }}><span>{dayText(value)}</span><Icon name="rest" size={18} /></button>
    {popup.open && <span role="dialog" aria-label={`${label} 고르기`} className={`${popup.className} ops-calendar`}>
      <MonthGrid month={month} onMonth={setMonth} day={date => ({ pressed: date === value, className: date === value ? "on" : "", disabled: !!min && date < min, onPick: () => { onChange(date); popup.shut(); } })} />
    </span>}
  </span>;
}
/** A date and a time, as the ISO moment they mean in Korea. */
export function MomentPick({ value, label, onChange }: { value: number; label: string; onChange: (value: number) => void }) {
  const local = new Date(value + 9 * 3_600_000).toISOString(), date = local.slice(0, 10), time = local.slice(11, 16);
  const put = (d: string, t: string) => onChange(Date.parse(`${d}T${t}:00+09:00`));
  return <div className="ops-moment"><DatePick value={date} label={`${label} 날짜`} min={kstDay()} onChange={d => put(d, time)} /><ClockPick value={time} label={label} onChange={t => put(date, t)} /></div>;
}

export function Seg<T extends string>({ value, options, label, disabled, changed, full, onChange }: { value: T; options: readonly (readonly [T, string])[]; label: string; disabled?: boolean; changed?: boolean; full?: boolean; onChange: (value: T) => void }) {
  return <div role="radiogroup" aria-label={label} className={`ops-seg${changed ? " changed" : ""}${full ? " full" : ""}`}>
    {options.map(([id, text]) => <button type="button" key={id} role="radio" aria-checked={id === value} disabled={disabled} onClick={() => onChange(id)}>{text}</button>)}
  </div>;
}

/** The operator's windows look and move like every other one (openSheet), only a little wider. */
export function Window({ title, busy = false, onClose, children }: { title: string; busy?: boolean; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null), heading = useId();
  useEffect(() => openSheet(dialog.current!), []);
  const close = () => { if (!busy) onClose(); };
  return <dialog ref={dialog} className="password-dialog ops ops-window" aria-labelledby={heading} aria-busy={busy} onCancel={event => { event.preventDefault(); close(); }} onClick={event => { if (event.target === event.currentTarget) close(); }}>
    <div className="ops-window-body"><h2 id={heading} tabIndex={-1}>{title}</h2>{children}</div>
  </dialog>;
}
export const showTime = timeText;
