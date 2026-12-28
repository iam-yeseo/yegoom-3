import type { VisitCard } from '../../shared/myroom';

// Whoever is signed in can open the room of another player at an address of its own.

export const VISITS_PATH = '/myroom/visits';
export const visitPath = (roomId: string) => `/myroom/visit/${roomId}`;
/** The room that an address leads to, if it does. */
export const roomAt = (path: string) => path.match(/^\/myroom\/visit\/([\w-]{1,64})$/)?.[1];
export const roomLink = (roomId: string) => `${location.origin}${location.pathname}#${visitPath(roomId)}`;
/** Whether it is in the clipboard now. A browser may not allow it. */
export async function copy(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

/** The list as it was left for one of its rooms, so that the way back leads to the same place in it. */
interface Left { viewer: string; rooms: VisitCard[]; top: number; away: boolean }
let left: Left | null = null;
export function leaveList(viewer: string, rooms: VisitCard[], top: number) { left = { viewer, rooms, top, away: true }; }
/** Only for the one who comes back from a room, and only once. */
export function returnToList(viewer: string): Left | null {
  const was = left?.viewer === viewer && left.away ? left : null;
  if (left) left.away = false;
  return was;
}
/** What is already known of a room while the room itself is still on its way. */
export const cardOf = (viewer: string, roomId: string) => left?.viewer === viewer ? left.rooms.find(room => room.roomId === roomId) : undefined;
