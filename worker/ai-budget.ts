import { AI_RULES } from '../shared/balance';
import type { AiUsage } from './stock-ai';

/** The insert and its trigger are a single SQLite write. Unreported usage keeps
 * the full estimate charged to the original day, including after a Worker restart. */
export async function reserveAiCall(db: D1Database, id: string, date: string, estimate: number): Promise<boolean> {
  const claim = await db.prepare(`INSERT INTO ai_reservations (id, date, estimate)
    SELECT ?, ?, ? WHERE COALESCE((SELECT cost_micro_usd FROM ai_usage WHERE date = ?), 0) + ? <= ?
    ON CONFLICT(id) DO NOTHING RETURNING id`).bind(id, date, estimate, date, estimate, AI_RULES.dailyCapMicroUsd).first();
  return claim !== null;
}

export async function settleAiCall(db: D1Database, id: string, usage: AiUsage, cost: number): Promise<void> {
  if (![usage.input, usage.output, usage.cacheRead, usage.cacheWrite, cost].every(value => Number.isSafeInteger(value) && value >= 0)) return;
  if (usage.input + usage.cacheWrite + usage.cacheRead === 0) return;
  await db.prepare(`UPDATE ai_reservations SET actual = ?, input_tokens = ?, output_tokens = ?, cache_write_tokens = ?, cache_read_tokens = ?
    WHERE id = ? AND actual IS NULL`).bind(cost, usage.input, usage.output, usage.cacheWrite, usage.cacheRead, id).run();
}
