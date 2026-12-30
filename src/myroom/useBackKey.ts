import { useCallback, useEffect, useRef, useState } from 'react';

/** The phone's back button closes what is open over the room first, and leaves
 * the room only when nothing is. Each layer has an entry of its own in the
 * browser history, which goes again when the layer is closed by its button. */
export function useBackKey(depth: number, closeTop: () => void) {
  const pushed = useRef(0), then = useRef<(() => void) | null>(null);
  // Going back takes the browser a moment, and where to is settled when it is asked. An entry that was added
  // meanwhile would be left out as well, and closing that layer would leave the room. So until it has arrived, everything waits.
  const going = useRef(false);
  const close = useRef(closeTop), wanted = useRef(depth);
  close.current = closeTop;
  const [turn, again] = useState(0);
  const settle = useCallback(() => {
    if (going.current) return;
    try {
      while (pushed.current < wanted.current) { history.pushState(history.state, ''); pushed.current++; }
      if (pushed.current > wanted.current) {
        const steps = pushed.current - wanted.current;
        pushed.current = wanted.current;
        going.current = true;
        history.go(-steps);
      }
    } catch { going.current = false; /* Frames without a history of their own have no back button either. */ }
  }, []);
  useEffect(() => {
    const back = () => {
      if (going.current) {
        going.current = false;
        settle();
        if (going.current) return;
        const next = then.current;
        then.current = null;
        next?.();
        return;
      }
      if (!pushed.current) return;
      pushed.current--;
      close.current();
      // Closing may have been refused, or have asked first: put the entry back.
      again(n => n + 1);
    };
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, []);
  useEffect(() => { wanted.current = depth; settle(); }, [depth, turn]);
  /** Runs once the layers' entries are gone, so that the next screen follows the room. */
  return useCallback((next: () => void) => { if (pushed.current || going.current) then.current = next; else next(); }, []);
}
