export interface AdminGrant { id: string; sessionHash: string }

export class AdminAccessError extends Error {
  readonly status = 403;
  readonly code = 'ADMIN_ONLY';
  constructor() { super('활성 운영자만 사용할 수 있어요. 다시 로그인해 주세요.'); }
}

/** Recheck the exact session that admitted this request inside its write. */
export const ADMIN_GRANT_SQL = `EXISTS (SELECT 1 FROM sessions s JOIN users u ON u.id = s.user_id
  WHERE s.token_hash = ? AND u.id = ? AND u.active = 1 AND u.role = 'admin'
    AND s.expires_at > unixepoch('now') * 1000 + CAST(substr(strftime('%f', 'now'), 4) AS INTEGER))`;
export const grantBindings = (grant: AdminGrant) => [grant.sessionHash, grant.id] as const;
export async function requireAdminGrant(db: D1Database, grant: AdminGrant): Promise<void> {
  if (!await db.prepare(`SELECT 1 WHERE ${ADMIN_GRANT_SQL}`).bind(...grantBindings(grant)).first()) throw new AdminAccessError();
}
