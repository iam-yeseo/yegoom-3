// The rules behind the fields have to be known here, whichever screen loads them first.
import './escape';
import './ranking-rewards';
import './snack';
import './stock-games';
import { indexFields } from './console';
import { GAME_SUBJECTS } from './console-games';
import { HOUSE_SUBJECTS } from './console-house';
import { SHOP_SUBJECTS } from './console-shop';
import { liveRows, type LiveRow } from './live';

export const CONSOLE_SUBJECTS = [...GAME_SUBJECTS, ...SHOP_SUBJECTS, ...HOUSE_SUBJECTS];
export const CONSOLE_FIELDS = indexFields(CONSOLE_SUBJECTS);
export const consoleSubject = (id: string) => CONSOLE_SUBJECTS.find(subject => subject.id === id);
/** What players are told: the saved values that count by tomorrow, never a secret one. */
export const publicValues = (now: number): LiveRow[] =>
  liveRows().filter(row => row.at <= now + 2 * 86_400_000 && !CONSOLE_FIELDS.get(row.key)?.field.secret);
