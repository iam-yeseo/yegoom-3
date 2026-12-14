import { SWITCH_GAMES, isSwitchGame, type GameSwitches, type SwitchGame } from '../shared/game-switches';
import { ADMIN_GRANT_SQL, grantBindings, type AdminGrant } from './admin-grant';

export class GameSwitchError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}

/** The games switched off right now, in the listed order. One query. */
export async function readGamesOff(db: D1Database): Promise<SwitchGame[]> {
  const off = new Set((await db.prepare('SELECT game_id FROM game_switches WHERE enabled = 0').all<{ game_id: string }>()).results.map(row => row.game_id));
  return SWITCH_GAMES.map(game => game.id).filter(id => off.has(id));
}
export async function readGameSwitches(db: D1Database): Promise<GameSwitches> {
  const off = new Set(await readGamesOff(db));
  return Object.fromEntries(SWITCH_GAMES.map(game => [game.id, !off.has(game.id)])) as GameSwitches;
}
export async function isGameOff(db: D1Database, game: SwitchGame): Promise<boolean> {
  return !!await db.prepare('SELECT 1 FROM game_switches WHERE game_id = ? AND enabled = 0').bind(game).first();
}

/** Switch a game on or off at once. The change is logged with the switch, in one transaction. */
export async function saveGameSwitch(db: D1Database, admin: { id: string; role: string } & AdminGrant, game: unknown, input: Record<string, unknown>, now: Date): Promise<void> {
  if (admin.role !== 'admin') throw new GameSwitchError(403, 'ADMIN_ONLY', '운영자만 게임을 켜고 끌 수 있어요.');
  if (!isSwitchGame(game)) throw new GameSwitchError(404, 'NOT_FOUND', '켜고 끌 수 있는 게임이 아니에요.');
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
