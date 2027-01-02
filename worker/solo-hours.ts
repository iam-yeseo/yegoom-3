import { SOLO_GAMES, SOLO_HOURS, subwaySlot, subwaySlotStart, type SoloGame, type SoloHours } from '../shared/balance';
import { liveValue, rulesAt } from '../shared/live';
import { soloHourList } from '../shared/solo-hours';
import { kstDate, kstTimestamp } from './rules';

export interface SoloWindow { slot: number; slotStart: number; nextSlotAt: number; hours: SoloHours }
export type SoloWindows = Record<SoloGame, SoloWindow>;
const HOUR = 3_600_000, DAY = 24 * HOUR;

// Preserve the three-hour IDs and seeds of existing sets. Other opening
// hours use a separate range and depend only on the instant, never on how
// often the game opens or what time the next set is due.
const EXTRA = 0x1000000;
const offset = (game: SoloGame) => (liveValue(`hours.${game}`) as SoloHours).startHour;
function slotId(game: SoloGame, start: number) {
  if (game === 'subway') return subwaySlot(start);
  const hour = start / HOUR, legacy = (hour - offset(game)) / 3;
  return Number.isInteger(legacy) ? legacy : EXTRA + hour;
}
export function soloSlotStart(game: SoloGame, slot: number) {
  if (game === 'subway') return subwaySlotStart(slot);
  return (slot >= EXTRA ? slot - EXTRA : slot * 3 + offset(game)) * HOUR;
}

/** The opening under way and the next one. Each day follows the hours in force at its 0시. */
export function soloWindow(game: SoloGame, now: number): SoloWindow {
  const midnight = kstTimestamp(kstDate(new Date(now)), '00:00:00');
  const hoursOn = (day: number) => rulesAt(SOLO_HOURS, day)[game];
  const hours = hoursOn(midnight);
  const openings = soloHourList(hours).map(hour => midnight + hour * HOUR);
  const previous = openings.filter(at => at <= now).at(-1);
  const slotStart = previous ?? midnight - DAY + soloHourList(hoursOn(midnight - DAY)).at(-1)! * HOUR;
  const nextSlotAt = openings.find(at => at > now) ?? midnight + DAY + hoursOn(midnight + DAY).startHour * HOUR;
  return { slot: slotId(game, slotStart), slotStart, nextSlotAt, hours };
}
export const soloWindows = (now: number): SoloWindows => Object.fromEntries(SOLO_GAMES.map(game => [game, soloWindow(game, now)])) as SoloWindows;
