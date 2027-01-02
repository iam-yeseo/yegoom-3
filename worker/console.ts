import { changesProblem, readLive, startsAt, type ConsoleChange, type ConsoleHistory, type ConsoleState, type PlannedChange } from '../shared/console';
import { CONSOLE_FIELDS } from '../shared/console-fields';
import { liveValue, setLiveRows, type LiveRow } from '../shared/live';
import { ADMIN_GRANT_SQL, grantBindings, requireAdminGrant, type AdminGrant } from './admin-grant';
import { readGameSwitches } from './game-switches';
import './claw-grip'; // Its rules must be known here before the rows are loaded.

export class ConsoleError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}
type Admin = AdminGrant & { role: string };

/** The version whose rows this isolate has put into the live rules. Every change gives the store a new random
 * one (migration 0073), so a restored copy of the database is never taken for the rows already loaded. */
let loaded: number | null = null;
/**
 * Bring the live rules up to the saved rows. Every signed-in request already reads the current version with
 * its session (worker/index.ts), so nothing else is read until the operator has changed something.
 */
export async function loadConsole(db: D1Database, version?: number): Promise<number> {
  if (version !== undefined && version === loaded) return version;
  const [rows, current] = await db.batch<{ key: string; at: number; value_json: string } | { version: number }>([
    db.prepare('SELECT key, at, value_json FROM console_settings ORDER BY at, id'),
    db.prepare('SELECT version FROM console_version WHERE id = 1'),
  ]);
  setLiveRows((rows!.results as { key: string; at: number; value_json: string }[]).map((row): LiveRow => ({ key: row.key, at: row.at, value: JSON.parse(row.value_json) })));
  return loaded = (current!.results[0] as { version: number }).version;
}

export async function readConsole(db: D1Database, now: number): Promise<ConsoleState> {
  const [version, switches, planned] = await Promise.all([loadConsole(db), readGameSwitches(db),
    db.prepare(`SELECT s.change_id AS id, s.at, s.key, s.value_json, u.display_name AS adminName FROM console_settings s
      JOIN admin_changes c ON c.id = s.change_id JOIN users u ON u.id = c.admin_id WHERE s.at > ? ORDER BY s.at, s.id`)
      .bind(now).all<{ id: string; at: number; key: string; value_json: string; adminName: string }>()]);
  const list = new Map<string, PlannedChange>();
  for (const row of planned.results) {
    const change = list.get(`${row.id}:${row.at}`) ?? { id: row.id, at: new Date(row.at).toISOString(), values: {}, adminName: row.adminName };
    change.values[row.key] = JSON.parse(row.value_json);
    list.set(`${row.id}:${row.at}`, change);
  }
  return { serverTime: new Date(now).toISOString(), version, switches, planned: [...list.values()],
    values: Object.fromEntries([...CONSOLE_FIELDS].map(([key, { card }]) => [key, liveValue(key, startsAt(card.when, now))])) };
}

/**
 * Save changed values. The audit row is inserted first and only while the operator's session still holds and
 * nobody else has saved since the rows were read; the values follow that row's ID in the same transaction.
 */
export async function saveConsole(db: D1Database, admin: Admin, input: Record<string, unknown>, now: number): Promise<void> {
  if (admin.role !== 'admin') throw new ConsoleError(403, 'ADMIN_ONLY', '운영자만 설정을 바꿀 수 있어요.');
  const sent = input.changes;
  if (!sent || typeof sent !== 'object' || Array.isArray(sent) || !Object.keys(sent).length) throw new ConsoleError(400, 'INVALID_SETTING', '바꾼 값이 없어요.');
  const wanted = input.at == null ? null : Date.parse(String(input.at));
  if (wanted !== null && (!Number.isFinite(wanted) || wanted <= now || wanted > now + 366 * 86_400_000)) throw new ConsoleError(400, 'INVALID_DATE', '지금보다 뒤이고 1년 안인 때를 골라 주세요.');
  const note = input.note === undefined ? '' : input.note;
  if (typeof note !== 'string' || note.length > 200) throw new ConsoleError(400, 'INVALID_NOTE', '이유는 200자까지 적을 수 있어요.');

  const version = await loadConsole(db);
  const changes: Record<string, unknown> = {}, before: Record<string, unknown> = {}, times: Record<string, number> = {};
  for (const [key, change] of Object.entries(sent as Record<string, { from?: unknown; to?: unknown }>)) {
    const place = CONSOLE_FIELDS.get(key);
    if (!place || !change || typeof change !== 'object' || !('to' in change)) throw new ConsoleError(400, 'INVALID_SETTING', '바꿀 수 없는 값이 들어 있어요. 화면을 새로고침해 주세요.');
    const at = startsAt(place.card.when, now, wanted);
    if ('from' in change && JSON.stringify(change.from) !== JSON.stringify(liveValue(key, startsAt(place.card.when, now)))) throw changed();
    before[key] = liveValue(key, at) ?? null; changes[key] = change.to; times[key] = at;
  }
  const last = Math.max(...Object.values(times));
  const problem = changesProblem(CONSOLE_FIELDS, changes, readLive(last));
  if (problem) throw new ConsoleError(400, 'INVALID_SETTING', problem);
  for (const key of Object.keys(changes)) if (JSON.stringify(changes[key]) === JSON.stringify(before[key])) { delete changes[key]; delete before[key]; delete times[key]; }
  const keys = Object.keys(changes);
  if (!keys.length) return;

  const id = crypto.randomUUID(), at = new Date(now).toISOString();
  const target = `console:${CONSOLE_FIELDS.get(keys[0]!)!.subject.id}`;
  const result = await db.batch([
    db.prepare(`INSERT INTO admin_changes (id, admin_id, target, before_json, after_json, effective_from, created_at, note)
      SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE ${ADMIN_GRANT_SQL} AND (SELECT version FROM console_version WHERE id = 1) = ?`)
      .bind(id, admin.id, target, JSON.stringify(before), JSON.stringify(changes), new Date(Math.min(...Object.values(times))).toISOString(), at, note.trim(), ...grantBindings(admin), version),
    db.prepare(`INSERT INTO console_settings (key, at, value_json, change_id)
      SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]'), json_extract(value, '$[2]'), ?1 FROM json_each(?2)
      WHERE EXISTS (SELECT 1 FROM admin_changes WHERE id = ?1)`)
      .bind(id, JSON.stringify(keys.map(key => [key, times[key], JSON.stringify(changes[key])]))),
  ]);
  if (!result[0]!.meta.changes) { await requireAdminGrant(db, admin); throw changed(); }
  await loadConsole(db);
}
const changed = () => new ConsoleError(409, 'SETTING_CHANGED', '다른 곳에서 설정이 바뀌었어요. 최신 값을 확인한 뒤 다시 저장해 주세요.');

