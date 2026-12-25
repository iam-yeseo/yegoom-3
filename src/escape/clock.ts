import type { EscapeRun } from '../../shared/escape';

const now = () => performance.now();
/** Longer than this between two ticks and the phone was asleep, not played on. */
const ASLEEP_MS = 5_000;

/** Time played since the server last saved the run. It passes only while the episode is on the
 * screen. Every action takes it along for the server to add up, and until then it is kept on
 * this device, so that closing the app or reloading the page neither loses nor adds any. */
export class Clock {
  private save = '';
  private ms = 0;
  private since: number | null = null;
  constructor(private readonly key: string) {}

  time() { return this.ms + (this.since === null ? 0 : Math.min(now() - this.since, ASLEEP_MS)); }

  /** The run is now this one. `sent` is the time the server was told of with the action that changed it. */
  saved(run: EscapeRun | null, sent?: number) {
    const save = run && run.finished === null ? run.id + '.' + run.revision : '';
    if (save === this.save) return;
    // Time that belongs to a save changed by another device is not added to it.
    this.ms = sent === undefined ? this.kept(save) : Math.max(0, this.time() - sent);
    if (this.since !== null) this.since = now();
    this.save = save;
    this.keep();
  }

  /** Runs while the episode is on the screen: not on the front page, nor behind another app. */
  watch() {
    const tick = () => {
      this.ms = this.time();
      this.since = document.hidden ? null : now();
      this.keep();
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
      this.ms = this.time(); this.since = null;
      this.keep();
    };
  }

  private keep() {
    if (this.save) try { localStorage.setItem(this.key, JSON.stringify([this.save, Math.round(this.ms)])); } catch { /* optional */ }
  }
  private kept(save: string) {
    try {
      const [of, ms] = JSON.parse(localStorage.getItem(this.key)!) as [string, number];
      return of === save && ms > 0 ? ms : 0;
    } catch { return 0; }
  }
}
