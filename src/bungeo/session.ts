import { act, advance, closedAt, DURATION, waveEnd, dayAt, type Action, type Run, type SetupAction } from '../../shared/bungeo';
import type { BungeoHistory, BungeoRequest, BungeoView } from '../../shared/bungeo-api';
import { getBungeo, postBungeo, refusedByServer } from '../api';
import { createPreview } from './preview';

type Actions = NonNullable<BungeoRequest['actions']>;
type Journal = { slot: number; revision: number; elapsed: number; batch?: BungeoRequest; tail: Actions; tab: string };
export type Screen = {
  view?: BungeoView; now: number; active: boolean; busy: boolean; error: string; report?: BungeoHistory;
  /** Play that has left the counter but has not reached the server yet. */
  pending: boolean;
};
// The journal key is shared by every tab of one account, so each journal
// names the tab that wrote it. A reload keeps the tab; a second tab does not.
function tabId() {
  try {
    let id = sessionStorage.getItem('yegoom.bungeo.tab');
    if (!id) sessionStorage.setItem('yegoom.bungeo.tab', id = crypto.randomUUID());
    return id;
  } catch { return ''; }
}
const message = (e: unknown) => e instanceof Error ? e.message : '연결이 불안정해요. 다시 확인해 주세요.';

// One writer per screen. While the server replays the last batch the player
// can continue baking. The immutable batch and newer taps are journalled
// separately, so even a reload after a lost response can retry the same ID.
export class Session {
  private key: string;
  private preview?: ReturnType<typeof createPreview>;
  private emit?: (state: Screen) => void;
  private state: Screen = { now: Date.now(), active: false, busy: false, error: '', pending: false };
  private tab = tabId();
  private journal?: Journal;
  private offset = 0;
  private started = 0;
  private sending = false;
  private pollAt = 0;
  private interval = 0;
  private generation = 0;
  private refreshAt = 0;

