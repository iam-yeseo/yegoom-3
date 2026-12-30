import { readRoom, sound, valid, type Layout, type Pose } from '../../shared/room-layout';
import { read } from './storage';

// The rules of the room are in shared/room-layout.ts. This is how this browser keeps one.
export * from '../../shared/room-layout';

export const storageKey = 'yegoom:myroom:preview:1';
/** Separate the trial room and the live room without resetting either. */
export const roomKeyOf = (owner: string | null, lab: boolean) => owner === null ? storageKey :
  (lab ? 'yegoom:myroom:user:' : 'yegoom:myroom:live:user:') + owner;

/** Where she stands or sits has a record of its own. Walking only ever writes this one, so
 * a window that shows an older room cannot put that room back over a newer one. */
export const stepsKey = (key: string) => key + ':girl';
function record(key: string): Record<string, unknown> | null {
  try {
    const saved: unknown = JSON.parse(read(key) ?? 'null');
    return saved && typeof saved === 'object' ? saved as Record<string, unknown> : null;
  } catch { return null; }
}
export function loadRoom(key = storageKey): Layout {
  const layout = readRoom(record(key));
  const steps = record(stepsKey(key)) as Pose | null;
  if (steps && sound('girl', steps)) {
    const girl: Pose = { x: steps.x, y: steps.y, turn: steps.turn, seat: steps.seat };
    if (valid(layout, 'girl', girl)) layout.girl = girl;
  }
  return layout;
}
/** Keeps the whole room, and gives back what was written, or null when it could not be. */
export function saveRoom(key: string, layout: Layout): string | null {
  try {
    const text = JSON.stringify(layout);
    localStorage.setItem(key, text);
    localStorage.removeItem(stepsKey(key));
    return text;
  } catch { return null; }
}
export function saveSteps(key: string, girl: Pose) {
  try { localStorage.setItem(stepsKey(key), JSON.stringify(girl)); } catch { /* She stands where she last stood. */ }
}
