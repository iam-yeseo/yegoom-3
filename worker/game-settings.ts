import { predictionRulesAt, storedPredictionRules } from '../shared/game-settings';
import type { GameId, PredictionRules } from '../shared/types';
import { kstTimestamp } from './rules';

/** The rules a round of `date` starts with, as JSON. The switch is read inside the statement, so a game
 * switched off a moment ago cannot open a round. */
export const effectiveRulesSql = `json_set(?, '$.enabled', json(CASE WHEN EXISTS (SELECT 1 FROM game_switches
  WHERE game_id = ? AND enabled = 0) THEN 'false' ELSE 'true' END))`;
export const rulesBindings = (id: GameId, date: string) => [JSON.stringify(predictionRulesAt(id, kstTimestamp(date, '00:00:00'))), id] as const;

/** A round that has begun keeps the rules written into it. Switched off after that (`off`), it takes no more
 * predictions, but those who joined still get their answer and rewards. */
export async function rulesForRound(db: D1Database, id: GameId, date: string): Promise<PredictionRules & { off: boolean }> {
  const row = await db.prepare(`SELECT (SELECT settings_json FROM game_rounds WHERE game_id = ? AND round_date = ?) AS settings_json,
    EXISTS (SELECT 1 FROM game_switches WHERE game_id = ? AND enabled = 0) AS off`).bind(id, date, id).first<{ settings_json: string | null; off: number }>();
  const off = Boolean(row?.off);
  return row?.settings_json ? { ...storedPredictionRules(id, row.settings_json), off }
    : { ...predictionRulesAt(id, kstTimestamp(date, '00:00:00')), enabled: !off, off };
}

/** These statements execute in the SAME batch as the first prediction/answer, so a switch saved at the same
 * moment cannot leave an OFF round behind. Existing legacy rounds gain a snapshot. */
export function roundSnapshotWrites(db: D1Database, id: GameId, date: string, now: Date, prediction = false): D1PreparedStatement[] {
  const start = kstTimestamp(date, '00:00:00');
  const deadline = prediction ? `AND unixepoch('now') * 1000 < unixepoch(? || 'T' || json_extract(settings, '$.deadline') || '+09:00') * 1000` : '';
  return [
    db.prepare(`INSERT OR IGNORE INTO game_rounds (game_id, round_date, updated_at, settings_json)
      SELECT ?, ?, ?, settings FROM (SELECT ${effectiveRulesSql} AS settings)
      WHERE json_extract(settings, '$.enabled') = 1
        AND unixepoch('now') * 1000 >= ? AND unixepoch('now') * 1000 < ? ${deadline}`)
      .bind(id, date, now.getTime(), ...rulesBindings(id, date), start, start + 86_400_000, ...(prediction ? [date] : [])),
    db.prepare(`UPDATE game_rounds SET settings_json = ${effectiveRulesSql}
      WHERE game_id = ? AND round_date = ? AND settings_json IS NULL
        AND unixepoch('now') * 1000 >= ? AND unixepoch('now') * 1000 < ?`)
      .bind(...rulesBindings(id, date), id, date, start, start + 86_400_000),
  ];
}