  constructor(private userId: string, demo: boolean) {
    this.key = 'yegoom.bungeo.v1.' + userId;
    if (demo) this.preview = createPreview(userId);
  }
  private publish(update: Partial<Screen>) {
    const state = { ...this.state, ...update };
    this.state = { ...state, pending: !!this.journal && !state.active };
    this.emit?.(this.state);
  }
  private save() {
    if (this.preview) return;
    try {
      if (this.journal) localStorage.setItem(this.key, JSON.stringify(this.journal));
      else localStorage.removeItem(this.key);
    } catch { /* still checkpoint online */ }
  }
  private post(req: BungeoRequest, keepalive = false) {
    return this.preview ? Promise.resolve(this.preview.write(req)) : postBungeo(this.userId, req, keepalive);
  }
  private accept(view: BungeoView) {
    this.offset = view.now - Date.now();
    this.publish({ view, now: view.now, busy: false, error: '' });
  }
  connect(emit: (state: Screen) => void) {
    this.emit = emit;
    void this.reload();
    this.interval = window.setInterval(this.tick, 90);
    window.addEventListener('pagehide', this.pause);
    document.addEventListener('visibilitychange', this.visibility);
    window.addEventListener('online', this.retry);
    return () => {
      this.emit = undefined;
      this.generation++;
      window.clearInterval(this.interval);
      window.removeEventListener('pagehide', this.pause);
      document.removeEventListener('visibilitychange', this.visibility);
      window.removeEventListener('online', this.retry);
      this.pause();
    };
  }
  private visibility = () => {
    if (document.hidden) this.pause();
    else if (!this.sending && !this.state.busy) this.retry();
  };
  retry = () => {
    if (this.sending || this.state.busy) return;
    if (this.journal) {
      // Away from the counter the lobby waits for this save.
      if (!this.state.active) this.publish({ busy: true, error: '' });
      void this.sync();
    } else if (!this.state.active) void this.reload();
  };
  private async reload() {
    const id = ++this.generation;
    this.publish({ active: false, busy: true });
    try {
      const view = this.preview ? this.preview.read() : await getBungeo(this.userId);
      if (id !== this.generation) return;
      this.refreshAt = 0;
      this.accept(view);
      if (this.preview) return;
      let saved: Journal | null = null;
      try { saved = JSON.parse(localStorage.getItem(this.key) || 'null'); } catch { /* ignore unavailable storage */ }
      if (!saved) return;
      if (view.run && !view.run.finished && !view.closed && saved.slot === view.slot &&
          (view.revision === saved.revision || (saved.batch && view.revision === saved.revision + 1)) &&
          saved.elapsed >= view.run.elapsed && Array.isArray(saved.tail) && (!saved.batch || saved.batch.op === 'sync')) {
        // Another tab may still be playing from this journal. Its sent batch
        // is safe to repeat under the same ID, but its newer taps are its own:
        // sending them from here would move the revision under that tab.
        if (saved.tab === this.tab) this.journal = saved;
        else if (saved.batch) this.journal = { ...saved, tab: this.tab, tail: [], elapsed: saved.batch.elapsed ?? saved.elapsed };
        else return;
        // Always let the Worker validate locally recovered actions.
        this.publish({busy: true});
        void this.sync();
      } else this.save();
    } catch (e) {
      if (id === this.generation) this.publish({ busy: false, error: message(e) });
    }
  }
  private async configure(op: 'start'|'setup', setup?: SetupAction) {
    const {view, busy} = this.state;
    if (!view || busy || this.sending || this.state.active || view.closed || this.journal) return;
    this.publish({ busy: true, error: '' });
    try {
      const updated = await this.post({ op, setup, revision: view.revision, requestId: crypto.randomUUID(), expectedSlot: view.slot });
      this.accept(updated);
      if (op === 'start' && this.emit && !document.hidden && updated.run && !updated.run.finished) this.begin(updated.run);
    } catch (e) {
      await this.reload();
      this.publish({error: message(e)});
    }
  }
  setup = (action: SetupAction) => { void this.configure('setup', action); };
  start = () => {
    const {busy, view} = this.state;
    if (!view || busy || view.closed || this.sending || waveEnd(view.slot, view.hours) - (Date.now() + this.offset) < 1500) return;
    if (this.journal) return this.retry();
    if (!view.run) void this.configure('start');
    else if (!view.run.finished) this.begin(view.run);
  };
  private begin(run: Run) {
    this.started = performance.now() - run.elapsed;
    this.pollAt = performance.now() + 5000;
    this.publish({active: true, error: '', report: undefined});
  }
  dismiss = () => this.publish({ report: undefined });
  private step(action?: Action) {
    const {active, view} = this.state;
    if (!active || !view?.run || view.run.finished) return;
    const elapsed = Math.max(view.run.elapsed, Math.min(DURATION, Math.round(performance.now() - this.started)));
    const before = advance(view.run, elapsed);
    const after = action && !before.finished ? act(before, action) : before;
    const j = this.journal ??= {slot: view.slot, revision: view.revision, elapsed, tail: [], tab: this.tab};
    j.elapsed = after.elapsed;
    if (action && after !== before) j.tail.push({at: before.elapsed, action});
    if (action || after.finished) this.save();
    this.publish({view: {...view, run: after}, now: Date.now() + this.offset, active: !after.finished, busy: after.finished});
    if (after.finished) void this.sync();
    return action && after !== before ? after : undefined;
  }
  play = (action: Action) => this.step(action);
  pause = () => {
    if (!this.state.active) return;
    this.step();
    this.publish({active: false, busy: true});
    this.save();
    void this.sync(true);
  };
  private tick = () => {
    const {view, active, busy} = this.state;
    if (!view || document.hidden) return;
    const now = Date.now() + this.offset;
    if (now >= view.nextSlotAt || dayAt(now) !== dayAt(view.slot) || (!view.closed && closedAt(now))) {
      if (!busy && !this.sending && performance.now() >= this.refreshAt) {
        this.journal = undefined;
        this.refreshAt = performance.now() + 3000;
        void this.reload();
      }
      if (active) this.publish({active: false});
      return;
    }
    if (!active) {
      if (Math.abs(this.state.now - now) > 900) this.publish({now});
      return;
    }
    // Flush the last taps while the server still accepts this slot.
    if (now + 1500 >= waveEnd(view.slot, view.hours)) return this.pause();
    this.step();
    if (performance.now() >= this.pollAt || (this.journal?.tail.length ?? 0) > 120) {
      this.pollAt = performance.now() + 6500;
      void this.sync();
    }
  };
  private async sync(keepalive = false) {
    if (this.sending || !this.journal) return;
    this.sending = true;
    try {
      while (this.journal) {
        const j: Journal = this.journal;
        if (!j.batch) {
          j.batch = {op:'sync', revision:j.revision, expectedSlot:j.slot, elapsed:j.elapsed,
            actions:j.tail.splice(0, 200), requestId:crypto.randomUUID()};
          if (j.tail.length) j.batch.elapsed = j.batch.actions!.at(-1)!.at;
          this.save();
        }
        const view = await this.post(j.batch, keepalive || !this.state.active);
        j.revision = view.revision;
        const done = view.run?.finished;
        const dirty = !done && view.run && (j.tail.length || view.run.elapsed < j.elapsed);
        j.batch = undefined;
        if (!dirty) this.journal = undefined;
        this.save();
        if (done || !view.run) {
          this.accept(view);
          this.publish({ active:false, report: view.history.find(row => row.slot === j.slot) });
          break;
        }
        if (!this.state.active && dirty) continue;
        // Keep the locally animated clock ahead of the acknowledged checkpoint.
        if (this.state.active) this.publish({view:{...view, run:this.state.view!.run}, error:''});
        else this.accept(view);
        break;
      }
    } catch (e) {
      if (refusedByServer(e)) {
        this.journal = undefined;
        this.save();
        if (this.emit) await this.reload();
      }
      this.publish({busy:false, error:message(e)});
    } finally {
      this.sending = false;
    }
  }
}
