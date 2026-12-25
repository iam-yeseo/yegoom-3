import type { EscapeRun } from '../../shared/escape';
import type { Episode } from '../../shared/season';
import { playCase } from '../../worker/case';

export type Save = { run: EscapeRun | null; best: { ms: number; hints: number } | null };
type Saves = Partial<Record<Episode, Save>>;
export const KEY = 'escape.preview.2';

export function loadSaves(): Saves {
  try {
    const saves: Saves = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    for (const { run } of Object.values(saves)) {
      // Older previews did not store the date of the last action. Only a finished
      // run has a known duration. Never count the time an unfinished one was away.
      if (run && !Number.isFinite(run.played)) {
        run.played = run.finished === null ? 0 : Math.max(0, run.finished - run.started);
      }
    }
    return saves;
  } catch { return {}; }
}

export function advance(episode: Episode, before: EscapeRun, action: Record<string, unknown>, now: number) {
  const result = action.type === 'clock' ? { run: { ...before } }
    : playCase(episode, before, action, now, (code, message) => { throw Object.assign(new Error(message), { code }); });
  if (result.run !== before) {
    const total = typeof action.total === 'number' ? action.total : before.played + Number(action.active ?? 0);
    result.run.played = Math.max(before.played, total);
  }
  return result;
}
