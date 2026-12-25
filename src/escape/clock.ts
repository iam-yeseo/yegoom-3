import type { EscapeRun } from '../../shared/escape';

const now = () => performance.now();
/** Longer than this between two ticks and the phone was asleep, not played on. */
const ASLEEP_MS = 5_000;

/** The browser and server both keep a cumulative time for this attempt, without hint penalties.
 * An answer can advance the server's share, but can never erase play during or before the request. */
export class Clock {
  private run: EscapeRun | null = null;
  private ms = 0;
  private since: number | null = null;
  constructor(private readonly key: string) {}

  private elapsed() { return this.ms + (this.since === null ? 0 : Math.min(now() - this.since, ASLEEP_MS)); }
  /** Time still missing from the server's copy. */
  time() { return Math.max(0, this.elapsed() - (this.run?.played ?? 0)); }

  saved(next: EscapeRun | null) {
    const before = this.run, run = next?.finished === null ? next : null;
    if (before && before.id !== run?.id) {
      try { localStorage.removeItem(this.key + '.' + before.id); } catch { /* optional */ }
    }
    this.ms = run && before?.id === run.id ? Math.max(this.elapsed(), run.played) : run?.played ?? 0;
    this.run = run;
    if (this.since !== null) this.since = now();
    if (run) this.reconcile();
  }

  /** Merge the highest total at this revision. Separate keys isolate restarts. Old tabs cannot
   * replace the next revision, even if they wake up after a long sleep. */
  private reconcile() {
    const run = this.run;
    if (!run) return;
    try {
      const key = this.key + '.' + run.id;
      const stored = localStorage.getItem(key);
      if (stored) {
        const [revision, total] = JSON.parse(stored);
        if (revision > run.revision) return;
        // The page may have closed while the previous action's answer was in flight.
        // Carry its unacknowledged total forward, never into a different attempt.
        if (Number.isSafeInteger(total)) {
          this.ms = Math.max(this.ms, total);
          if (revision === run.revision && total >= Math.round(this.ms)) return;
        }
      } else {
        // Older clients saved a delta under the account/episode key.
        const legacy = localStorage.getItem(this.key);
        if (legacy) {
          const [save, delta] = JSON.parse(legacy);
          if (save === run.id + '.' + run.revision && Number.isSafeInteger(delta) && delta > 0)
            this.ms = Math.max(this.ms, run.played + delta);
        }
      }
      localStorage.setItem(key, JSON.stringify([run.revision, Math.round(this.ms)]));
    } catch { /* Storage is optional. */ }
  }

  /** Only a visible episode ticks. Flush once on leaving, including a navigation or a
   * trip to the back-forward cache. Re-read another tab's progress before resuming. */
  watch(flush: () => void) {
    const tick = () => {
      if (this.since === null) return;
      this.ms = this.elapsed();
      this.since = now();
      this.reconcile();
    };
    const pause = () => {
      if (this.since === null) return;
      tick();
      this.since = null;
      if (this.run && Math.round(this.time()) > 0) flush();
    };
    const resume = () => {
      if (document.hidden) return pause();
      if (this.since !== null) return;
      this.reconcile();
      this.since = now();
    };
    resume();
    const timer = window.setInterval(tick, 1000);
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('pagehide', pause);
    window.addEventListener('pageshow', resume);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('pagehide', pause);
      window.removeEventListener('pageshow', resume);
      pause();
    };
  }
}
