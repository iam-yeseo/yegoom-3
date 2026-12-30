import { useEffect, useId, useRef, type ReactNode } from 'react';
import { openSheet } from '../motion';
import { Icon } from './Icons';
import './window.css';

/** A white card over the room. The room behind it rests, Esc and the dimmed
 * room close it, and focus goes back to the piece it was opened from. */
export function Window({ title, close, busy = false, side, kind = '', footer, children }: {
  title: string;
  close: () => void;
  /** Something is being saved: it cannot be closed for that moment. */
  busy?: boolean;
  /** Next to the title. */
  side?: ReactNode;
  kind?: string;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null), pressed = useRef(false), name = useId();
  // Not a layout effect: its cleanup would run with this window still in the way of
  // the room, and the focus could not go back to the piece.
  useEffect(() => {
    const shut = openSheet(dialog.current!);
    return shut;
  }, []);
  // The next step of something begins at its title as well.
  useEffect(() => dialog.current!.querySelector<HTMLElement>('h2')!.focus(), [title]);
  return <dialog ref={dialog} className={`mr-window ${kind}`} aria-labelledby={name} aria-busy={busy || undefined}
    onCancel={event => {
      if (event.target !== event.currentTarget) return;
      event.preventDefault();
      if (!busy) close();
    }}
    // Only a press that also began outside closes it, not a drag that ends there.
    onPointerDown={event => { pressed.current = event.target === event.currentTarget; }}
    onClick={event => { if (event.target === event.currentTarget && pressed.current && !busy) close(); }}>
    <div className="mr-window-body">
      <header>
        <h2 id={name} tabIndex={-1}>{title}</h2>
        {side}
        <button type="button" className="mr-close" aria-label="닫기" disabled={busy} onClick={close}><Icon name="close" size={20}/></button>
      </header>
      {children}
      {footer && <footer>{footer}</footer>}
    </div>
  </dialog>;
}

/** While the first answer is on its way. */
export function Waiting({ children }: { children: string }) {
  return <div className="mr-waiting" role="status">
    <p>{children}</p>
    {[0, 1, 2, 3].map(i => <span key={i} aria-hidden="true"><i/><b/><u/></span>)}
  </div>;
}

/** A window that has only something to say: nothing there yet, or it did not work. */
export function Message({ title, children, icon, alert = false, focus = false }: {
  title: string; children?: ReactNode; icon?: ReactNode; alert?: boolean; focus?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (focus) ref.current!.focus(); }, [focus]);
  return <div className="mr-saying" role={alert ? 'alert' : undefined} ref={ref} tabIndex={focus ? -1 : undefined}>
    {icon && <span className="mr-saying-icon" aria-hidden="true">{icon}</span>}
    <strong>{title}</strong>
    {children && <p>{children}</p>}
  </div>;
}

/** A question or a failure over the room, with the way back and the way on. */
export function Ask({ title, children, back, go, onBack, onGo, close, kind = '', art, more, ready = true, busy = false }: {
  title: ReactNode; children: ReactNode;
  /** Without a name for it there is no way back at the moment. */
  back?: string;
  go: string; onBack: () => void; onGo: () => void;
  /** Leaves without an answer, where going back is one that has to be carried out as well. */
  close?: () => void;
  kind?: string;
  /** Between the title and what is said. */
  art?: ReactNode;
  /** Between what is said and the two buttons. */
  more?: ReactNode;
  /** Something has to be chosen before it goes on. */
  ready?: boolean;
  /** The answer is being carried out. */
  busy?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null), name = useId(), text = useId();
  useEffect(() => openSheet(dialog.current!), []);
  // Another question in the same window begins at its title.
  const asked = useRef(title);
  useEffect(() => { if (typeof title === 'string' && asked.current !== title) dialog.current!.querySelector<HTMLElement>('h2')!.focus(); asked.current = title; }, [title]);
  return <dialog ref={dialog} className={`mr-window mr-ask ${kind}`} role="alertdialog" aria-labelledby={name} aria-describedby={text} aria-busy={busy || undefined}
    onCancel={event => { event.preventDefault(); if (!busy) (close ?? onBack)(); }}>
    <div className="mr-window-body">
      {close ? <header><h2 id={name} tabIndex={-1}>{title}</h2>
        <button type="button" className="mr-close" aria-label="닫기" disabled={busy} onClick={close}><Icon name="close" size={20}/></button></header>
        : <h2 id={name} tabIndex={-1}>{title}</h2>}
      {art}
      <p id={text}>{children}</p>
      {more}
      <footer className={back && 'mr-pair'}>
        {back && <button type="button" className="mr-button quiet" disabled={busy} onClick={onBack}>{back}</button>}
        <button type="button" className="mr-button" disabled={!ready || busy} onClick={onGo}>{go}</button>
      </footer>
    </div>
  </dialog>;
}
