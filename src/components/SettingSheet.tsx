import { useEffect, useId, useRef, type ReactNode } from "react";
import { openSheet } from "../motion";
import { Chevron } from "./UI";
import "../password.css";

/** One line of a settings card: what it is, how it is set now, and the way in. */
export function SettingRow({ label, value, disabled = false, onClick }: { label: string; value?: ReactNode; disabled?: boolean; onClick: () => void }) {
  return <button type="button" className="setting-row" disabled={disabled} onClick={onClick}>
    <strong>{label}</strong>
    {value !== undefined && <span>{value}</span>}
    <Chevron direction="right" size={16} width={3.2} />
  </button>;
}

/** The window a settings row opens. It stays put while something is being saved. */
export function SettingSheet({ title, side, busy = false, closeLabel = "닫기", actions, onClose, children }: { title: string; /** Next to the title. */ side?: ReactNode; busy?: boolean; closeLabel?: string; actions?: ReactNode; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => {
    const close = openSheet(dialog.current!);
    // A sheet that is only read has nothing to focus but 닫기 at its end: start at the top instead.
    if (document.activeElement?.classList.contains("setting-close")) {
      document.getElementById(heading)?.focus({ preventScroll: true });
      dialog.current!.scrollTop = 0;
    }
    return close;
  }, [heading]);
  const close = () => { if (!busy) onClose(); };
  return <dialog ref={dialog} className="password-dialog setting-dialog" aria-labelledby={heading} aria-busy={busy}
    onCancel={event => { event.preventDefault(); close(); }} onClick={event => { if (event.target === event.currentTarget) close(); }}>
    <div className="setting-sheet">
      {side ? <header><h2 id={heading} tabIndex={-1}>{title}</h2>{side}</header> : <h2 id={heading} tabIndex={-1}>{title}</h2>}
      {children}
      {actions ?? <button type="button" className="text-button setting-close" disabled={busy} onClick={close}>{closeLabel}</button>}
    </div>
  </dialog>;
}
