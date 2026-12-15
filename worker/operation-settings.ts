import {
  defaultOperation, defaultOperations, isOperationTarget, OPERATION_TARGETS, validateOperation,
  type AdminOperations, type OperationSettings, type OperationTarget,
} from '../shared/operation-settings';
import { ADMIN_GRANT_SQL, grantBindings, requireAdminGrant, type AdminGrant } from './admin-grant';
import { AdminSettingsError } from './game-settings';
import { kstDate, kstTimestamp } from './rules';

const DAY = 86_400_000;
const applicable = `SELECT settings_json FROM operation_settings
  WHERE target = ? AND effective_from <= ? ORDER BY effective_from DESC LIMIT 1`;

function decode<K extends OperationTarget>(target: K, json?: string | null): OperationSettings[K] {
  if (!json) return defaultOperation(target);
  const checked = validateOperation(target, JSON.parse(json));
  if ('error' in checked) throw new Error(checked.error);
  return checked.settings;
}

export async function readOperation<K extends OperationTarget>(db: D1Database, target: K, date: string) {
  return decode(target, await db.prepare(applicable).bind(target, date).first<string>('settings_json'));
}

/** Includes a baseline at start and just the changed dates after that.
 * Used for catching up missed vault days without one request per day. */
export async function readOperationHistory<K extends OperationTarget>(db: D1Database, target: K, start: string, end: string) {
  const rows = await db.prepare(`SELECT ? AS effective_from, (${applicable}) AS settings_json
    UNION ALL SELECT effective_from, settings_json FROM operation_settings
      WHERE target = ? AND effective_from > ? AND effective_from <= ? ORDER BY effective_from`)
    .bind(start, target, start, target, start, end).all<{ effective_from: string; settings_json: string | null }>();
  return rows.results.map(row => ({ effectiveFrom: row.effective_from, settings: decode(target, row.settings_json) }));
}

export async function readAdminOperations(db: D1Database, now: Date): Promise<AdminOperations> {
  const today = kstDate(now), tomorrow = kstDate(new Date(now.getTime() + DAY));
  const rows = await db.prepare(`SELECT key.value AS target,
    (SELECT settings_json FROM operation_settings WHERE target = key.value AND effective_from <= ? ORDER BY effective_from DESC LIMIT 1) AS current,
    (SELECT settings_json FROM operation_settings WHERE target = key.value AND effective_from = ?) AS scheduled
    FROM json_each(?) AS key`).bind(today, tomorrow, JSON.stringify(OPERATION_TARGETS))
    .all<{ target: OperationTarget; current: string | null; scheduled: string | null }>();
  const settings = defaultOperations();
  for (const { target, current, scheduled } of rows.results) {
    settings[target].current = decode(target, current);
    settings[target].scheduled = scheduled && scheduled !== JSON.stringify(settings[target].current) ? decode(target, scheduled) : null;
  }
  return settings;
}

/** Daily changes start tomorrow. Kuji reads the latest template in the
 * transaction creating the next board, never during a draw on an open board.
 * Check actor, date and the editor's previous value inside the audit insert.
 * Only the winning audit row can authorize the upsert. */
export async function saveOperation(db: D1Database, admin: AdminGrant & { role: string }, target: string,
    input: Record<string, unknown>, now: Date) {
  if (admin.role !== 'admin') throw new AdminSettingsError(403, 'ADMIN_ONLY', '운영자만 설정을 바꿀 수 있어요.');
  if (!isOperationTarget(target)) throw new AdminSettingsError(404, 'NOT_FOUND', '해당 운영 설정을 찾을 수 없어요.');
  const checked = validateOperation(target, input.settings);
  if ('error' in checked) throw new AdminSettingsError(400, 'INVALID_SETTING', checked.error);
  const today = kstDate(now), start = kstTimestamp(today, '00:00:00'), at = now.toISOString();
  const effective = target === 'kuji' ? today : kstDate(new Date(now.getTime() + DAY));
  if (input.today !== undefined && input.today !== today)
    throw new AdminSettingsError(409, 'ROUND_CHANGED', '날짜가 바뀌었어요. 설정을 다시 확인해 주세요.');
  const previous = input.previous === undefined ? null : validateOperation(target, input.previous);
  if (previous && 'error' in previous) throw new AdminSettingsError(400, 'INVALID_SETTING', previous.error);
  const expected = previous ? JSON.stringify(previous.settings) : null;
  const id = crypto.randomUUID(), after = JSON.stringify(checked.settings);
  const bindings = [target, effective, JSON.stringify(defaultOperation(target))] as const;
  const result = await db.batch([
    db.prepare(`INSERT INTO admin_changes (id, admin_id, target, before_json, after_json, effective_from, created_at)
      SELECT ?, ?, ?, previous, ?, ?, ? FROM (SELECT COALESCE((${applicable}), ?) AS previous)
      WHERE previous != ? AND (? IS NULL OR previous = ?) AND ${ADMIN_GRANT_SQL}
        AND unixepoch('now') * 1000 >= ? AND unixepoch('now') * 1000 < ?`)
      .bind(id, admin.id, `operation:${target}`, after, target === 'kuji' ? at : effective, at,
        ...bindings, after, expected, expected, ...grantBindings(admin), start, start + DAY),
    db.prepare(`INSERT INTO operation_settings (target, effective_from, settings_json, updated_by, updated_at)
      SELECT ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM admin_changes WHERE id = ?)
      ON CONFLICT(target, effective_from) DO UPDATE SET settings_json = excluded.settings_json,
        updated_by = excluded.updated_by, updated_at = excluded.updated_at`)
      .bind(target, effective, after, admin.id, at, id),
  ]);
  if (!result[0]!.meta.changes) {
    await requireAdminGrant(db, admin);
    if (kstDate(new Date()) !== today) throw new AdminSettingsError(409, 'ROUND_CHANGED', '날짜가 바뀌었어요. 설정을 다시 확인해 주세요.');
    if (JSON.stringify(await readOperation(db, target, effective)) !== after)
      throw new AdminSettingsError(409, 'SETTING_CHANGED', '다른 곳에서 설정이 바뀌었어요. 최신 설정을 확인한 뒤 다시 저장해 주세요.');
  }
}
