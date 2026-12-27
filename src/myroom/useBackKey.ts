import { useCallback, useEffect, useRef, useState } from 'react';

/** The phone's back button closes what is open over the room first, and leaves
 * the room only when nothing is. Each layer has an entry of its own in the
 * browser history, which goes again when the layer is closed by its button. */
export function useBackKey(depth: number, closeTop: () => void) {
  const pushed = useRef(0), own = useRef(0), then = useRef<(() => void) | null>(null);
  const close = useRef(closeTop);
  close.current = closeTop;
  const [turn, settle] = useState(0);
  useEffect(() => {
    const back = () => {
      if (own.current) {
        own.current--;
        const next = then.current;
        then.current = null;
        next?.();
        return;
      }
      if (!pushed.current) return;
      pushed.current--;
      close.current();
      // Closing may have been refused, or have asked first: put the entry back.
      settle(n => n + 1);
    };
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, []);
  useEffect(() => {
    try {
      while (pushed.current < depth) { history.pushState(history.state, ''); pushed.current++; }
      if (pushed.current > depth) {
        const steps = pushed.current - depth;
        pushed.current = depth;
        own.current++;
        history.go(-steps);
      }
    } catch { /* Frames without a history of their own have no back button either. */ }
  }, [depth, turn]);
  /** Runs once the layers' entries are gone, so that the next screen follows the room. */
  return useCallback((next: () => void) => { if (pushed.current) then.current = next; else next(); }, []);
}
