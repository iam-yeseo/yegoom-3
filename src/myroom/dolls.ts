import { DOLLS, dollName, isDoll } from '../../shared/dolls';
import { DOLL_PLACES as PLACES, domeOwned, withinOwned } from '../../shared/myroom';
import type { ClawCollection } from '../../shared/types';
import { object } from './words';

/** The number of a doll, or null for an empty place. */
export type Doll = number | null;
export type Counts = ClawCollection['counts'];
/** The six places in the cabinet, from the upper left to the lower right. */
export interface Display {
  dolls: Doll[];
  /** Until the player has chosen something, whatever they catch goes in by itself. */
  chosen: boolean;
  /** The legendary doll in the glass case. There is no such field while the case is empty. */
  dome?: number;
}
export const placeNames = ['위 칸 왼쪽', '위 칸 가운데', '위 칸 오른쪽', '아래 칸 왼쪽', '아래 칸 가운데', '아래 칸 오른쪽'];
export const bare: Display = { dolls: Array<Doll>(PLACES).fill(null), chosen: false };

/** null when nothing was saved, or only that there was something to see ('1', before places could be chosen). */
export function readDisplay(saved: string | null): Display | null {
  try {
    const { dolls, chosen, dome } = JSON.parse(saved ?? 'null') as Display;
    return Array.isArray(dolls) && dolls.length === PLACES && dolls.every(doll => doll === null || isDoll(doll))
      ? made(dolls, !!chosen, isDoll(dome) ? dome : null) : null;
  } catch { return null; }
}
/** In the order that the account writes it down in: two rooms are compared as they are written. */
const made = (dolls: Doll[], chosen: boolean, dome: Doll | undefined): Display => ({ dolls, chosen, ...(dome && { dome }) });

const owned = (counts: Counts, doll: number) => counts[doll] ?? 0;
/** How many of a doll are on show, in the cabinet and in the glass case, wherever the two are. */
export const onShow = ({ dolls, dome }: Display, doll: number) => dolls.filter(other => other === doll).length + Number(dome === doll);
/** How many of a doll can still be put somewhere. */
export const spare = (display: Display, doll: number, counts: Counts) => Math.max(0, owned(counts, doll) - onShow(display, doll));

/** Never more of a doll than the player has. */
export function tidy(display: Display, counts: Counts): Display {
  const dome = domeOwned(display.dome, counts);
  if (display.chosen) return made(withinOwned(display.dolls, counts, dome), true, dome);
  const dolls: Doll[] = DOLLS.filter(({ id }) => owned(counts, id) > Number(id === dome)).slice(0, PLACES).map(({ id }) => id);
  while (dolls.length < PLACES) dolls.push(null);
  return made(dolls, false, dome);
}

/** Puts a doll in a place. When all of its kind are on show already, one of them trades places
 * with what stood there. The one in the glass case stays there: without another one nothing changes. */
export function placeDoll(display: Display, place: number, doll: Doll, counts: Counts): Display {
  const next = [...display.dolls], before = next[place]!;
  next[place] = doll;
  if (doll && doll !== before && !spare(display, doll, counts)) {
    const from = display.dolls.indexOf(doll);
    if (from < 0) return display;
    next[from] = before;
  }
  return made(next, true, display.dome);
}
/** What putting a doll in a place does to another one. Nobody loses sight of a doll without having been asked. `out` leaves
 * the cabinet, the doll is taken `from` another place, or both change places. null: the place is free, and one is left. */
export function displaced(display: Display, place: number, doll: number, counts: Counts): { out: Doll; from: number | null } | null {
  const out = display.dolls[place] ?? null, from = spare(display, doll, counts) ? null : display.dolls.indexOf(doll);
  return out || from !== null ? { out, from } : null;
}
/** Puts a legendary doll into the glass case. When all of its kind stand in the cabinet, one of
 * them comes from there and leaves its place empty. null: takes out what is in the case. */
export function placeInDome(display: Display, doll: Doll, counts: Counts): Display {
  if (!doll || doll === display.dome || spare(display, doll, counts)) return made(display.dolls, display.chosen, doll);
  const from = display.dolls.lastIndexOf(doll);
  return made(display.dolls.map((other, i) => i === from ? null : other), true, doll);
}

/** What is said once a doll has been put somewhere: how many of it are left, or that all of several are on show. */
export function placedText(after: Display, doll: number, counts: Counts, where: 'shelf' | 'dome'): string {
  const all = owned(counts, doll), left = spare(after, doll, counts), name = dollName(doll);
  if (all > 1 && !left) return `${name} ${all}개를 모두 전시했어요.`;
  return `${object(name)} ${where === 'dome' ? '전시했어요' : '진열장에 놓았어요'}.${left ? ` ${left}개 남았어요.` : ''}`;
}
