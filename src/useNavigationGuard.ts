import { useLayoutEffect, useRef } from "react";

let guard: ((event: Event) => void) | null = null;
/** The router asks first: window events may reach it before a screen's listeners. */
export function navigationHandled(event: PopStateEvent | HashChangeEvent) {
  if (!guard) return false;
  guard(event);
  return true;
}

/** Keep the current screen mounted. A swipe has already changed the hash
 * when popstate fires. Return to the original entry before asking to leave. */
export function useNavigationGuard(active: boolean, onBack: () => void) {
  const back = useRef(onBack);
  back.current = onBack;
  useLayoutEffect(() => {
    if (!active) return;
    const url = location.href, state = history.state;
    const navigation = (window as { navigation?: {
      currentEntry: NavigationHistoryEntry | null;
      entries(): NavigationHistoryEntry[];
    } }).navigation;
    const origin = navigation?.currentEntry?.index;
    // On a direct link or a browser without entry indices, give Back one
    // same-document step. Don't add a step on each cancelled exit.
    let extra = false, restoring = false, disposed = false;
    queueMicrotask(() => {
      if (disposed || (origin !== undefined && navigation?.entries()[origin - 1]?.sameDocument)) return;
      history.pushState({ ...state, guarded: true }, "");
      extra = true;
    });
    const changed = (event: Event) => {
      const index = navigation?.currentEntry?.index;
      const distance = origin !== undefined && index !== undefined ? origin + Number(extra) - index : null;
      const home = location.href === url && (distance === null ? history.state?.guarded : distance === 0);
      if (home) {
        if (restoring) { restoring = false; back.current(); }
        return;
      }
      if (restoring && event.type === "hashchange") return;
      if (distance === 0) {
        // A replaced hash has no previous entry to go back to.
        history.replaceState(extra ? { ...state, guarded: true } : state, "", url);
        back.current();
        return;
      }
      // A swipe can skip the extra entry on older phones. Previously visited
      // routes carry scroll-memory's place, while a newly opened hash has none.
      if (distance === null && location.href === url) {
        history.pushState({ ...state, guarded: true }, "");
        restoring = false;
        back.current();
        return;
      }
      restoring = true;
      history.go(distance ?? (history.state?.place ? 1 : -1));
    };
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
    guard = changed;
    window.addEventListener("beforeunload", warn);
    return () => {
      disposed = true;
      if (guard === changed) guard = null;
      window.removeEventListener("beforeunload", warn);
      if (extra && history.state?.guarded) history.back();
    };
  }, [active]);
}
