import type { EscapeRun } from '../../shared/escape';

const now = () => performance.now();
/** Longer than this between two ticks and the phone was asleep, not played on. */
const ASLEEP_MS = 5_000;

/** Keep time observed on this page separate from the rest of the attempt. A late read
 * can then update the starting total without moving the instant an answer was given. */
export class Clock {
  private run: EscapeRun | null = null;
  private base = 0;
  private ms = 0;
  private since: number | null = null;
  constructor(private readonly key: string) {}

  /** Visible milliseconds on this page, independent of other devices' saves. */
  mark() { return this.ms + (this.since === null ? 0 : Math.min(now() - this.since, ASLEEP_MS)); }
  /** Time still missing from the server's copy at the given instant. */
  time(at = this.mark()) { return Math.max(0, this.base + at - (this.run?.played ?? 0)); }

  saved(next: EscapeRun | null, { resumedAt }: { resumedAt?: number } = {}) {
    const before = this.run, run = next?.finished === null ? next : null;
    if (before && before.id !== run?.id) {
      try { localStorage.removeItem(this.key + '.' + before.id); } catch { /* optional */ }
    }
    if (run && before?.id === run.id) {
      // The resume read precedes all actions on return, even if it took seconds to arrive.
      this.base = Math.max(this.base, run.played - (resumedAt ?? this.mark()));
    } else {
      this.ms = 0;
      this.base = run?.played ?? 0;
      // A replacement attempt starts timing only when its own room opens.
      this.since = null;
    }
    this.run = run;
    if (run) this.reconcile();
  }

  /** Merge the highest total for this attempt. Separate keys isolate restarts. Old tabs
   * cannot replace the next revision, even if they wake up after a long sleep. */
  private reconcile() {
    const run = this.run;
    if (!run) return;
    try {
      const key = this.key + '.' + run.id, at = this.mark();
      const stored = localStorage.getItem(key);
      if (stored) {
        const [revision, total] = JSON.parse(stored);
        // The page may have closed while the previous action's answer was in flight.
        // Carry its unacknowledged total forward, never into a different attempt.
        if (Number.isSafeInteger(total)) {
          this.base = Math.max(this.base, total - at);
          if (revision === run.revision && total >= Math.round(this.base + at)) return;
        }
        if (revision > run.revision) return;
      } else {
        // Older clients saved a delta under the account/episode key.
        const legacy = localStorage.getItem(this.key);
        if (legacy) {
          const [save, delta] = JSON.parse(legacy);
          if (save === run.id + '.' + run.revision && Number.isSafeInteger(delta) && delta > 0)
            this.base = Math.max(this.base, run.played + delta - at);
        }
      }
      localStorage.setItem(key, JSON.stringify([run.revision, Math.round(this.base + at)]));
    } catch { /* Storage is optional. */ }
  }

  /** Only a visible episode ticks. Flush once on leaving, including a navigation or a
   * trip to the back-forward cache. Re-read the save once per return to the screen. */
  watch(flush: () => void, refresh?: (at: number) => void) {
    const tick = () => {
      if (this.since === null) return;
      this.ms = this.mark();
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
      if (this.since !== null || !this.run) return;
      this.reconcile();
      this.since = now();
      refresh?.(this.ms);
    };
    // Entering the episode already loaded its save.
    if (!document.hidden) this.since = now();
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
