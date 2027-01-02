import { arcadePoints } from '../shared/arcade-judge';
import { ARCADE_RULES, DAY_BEST_AFTER_MS, DAY_BEST_RULES, rulesFrom, type DayBestGame } from '../shared/balance';
import { rulesAt } from '../shared/live';
import type { ArcadeTryRecord } from '../shared/types';
import { kstDate, kstTimestamp, weekStart } from './rules';

const DAY = 86_400_000;
const NAMES: Record<DayBestGame, string> = { freethrow: '자유투 익스트림', curling: '컬링', penalty: '승부차기', subway: '초속 0cm' };
interface Run { user_id: string; value: number | null; results_json?: string | null; created_at: string }

/** Everyone with the best run of the day. `null` is a run with no result, which still counts as having taken part. */
export function dayBest(runs: readonly { user_id: string; value: number | null }[], minPlayers: number): string[] {
  if (new Set(runs.map(run => run.user_id)).size < minPlayers) return [];
  const best = Math.max(...runs.map(run => run.value ?? -Infinity));
  return Number.isFinite(best) ? [...new Set(runs.filter(run => run.value === best).map(run => run.user_id))] : [];
}

function load(db: D1Database, game: DayBestGame, date: string, until: string) {
  const people = "r.date = ? AND r.finished_at IS NOT NULL AND r.finished_at < ? AND u.role = 'player' AND u.active = 1";
  if (game === 'freethrow') return db.prepare(`SELECT r.user_id, NULLIF(r.made, 0) AS value, r.created_at FROM freethrow_sets r JOIN users u ON u.id = r.user_id WHERE ${people}`).bind(date, until);
  // The nearer to the stop mark the better. A train that never stopped has no result.
  if (game === 'subway') return db.prepare(`SELECT r.user_id, CASE WHEN r.kind <> 'pass' THEN -ABS(r.error_cm) END AS value, r.created_at FROM subway_runs r JOIN users u ON u.id = r.user_id WHERE ${people}`).bind(date, until);
  return db.prepare(`SELECT r.user_id, NULLIF(r.made, 0) AS value, r.results_json, r.created_at FROM arcade_sets r JOIN users u ON u.id = r.user_id WHERE ${people} AND r.game = ?`).bind(date, until, game);
}

/** Pays yesterday's best runs, once: each reward has its own reference, and the runs counted are
 * those finished by 04:00, so every later run of the cron finds the same winners. */
export async function settleDayBest(db: D1Database, now: Date): Promise<void> {
  const today = kstDate(now), close = kstTimestamp(today, '00:00:00') + DAY_BEST_AFTER_MS;
  if (now.getTime() < close) return;
  const date = kstDate(new Date(now.getTime() - DAY)), rules = rulesAt(DAY_BEST_RULES, kstTimestamp(date, '00:00:00'));
  const games = (Object.keys(NAMES) as DayBestGame[]).filter(game => rules[game].score || rules[game].gold);
  if (!games.length) return;
  const until = new Date(close).toISOString();
  const pages = await db.batch<Run>(games.map(game => load(db, game, date, until)));
  const rows = games.flatMap((game, index) => {
    const runs = pages[index]!.results.map(run => game !== 'curling' ? run
      // A stone's points depend on where it lies, so the sheet with the most points is the best one.
      : { ...run, value: run.value && arcadePoints(JSON.parse(run.results_json ?? '[]') as ArcadeTryRecord[], rulesFrom(ARCADE_RULES, run.created_at).curling.score) });
    return dayBest(runs, rules[game].minPlayers).flatMap(userId => (['score', 'gold'] as const).flatMap(currency => rules[game][currency]
      ? [{ id: `${game}:best:${date}:${userId}:${currency}`, userId, currency, amount: rules[game][currency], reason: `${NAMES[game]} 오늘의 1등` }] : []));
  });
  if (!rows.length) return;
  await db.prepare(`INSERT OR IGNORE INTO ledger (id, user_id, currency, amount, reason, reference, created_at, week_start)
    SELECT value->>'id', value->>'userId', value->>'currency', value->>'amount', value->>'reason', value->>'id', ?1,
      CASE WHEN value->>'currency' = 'score' THEN ?2 END FROM json_each(?3)`)
    .bind(until, weekStart(new Date(close)), JSON.stringify(rows)).run();
}
