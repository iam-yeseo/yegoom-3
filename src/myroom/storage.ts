// What could not be written stays in memory until the app is closed. A room the account has
// kept is then still the room that is shown, even on a phone with no storage left.
const unwritten = new Map<string, string | null>();

export function read(key: string): string | null {
  const text = unwritten.get(key);
  return text !== undefined ? text : written(key);
}
/** Writes it down, or leaves everything as it was. null takes the record away. */
export function put(key: string, text: string | null): boolean {
  try {
    if (text === null) localStorage.removeItem(key); else localStorage.setItem(key, text);
    unwritten.delete(key);
    return true;
  } catch { return false; }
}
/** Whether it was written, and not only remembered. */
export const write = (key: string, text: string | null): boolean => put(key, text) || remember(key, text);
/** Whether it will still be there after the app was closed. */
export const isWritten = (key: string) => !unwritten.has(key);
/** What is written, by this window or by another one, whatever this one remembers. */
export function written(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
/** What is written is what counts again. */
export const forget = (key: string) => { unwritten.delete(key); };
/** Whether a little more can still be written: about as much as the note that a photo is on its way. */
export function hasSpace(): boolean {
  const key = 'yegoom:myroom:space', fits = put(key, '.'.repeat(160));
  put(key, null);
  return fits;
}
export function remember(key: string, text: string | null): false {
  unwritten.set(key, text);
  return false;
}
