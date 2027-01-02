import { SWITCHES, SWITCH_GAMES, SWITCH_SHOP, isSwitchId, restsOn, type GameSwitches, type SwitchGame, type SwitchId } from '../shared/game-switches';
import { kstDate, kstTimestamp } from './rules';
import { ADMIN_GRANT_SQL, grantBindings, type AdminGrant } from './admin-grant';

export class GameSwitchError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}

const readOff = async (db: D1Database) =>
  new Set((await db.prepare('SELECT game_id FROM game_switches WHERE enabled = 0').all<{ game_id: string }>()).results.map(row => row.game_id));
/** What players cannot start right now, in the listed order: switched off, or resting today. One query. */
export async function readGamesOff(db: D1Database, now: Date): Promise<SwitchId[]> {
  const off = await readOff(db), today = kstDate(now);
  const resting = (id: SwitchId) => id !== 'snack' && [...SWITCH_GAMES, ...SWITCH_SHOP].some(item => item.id === id) && restsOn(id, today);
  return SWITCHES.map(item => item.id).filter(id => off.has(id) || resting(id));
}
export async function readGameSwitches(db: D1Database): Promise<GameSwitches> {
  const off = await readOff(db);
  return Object.fromEntries(SWITCHES.map(item => [item.id, !off.has(item.id)])) as GameSwitches;
}
export async function isGameOff(db: D1Database, game: SwitchId): Promise<boolean> {
  return !!await db.prepare('SELECT 1 FROM game_switches WHERE game_id = ? AND enabled = 0').bind(game).first();
}

/**
 * A game played in turns stands still while it is off: every move is refused.
 * Its "you may pass this turn on after ten minutes" waits must not have run out
 * meanwhile, so each of them counts from the moment the game was switched back
 * on when that is later than its own start.
 *
 * `resumedAtSql` reads that moment (NULL for a game that was never switched)
 * as one more column of a query the game already makes.
 */
export const resumedAtSql = (game: SwitchGame) => `(SELECT updated_at FROM game_switches WHERE game_id = '${game}' AND enabled = 1)`;
export const sinceResume = (game: SwitchGame, start: number, resumedAt: string | null | undefined): number =>
  Math.max(start, resumedAt ? Date.parse(resumedAt) : 0, restedUntil(game, Date.now()));
/** 0시 of today when the game rested yesterday: a day off holds the same waits. */
export function restedUntil(game: SwitchGame, now: number): number {
  const midnight = kstTimestamp(kstDate(new Date(now)), '00:00:00');
  return restsOn(game, kstDate(new Date(midnight - 1))) ? midnight : 0;
}

/** Switch a game on or off at once. The change is logged with the switch, in one transaction. */
export async function saveGameSwitch(db: D1Database, admin: { id: string; role: string } & AdminGrant, game: unknown, input: Record<string, unknown>, now: Date): Promise<void> {
  if (admin.role !== 'admin') throw new GameSwitchError(403, 'ADMIN_ONLY', '운영자만 게임을 켜고 끌 수 있어요.');
  if (!isSwitchId(game)) throw new GameSwitchError(404, 'NOT_FOUND', '켜고 끌 수 있는 게임이 아니에요.');
  if (typeof input.enabled !== 'boolean') throw new GameSwitchError(400, 'INVALID_SETTING', '켜기/끄기 값을 확인해 주세요.');
  const enabled = input.enabled ? 1 : 0, id = crypto.randomUUID(), at = now.toISOString();
  // Saving the value it already has changes nothing and logs nothing.
  const result = await db.batch([
    db.prepare(`INSERT INTO admin_changes (id, admin_id, target, before_json, after_json, effective_from, created_at)
      SELECT ?, ?, ?, json_object('enabled', json(?)), json_object('enabled', json(?)), ?, ?
      WHERE COALESCE((SELECT enabled FROM game_switches WHERE game_id = ?), 1) != ? AND ${ADMIN_GRANT_SQL}`)
      .bind(id, admin.id, `switch:${game}`, String(!input.enabled), String(input.enabled), at, at, game, enabled, ...grantBindings(admin)),
    db.prepare(`INSERT INTO game_switches (game_id, enabled, updated_at, updated_by)
      SELECT ?1, ?2, ?3, ?4 WHERE EXISTS (SELECT 1 FROM admin_changes WHERE id = ?5)
      ON CONFLICT(game_id) DO UPDATE SET enabled = excluded.enabled, updated_at = excluded.updated_at, updated_by = excluded.updated_by`)
      .bind(game, enabled, at, admin.id, id),
    db.prepare(`SELECT 1 AS ok WHERE ${ADMIN_GRANT_SQL}`).bind(...grantBindings(admin)),
  ]);
  if (!result[2]!.results.length) throw new GameSwitchError(403, 'ADMIN_ONLY', '활성 운영자만 게임을 켜고 끌 수 있어요.');
}
