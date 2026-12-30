/** When the player last did anything on this page.
 *
 * A screen left open on a desk went on asking the server at full pace for nobody: the home screen every 30 seconds,
 * the chat every 10. Each of those is one of the 100,000 requests a day the free plan allows (docs/free-plan-budget.md).
 * After five minutes without a touch, a key or a pointer the polls slow down, and the first touch after that brings
 * them back at once. */
const IDLE_AFTER_MS = 5 * 60_000, AWAY_AFTER_MS = 30 * 60_000;
let touched = Date.now(), watching = false;
const returns = new Set<() => void>();

function touch() {
  const wasIdle = Date.now() - touched >= IDLE_AFTER_MS;
  touched = Date.now();
  if (wasIdle) for (const listener of [...returns]) listener();
}
function watch() {
  if (watching) return;
  watching = true;
  for (const type of ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"]) window.addEventListener(type, touch, { passive: true, capture: true });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) touch(); });
}

/** How long to wait between polls: `active` while someone is here, at least `idle` after five minutes, `away` after thirty. */
export function pollEvery(active: number, idle: number, away: number): number {
  watch();
  const quiet = Date.now() - touched;
  return quiet < IDLE_AFTER_MS ? active : Math.max(active, quiet < AWAY_AFTER_MS ? idle : away);
}
/** Runs `listener` when the player comes back after the polls had slowed down. */
export function onReturn(listener: () => void): () => void {
  watch();
  returns.add(listener);
  return () => { returns.delete(listener); };
}
