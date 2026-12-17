import { useEffect, useId, useRef, type ReactNode } from "react";
import { CloseIcon } from "../components/UI";
import { openSheet } from "../motion";

/** The one dialog of the play view. Its contents are swapped in place (the
 * element stays), so closing returns the focus to whatever opened the first
 * of them. Escape and a tap on the dimmer close it. */
export function MysteryDialog({ title, viewKey, onClose, children }: { title: string; viewKey: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null), heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  useEffect(() => openSheet(dialog.current!), []);
  const shown = useRef(viewKey);
  useEffect(() => {
    if (shown.current === viewKey) return;
    shown.current = viewKey;
    // New contents: start at the top and announce the new title.
    if (dialog.current) dialog.current.scrollTop = 0;
    heading.current?.focus({ preventScroll: true });
  }, [viewKey]);
  return <dialog ref={dialog} className="launch-dialog mystery-dialog" aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <button className="launch-dialog-close" type="button" aria-label="닫기" onClick={onClose}><CloseIcon /></button>
    <h2 id={titleId} ref={heading} tabIndex={-1}>{title}</h2>
    {children}
  </dialog>;
}

/** Number buttons for a fixed-length code. Digits, Backspace and Enter also work from the keyboard. */
export function Keypad({ length, value, onChange, onSubmit, disabled = false, lockedReason }: {
  length: number; value: string; onChange: (value: string) => void; onSubmit: () => void; disabled?: boolean; lockedReason?: string;
}) {
  const full = value.length === length;
  const push = (digit: string) => { if (value.length < length) onChange(value + digit); };
  return <div className="mystery-keypad" role="group" aria-label={`${length}자리 번호 입력`}
    onKeyDown={event => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (/^\d$/.test(event.key)) { event.preventDefault(); push(event.key); }
      else if (event.key === "Backspace") { event.preventDefault(); onChange(value.slice(0, -1)); }
      else if (event.key === "Enter" && full && !disabled && !lockedReason && !(event.target instanceof HTMLButtonElement)) { event.preventDefault(); onSubmit(); }
    }}>
    <output className="mystery-code" aria-label={`입력한 번호 ${value.length ? value.split("").join(" ") : "없음"}, ${length}자리 중 ${value.length}자리`}>
      {Array.from({ length }, (_, i) => <span key={i} className={value[i] ? "is-filled" : ""} aria-hidden="true">{value[i] ?? ""}</span>)}
    </output>
    <div className="mystery-keys">
      {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map(digit => <button key={digit} type="button" onClick={() => push(digit)}>{digit}</button>)}
      <button type="button" className="is-action" aria-label="한 글자 지우기" disabled={!value.length} onClick={() => onChange(value.slice(0, -1))}>지우기</button>
      <button type="button" onClick={() => push("0")}>0</button>
      <button type="button" className="is-action is-submit" disabled={!full || disabled || !!lockedReason} onClick={onSubmit}>확인</button>
    </div>
    {lockedReason ? <p className="mystery-locked" role="status">{lockedReason}</p>
      : !full && <p className="mystery-keypad-note">{length}칸을 모두 채우면 확인할 수 있어요.</p>}
  </div>;
}
