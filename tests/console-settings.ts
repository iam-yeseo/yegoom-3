import type { D1Database } from '@cloudflare/workers-types';
import { setLiveRows } from '../shared/live';
import { loadConsole } from '../worker/console';

const midnight = (date: string) => Date.parse(`${date}T00:00:00+09:00`);
/** Save operator settings the way the console does. `from` is a KST date, or nothing for "since ever".
 * A Worker in Miniflare picks them up with its next request; code called directly needs `reloadSettings`. */
export async function setSettings(db: unknown, values: Record<string, unknown>, from?: string): Promise<void> {
  const at = from ? midnight(from) : 1;
  await (db as D1Database).batch(Object.entries(values).map(([key, value]) =>
    (db as D1Database).prepare('INSERT INTO console_settings (key, at, value_json) VALUES (?, ?, ?)').bind(key, at, JSON.stringify(value))));
  await loadConsole(db as never);
}
export const clearSettings = async (db: unknown) => {
  await (db as D1Database).prepare('DELETE FROM console_settings').run();
  setLiveRows([]);
  await loadConsole(db as never);
};
export const reloadSettings = (db: unknown) => loadConsole(db as never);