/** Take back a change that has not started yet. What already counts stays as it is. */
export async function cancelPlanned(db: D1Database, admin: Admin, id: string, now: number): Promise<void> {
  const at = new Date(now).toISOString();
  const result = await db.batch([
    db.prepare(`UPDATE admin_changes SET canceled_at = ? WHERE id = ? AND canceled_at IS NULL AND ${ADMIN_GRANT_SQL}
      AND EXISTS (SELECT 1 FROM console_settings WHERE change_id = admin_changes.id AND at > ?)`).bind(at, id, ...grantBindings(admin), now),
    db.prepare(`DELETE FROM console_settings WHERE change_id = ? AND at > ? AND EXISTS (SELECT 1 FROM admin_changes WHERE id = ? AND canceled_at = ?)`).bind(id, now, id, at),
  ]);
  if (!result[0]!.meta.changes) { await requireAdminGrant(db, admin); throw new ConsoleError(409, 'NOT_PLANNED', '이미 적용됐거나 취소한 변경이에요.'); }
  await loadConsole(db);
}

const PAGE = 30;
/** Newest first. `search` looks at the words the operator sees: the target, the reason and who did it. */
export async function readConsoleHistory(db: D1Database, { before, kind }: { before: string | null; kind: string | null }): Promise<ConsoleHistory> {
  if (before !== null && !/^\d{1,15}$/.test(before)) throw new ConsoleError(400, 'INVALID_PAGE', '변경 기록을 다시 불러와 주세요.');
  const rows = (await db.prepare(`SELECT c.rowid AS n, c.id, c.target, c.before_json, c.after_json, c.note, c.effective_from, c.created_at, c.canceled_at, u.display_name
    FROM admin_changes c JOIN users u ON u.id = c.admin_id
    WHERE c.rowid < ? AND (? IS NULL OR c.target = ? OR c.target LIKE ? || ':%') ORDER BY c.rowid DESC LIMIT ?`)
    .bind(before === null ? Number.MAX_SAFE_INTEGER : Number(before), kind, kind, kind, PAGE + 1)
    .all<{ n: number; id: string; target: string; before_json: string; after_json: string; note: string; effective_from: string; created_at: string; canceled_at: string | null; display_name: string }>()).results;
  return { nextBefore: rows.length > PAGE ? String(rows[PAGE - 1]!.n) : null,
    changes: rows.slice(0, PAGE).map((row): ConsoleChange => ({ id: row.id, target: row.target, before: JSON.parse(row.before_json), after: JSON.parse(row.after_json),
      adminName: row.display_name, note: row.note, effectiveFrom: row.effective_from, createdAt: row.created_at, canceledAt: row.canceled_at })) };
}

/** One audit row for an action that is not a stored value (an account, a notice, a report). Runs in the action's own batch. */
export const auditRow = (db: D1Database, admin: AdminGrant, entry: { id: string; target: string; before?: unknown; after: unknown; note?: string; now: number }, where = '1', bindings: unknown[] = []) =>
  db.prepare(`INSERT INTO admin_changes (id, admin_id, target, before_json, after_json, effective_from, created_at, note)
    SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE ${ADMIN_GRANT_SQL} AND ${where}`)
    .bind(entry.id, admin.id, entry.target, JSON.stringify(entry.before ?? {}), JSON.stringify(entry.after), new Date(entry.now).toISOString(), new Date(entry.now).toISOString(), entry.note ?? '', ...grantBindings(admin), ...bindings);
