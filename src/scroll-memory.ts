/** Where each visited screen was left, so going back returns to the same spot.
 *
 * Every history entry gets a Place, so the browser's back and forward buttons
 * find theirs. The app's own back arrow opens a new entry for the screen
 * underneath, so it looks that screen up in the trail instead: the screens
 * passed on the way here since the last tab. Anything else (a tab, a link, a
 * deeper screen) starts at the top. */
interface Place { route: string; top: number; trail: readonly Place[] }

const places = new Map<string, Place>();
/** Unique across reloads: a reloaded page still carries the old entries' states. */
const session = Math.random().toString(36).slice(2);
let here: Place = { route: "", top: 0, trail: [] };
let target = 0;
/** The page's position while a sheet holds it still (window.scrollY reads 0 then). */
let frozen: number | null = null;
let stopSettling = () => {};

export const freezeScrollTop = (top: number | null) => { frozen = top; };
/** Where the current screen belongs when it first appears. */
export const arrivalScrollTop = () => target;

/** The first screen on the way here: the tab this one was opened from, unless
 * it was reached by a link or a reload. */
export const openedFrom = (): string | undefined => here.trail[0]?.route;
/** The screen just before this one on that way. */
export const cameFrom = (): string | undefined => here.trail.at(-1)?.route;

/** The browser's own name for the current history entry. Older browsers have
 * none and get an id written into the entry instead: a last resort, because a
 * write right after each move can cross with the next move or a reload. */
function entryKey(): string | undefined {
  const { navigation } = window as { navigation?: { currentEntry?: { key: string } | null } };
  return navigation?.currentEntry?.key ?? history.state?.place;
}
function keep(place: Place) {
  let key = entryKey();
  if (!key) {
    key = `${session}-${places.size}`;
    try { history.replaceState({ ...history.state, place: key }, "", location.href); } catch { return; /* sandboxed frames */ }
  }
  places.set(key, place);
}

/** Takes scrolling over from the browser, which restores a position before the
 * screen it belongs to is drawn. A reload is still the browser's to restore. */
export function startScrollMemory(route: string): () => void {
  const own = () => { history.scrollRestoration = "manual"; };
  const release = () => { history.scrollRestoration = "auto"; };
  own();
  here = { route, top: 0, trail: [] };
  keep(here);
  window.addEventListener("pagehide", release);
  window.addEventListener("pageshow", own);
  return () => {
    stopSettling();
    release();
    window.removeEventListener("pagehide", release);
    window.removeEventListener("pageshow", own);
  };
}

/** Records the screen being left and works out where the new one belongs.
 * `inApp` is a move made by the app itself, `tab` one of its five main screens. */
export function moveTo(route: string, { inApp, tab }: { inApp: boolean; tab: boolean }) {
  here.top = frozen ?? window.scrollY;
  const visited = places.get(entryKey() ?? "");
  // A redirect puts another screen into the same entry: that one is new.
  if (visited?.route === route) {
    here = visited;
    target = visited.top;
    return;
  }
  const below = inApp ? [...here.trail].reverse().find(place => place.route === route) : undefined;
  target = below?.top ?? 0;
  here = { route, top: target, trail: below ? below.trail : tab ? [] : [...here.trail, here] };
  keep(here);
}

/** Puts the drawn screen at its place. A screen still loading is too short to
 * reach it, so follow its growth briefly, and give up once the player scrolls. */
export function settleScroll() {
  stopSettling();
  const top = target;
  const place = () => {
    window.scrollTo({ top, behavior: "instant" });
    return window.scrollY >= top - 1;
  };
  if (place() || typeof ResizeObserver === "undefined") return;
  const over = new AbortController();
  const stop = () => over.abort();
  stopSettling = stop;
  const observer = new ResizeObserver(() => { if (place()) stop(); });
  const timer = setTimeout(stop, 3000);
  over.signal.addEventListener("abort", () => { observer.disconnect(); clearTimeout(timer); });
  for (const name of ["wheel", "touchstart", "pointerdown", "keydown"])
    window.addEventListener(name, stop, { passive: true, signal: over.signal });
  observer.observe(document.body);
}
