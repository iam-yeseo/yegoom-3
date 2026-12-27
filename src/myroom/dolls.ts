import { DOLL_TYPES } from '../../shared/claw-physics';
import { DOLL_PLACES as PLACES } from '../../shared/myroom';
import type { ClawCollection } from '../../shared/types';

/** The number of a doll, or null for an empty place. */
export type Doll = number | null;
type Counts = ClawCollection['counts'];
/** The six places in the cabinet, from the upper left to the lower right. */
export interface Display {
  dolls: Doll[];
  /** Until the player has chosen something, whatever they catch goes in by itself. */
  chosen: boolean;
}
export const placeNames = ['위 칸 왼쪽', '위 칸 가운데', '위 칸 오른쪽', '아래 칸 왼쪽', '아래 칸 가운데', '아래 칸 오른쪽'];
export const bare: Display = { dolls: Array<Doll>(PLACES).fill(null), chosen: false };

/** null when nothing was saved, or only that there was something to see ('1', before places could be chosen). */
export function readDisplay(saved: string | null): Display | null {
  try {
    const { dolls, chosen } = JSON.parse(saved ?? 'null') as Display;
    const known = (doll: Doll) => doll === null || (Number.isInteger(doll) && doll > 0 && doll <= DOLL_TYPES);
    return Array.isArray(dolls) && dolls.length === PLACES && dolls.every(known) ? { dolls, chosen: !!chosen } : null;
  } catch { return null; }
}

const owned = (counts: Counts, doll: number) => counts[doll] ?? 0;
const shown = (dolls: readonly Doll[], doll: number) => dolls.filter(other => other === doll).length;

/** Never more of a doll than the player has. */
export function tidy(display: Display, counts: Counts): Display {
  const dolls: Doll[] = [];
  if (display.chosen) for (const doll of display.dolls) dolls.push(doll && shown(dolls, doll) < owned(counts, doll) ? doll : null);
  else {
    for (let doll = 1; doll <= DOLL_TYPES && dolls.length < PLACES; doll++) if (owned(counts, doll)) dolls.push(doll);
    while (dolls.length < PLACES) dolls.push(null);
  }
  return { dolls, chosen: display.chosen };
}

/** Puts a doll in a place. When all of its kind are on show already, one of them
 * trades places with what stood there. */
export function placeDoll({ dolls }: Display, place: number, doll: Doll, counts: Counts): Display {
  const next = [...dolls], before = next[place]!;
  next[place] = doll;
  if (doll && doll !== before && shown(next, doll) > owned(counts, doll)) next[next.findIndex((other, i) => i !== place && other === doll)] = before;
  return { dolls: next, chosen: true };
}
