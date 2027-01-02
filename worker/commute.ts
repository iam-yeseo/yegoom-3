import { OFFICE_RULES } from '../shared/balance';
import type { CommutePoint } from '../shared/types';
import { ADMIN_GRANT_SQL, grantBindings, AdminAccessError, type AdminGrant } from './admin-grant';
import { auditRow } from './console';
import { roundSnapshotWrites } from './game-settings';
import { kstTime, kstTimestamp } from './rules';

export class CommuteError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}

function point({ latitude, longitude }: Record<string, unknown>): CommutePoint {
  if (typeof latitude !== 'number' || !Number.isFinite(latitude) || Math.abs(latitude) > 90 ||
      typeof longitude !== 'number' || !Number.isFinite(longitude) || Math.abs(longitude) > 180) {
    throw new CommuteError(400, 'INVALID_POINT', '위도와 경도를 확인해 주세요.');
  }
  return { latitude, longitude };
}

// Keep this value out of game rules, change logs, and general admin/bootstrap responses.
export async function adminCommuteLocation(db: D1Database, admin: AdminGrant, input?: Record<string, unknown>) {
  if (!input) return db.prepare('SELECT latitude, longitude FROM commute_location WHERE id = 1').first<CommutePoint>();
  const location = point(input);
  const result = await db.batch([
    db.prepare(`INSERT INTO commute_location (id, latitude, longitude)
      SELECT 1, ?, ? WHERE ${ADMIN_GRANT_SQL}
      ON CONFLICT(id) DO UPDATE SET latitude = excluded.latitude, longitude = excluded.longitude, revision = revision + 1`)
      .bind(location.latitude, location.longitude, ...grantBindings(admin)),
    // That it changed, never where to: the record is read on a screen of its own.
    auditRow(db, admin, { id: crypto.randomUUID(), target: 'commute-location', after: { moved: true }, now: Date.now() }),
  ]);
  if (!result[0]!.meta.changes) throw new AdminAccessError();
  return location;
}

const radians = (degrees: number) => degrees * Math.PI / 180;
function insideOffice(a: CommutePoint, b: CommutePoint) {
  const h = Math.sin(radians(a.latitude - b.latitude) / 2) ** 2
    + Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) * Math.sin(radians(a.longitude - b.longitude) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(Math.min(1, h))) <= OFFICE_RULES.radius;
}

// The player's coordinates exist only in this request, never in a SQL binding.
async function checkPoint(db: D1Database, input: Record<string, unknown>) {
  const player = point(input);
  const office = await db.prepare('SELECT latitude, longitude, revision FROM commute_location WHERE id = 1')
    .first<CommutePoint & { revision: number }>();
  if (!office) throw new CommuteError(409, 'LOCATION_UNSET', '아직 회사 위치가 등록되지 않았어요. 운영자에게 알려 주세요.');
  return { inside: insideOffice(player, office), revision: office.revision };
}

export async function checkArrival(db: D1Database, date: string, input: Record<string, unknown>) {
  const closed = await db.prepare(`SELECT 1 FROM game_rounds WHERE game_id = 'commute' AND round_date = ?
    AND (leave_at IS NOT NULL OR answer IS NOT NULL)`).bind(date).first();
  if (closed) throw new CommuteError(409, 'ARRIVAL_CLOSED', '오늘은 더 이상 출근을 확정할 수 없어요.');
  return { inside: (await checkPoint(db, input)).inside };
}

export async function confirmArrival(db: D1Database, date: string, input: Record<string, unknown>, now: Date) {
  let revision: number | null = null;
  if (input.method === 'gps') {
    const check = await checkPoint(db, input);
    if (!check.inside) throw new CommuteError(409, 'OUTSIDE_OFFICE', '아직 회사 근처가 아니에요. 도착한 뒤 다시 확인해 주세요.');
    revision = check.revision;
  } else if (input.method !== 'manual' || 'latitude' in input || 'longitude' in input) {
    throw new CommuteError(400, 'INVALID_METHOD', '출근 확인 방식을 확인해 주세요.');
  }
  const start = kstTimestamp(date, '00:00:00');
  // The round's own reveal time, written into it with the rest of its rules.
  const reveal = "unixepoch(round_date || 'T' || json_extract(settings_json, '$.revealTime') || '+09:00') * 1000";
  // Only the first confirmation wins, even across devices. A location change
  // between the radius check and this write requires a new check.
  const writes = await db.batch([
    ...roundSnapshotWrites(db, 'commute', date, now),
    db.prepare(`UPDATE game_rounds SET answer = ?, arrival_method = ?, reveal_at = ${reveal},
        revealed_at = CASE WHEN unixepoch('now') * 1000 >= ${reveal} THEN unixepoch('now') * 1000 END, updated_at = ?
      WHERE game_id = 'commute' AND round_date = ? AND answer IS NULL AND leave_at IS NULL
        AND json_extract(settings_json, '$.enabled') = 1
        AND unixepoch('now') * 1000 >= ? AND unixepoch('now') * 1000 < ?
        AND (? IS NULL OR EXISTS (SELECT 1 FROM commute_location WHERE id = 1 AND revision = ?))`)
      .bind(kstTime(now), input.method, now.getTime(), date, start, start + 86_400_000, revision, revision),
  ]);
  if (!writes[2]!.meta.changes) throw new CommuteError(409, 'CANNOT_ARRIVE', '출근을 확정할 수 없어요. 오늘의 출근 상태를 다시 확인해 주세요.');
}
