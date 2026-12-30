/** Each player's score this week, kept between requests in this Worker.
 *
 * The home screen asks for the standings every 30 seconds, and adding up the week's score rows each time was most of
 * what it read from D1 (docs/free-plan-budget.md). The ledger only grows, so after the first sum one statement reads
 * the newest row already counted and the rows added since: usually that one row. If it is not the row remembered,
 * the database was reset or swapped (tests share this module) and the week is summed again, as it is every ten
 * minutes regardless. */
interface Totals { week: string; top: number; topId: string; scores: Map<string, number>; summedAt: number }
interface Row { row: number | null; id: string | null; userId: string | null; currency: string | null; amount: number; week: string | null }
const FULL_SUM_EVERY_MS = 10 * 60_000;
let totals: Totals | null = null;

export async function weeklyScores(db: D1Database, week: string, now: number): Promise<ReadonlyMap<string, number>> {
  const kept = totals;
  if (kept && kept.week === week && now >= kept.summedAt && now - kept.summedAt < FULL_SUM_EVERY_MS) {
    const [known, ...added] = (await db.prepare('SELECT rowid AS row, id, user_id AS userId, currency, amount, week_start AS week FROM ledger WHERE rowid >= ? ORDER BY rowid')
      .bind(kept.top).all<Row>()).results;
    if (known?.row === kept.top && known.id === kept.topId) {
      for (const entry of added) {
        if (entry.currency === 'score' && entry.week === week) kept.scores.set(entry.userId!, (kept.scores.get(entry.userId!) ?? 0) + entry.amount);
        kept.top = entry.row!;
        kept.topId = entry.id!;
      }
      return kept.scores;
    }
  }
  // One statement, so the sums and the newest row belong to the same moment.
  const rows = (await db.prepare(`SELECT rowid AS row, id, NULL AS userId, NULL AS currency, 0 AS amount, NULL AS week FROM (SELECT rowid, id FROM ledger ORDER BY rowid DESC LIMIT 1)
    UNION ALL SELECT NULL, NULL, user_id, 'score', SUM(amount), week_start FROM ledger WHERE currency = 'score' AND week_start = ? GROUP BY user_id`)
    .bind(week).all<Row>()).results;
  const newest = rows.find(entry => entry.row !== null);
  const scores = new Map(rows.filter(entry => entry.userId !== null).map(entry => [entry.userId!, entry.amount]));
  // An empty ledger has no row to recognise next time: nothing is kept, and the next request sums again.
  totals = newest ? { week, top: newest.row!, topId: newest.id!, scores, summedAt: now } : null;
  return scores;
}
/** Tests share one module between databases. */
export const forgetWeeklyScores = () => { totals = null; };
