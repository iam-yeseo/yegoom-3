import { useEffect, useRef, useState, type ReactNode } from "react";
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

/** A centered result modal (draw numbers, scratch result, evolution result). */
export function ResultDialog({ label, className = "", onClose, children }: { label: string; className?: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const openedAt = useRef(0);
  useEffect(() => { openedAt.current = performance.now(); return openSheet(dialog.current!); }, []);
  return <dialog ref={dialog} className={`launch-dialog result-dialog ${className}`} aria-label={label}
    onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => {
      // A finger still scratching when the result appears must not close it unread.
      if (event.target === event.currentTarget && performance.now() - openedAt.current > 500) onClose();
    }}>
    {children}
  </dialog>;
}
