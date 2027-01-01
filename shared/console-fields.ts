// The rules behind the fields have to be known here, whichever screen loads them first.
import './escape';
import './ranking-rewards';
import './snack';
import './stock-games';
import { indexFields } from './console';
import { GAME_SUBJECTS } from './console-games';
import { HOUSE_SUBJECTS } from './console-house';
import { SHOP_SUBJECTS } from './console-shop';
import { withTexts } from './console-texts';
import type { GameEvent } from './events';
import { liveRows, type LiveRow } from './live';

export const CONSOLE_SUBJECTS = [...[...GAME_SUBJECTS, ...SHOP_SUBJECTS].map(withTexts), ...HOUSE_SUBJECTS];
export const CONSOLE_FIELDS = indexFields(CONSOLE_SUBJECTS);
export const consoleSubject = (id: string) => CONSOLE_SUBJECTS.find(subject => subject.id === id);
const SOON = 2 * 86_400_000;
/** What players are told: the saved values that count by tomorrow, never a secret one. Of the events only the newest
 * list, without what is over or still to be announced. */
export function publicValues(now: number): LiveRow[] {
  const rows = liveRows().filter(row => row.at <= now + SOON && !CONSOLE_FIELDS.get(row.key)?.field.secret), events = rows.filter(row => row.key === 'event.list').at(-1);
  return [...rows.filter(row => row.key !== 'event.list'), ...(events ? [{ ...events, value: (events.value as GameEvent[]).filter(event => event.from <= now + SOON && event.until > now) }] : [])];
}
