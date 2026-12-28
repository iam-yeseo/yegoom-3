// What could not be written stays in memory until the app is closed. A room the account has
// kept is then still the room that is shown, even on a phone with no storage left.
const unwritten = new Map<string, string | null>();

export function read(key: string): string | null {
  const text = unwritten.get(key);
  if (text !== undefined) return text;
  try { return localStorage.getItem(key); } catch { return null; }
}
/** Whether it was written, and not only remembered. null takes the record away. */
export function write(key: string, text: string | null): boolean {
  try {
    if (text === null) localStorage.removeItem(key); else localStorage.setItem(key, text);
    unwritten.delete(key);
    return true;
  } catch { return remember(key, text); }
}
/** Whether it will still be there after the app was closed. */
export const isWritten = (key: string) => !unwritten.has(key);
export function remember(key: string, text: string | null): false {
  unwritten.set(key, text);
  return false;
}
