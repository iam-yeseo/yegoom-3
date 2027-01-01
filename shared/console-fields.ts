import { indexFields } from './console';
import { GAME_SUBJECTS } from './console-games';
import { liveRows, type LiveRow } from './live';

export const CONSOLE_FIELDS = indexFields(GAME_SUBJECTS);
/** What players are told: the saved values that count by tomorrow, never a secret one. */
export const publicValues = (now: number): LiveRow[] =>
  liveRows().filter(row => row.at <= now + 2 * 86_400_000 && !CONSOLE_FIELDS.get(row.key)?.field.secret);
