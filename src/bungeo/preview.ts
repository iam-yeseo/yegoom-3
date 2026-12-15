// The device preview uses the same deterministic game, but cannot call the
// account API or write a lab record. Persist across a preview reload only.
import { act, advance, canStart, closedAt, configure, newProfile, openShop, settle, SLOT_MS, slotAt, startRun } from '../../shared/bungeo';
import type { BungeoRequest, BungeoView } from '../../shared/bungeo-api';

export function createPreview(userId: string) {
  const key = 'yegoom.bungeo.preview.v1.' + userId;
  let state: BungeoView;
  try { state = JSON.parse(sessionStorage.getItem(key) || 'null'); } catch { /* private browsing */ }
  function read(): BungeoView {
    const now = Date.now(), closed = closedAt(now), slot = slotAt(now);
    const prior = state || { revision: 0, profile: newProfile(), history: [], run: null };
    let { profile, run, history, revision } = prior;
    if (run && !run.finished && (run.slot !== slot || closed)) {
      run = { ...run, finished: true };
      profile = settle(profile, run);
      history = [{ slot: run.slot, stats: run.stats, elapsed: run.elapsed, expired: true }, ...history].slice(0, 10);
      revision++;
    }
    if (run && run.slot !== slot) run = null;
    return state = { now, closed, slot, hours: { startHour: 0, intervalHours: SLOT_MS / 3_600_000 },
      nextSlotAt: slot + SLOT_MS, profile, run, history, revision };
  }
  function write(req: BungeoRequest) {
    const view = read();
    if (view.revision !== req.revision || view.closed || view.slot !== req.expectedSlot) return view;
    let { profile, run, history, slot } = view;
    if (req.op === 'setup' && req.setup && (!run || run.finished)) {
      profile = configure(profile, req.setup, view.now);
    } else if (req.op === 'start' && !run && canStart(profile, view.now)) {
      run = startRun(profile, slot, Math.floor(Math.random() * 0x7fff_ffff));
      profile = openShop(profile, slot);
    } else if (req.op === 'sync' && run && !run.finished) {
      for (const {action, at} of req.actions ?? []) run = act(advance(run, at), action);
      run = advance(run, req.elapsed!);
      if (run.finished) {
        profile = settle(profile, run);
        history = [{slot, stats: run.stats, elapsed: run.elapsed, expired: false}, ...history].slice(0, 10);
      }
    }
    state = { ...view, revision: view.revision + 1, profile, run, history };
    try { sessionStorage.setItem(key, JSON.stringify(state)); } catch { /* session still works in memory */ }
    return state;
  }
  return { read, write };
}
