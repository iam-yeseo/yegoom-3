import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { MAX_TICKET_BATCH } from "../../shared/balance";
import { openSheet } from "../motion";

export function useTicketQuantity(tickets: number, pending: { quantity?: number } | null, disabled: boolean, limit: number = MAX_TICKET_BATCH) {
  const [count, setCount] = useState(1);
  const max = Math.min(tickets, limit);
  // A retry keeps the original amount, even if those tickets were already spent.
  const quantity = pending ? pending.quantity ?? 1 : Math.max(1, Math.min(count, max));
  const controls = max > 1 && !pending && <div className="ticket-quantity" role="group" aria-label="사용 수량">
    <span>사용 수량</span>
    <button aria-label="수량 줄이기" disabled={disabled || quantity === 1} onClick={() => setCount(quantity - 1)}>−</button>
    <output>{quantity}장</output>
    <button aria-label="수량 늘리기" disabled={disabled || quantity === max} onClick={() => setCount(quantity + 1)}>+</button>
    <button className="ticket-max" disabled={disabled || quantity === max} onClick={() => setCount(max)}>
      {max === tickets ? "전부" : `최대 ${max}장`}
    </button>
  </div>;
  return { quantity, controls, reset: () => setCount(1) };
}

/** The use/buy button of a shop item, pinned to the bottom of the viewport so
 * it stays in reach however far the page is scrolled. It is rendered outside
 * the screen container: a screen transition transforms that container, and a
 * transformed ancestor would un-pin a fixed child. */
export function BuyBar({ children, label, controls }: { children: ReactNode; label: string; controls?: ReactNode }) {
  return createPortal(<div className="shop-buy-bar" role="group" aria-label={label}>
    {controls}
    <div className="shop-purchase-actions">{children}</div>
  </div>, document.body);
}

/** A centered result modal (draw numbers, scratch result, evolution result). */
export function ResultDialog({ label, className = "", onClose, children }: { label: string; className?: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => openSheet(dialog.current!), []);
  return <dialog ref={dialog} className={`launch-dialog result-dialog ${className}`} aria-label={label}
    onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    {children}
  </dialog>;
}
