import { restsOn } from '../shared/game-switches';
import { VAULT_RULES } from '../shared/balance';
import {
  firstVaultSchedule, isVaultId, settleVault, vaultRulesOf, vaultRulesOn, vaultSchedule,
  type VaultChoice, type VaultResponse, type VaultResult, type VaultRound, type VaultStats, type VaultSummary,
} from '../shared/vault';
import { kstDate, kstTimestamp } from './rules';
import { randomInt } from './shop';

interface Actor { id: string; role: 'player' | 'admin' }
interface RoundRow {
  id: string; opens_at: string; closes_at: string; base: number; carry: number | null; carries: number; claimed: number | null;
}
export class VaultError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}

const PAGE = 8;
const FAILURE_REFERENCE = "'vault:' || r.id || ':failure:' || e.user_id";
const HOUR = 3_600_000, DAY = 24 * HOUR;
const roundOf = (row: RoundRow): VaultRound => ({
  id: row.id, opensAt: row.opens_at, closesAt: row.closes_at, base: row.base, carry: row.carry!, total: row.base + row.carry!,
  carries: row.carries,
});

/** Persist the draw before anybody can see a gold amount. The compare-and-set
 * covers all rounds (or a gap of missed dates), so two requests can never
 * mix one worker's first round with another's second. */
async function schedule(db: D1Database, now: Date) {
  const today = kstDate(now);
  for (;;) {
    const last = await db.prepare('SELECT id FROM vault_rounds ORDER BY id DESC LIMIT 1').first<{ id: string }>();
    if (last && last.id.slice(0, 10) >= today) return;
    let rounds: VaultRound[];
    if (!last) {
      const hour = Math.ceil((now.getTime() - kstTimestamp(today, '00:00:00')) / HOUR);
      rounds = firstVaultSchedule(today, randomInt, hour);
      if (!rounds.length) return;
    } else {
      rounds = [];
      // Each missing day is drawn by the rules of that date. Never split a day between
      // writes, since the newest id is the compare-and-set cursor.
      const start = kstTimestamp(last.id.slice(0, 10), '00:00:00') + DAY;
      const end = Math.min(now.getTime(), start + 119 * DAY);
      for (let day = start; day <= end && rounds.length < 120; day += DAY) {
        rounds.push(...vaultSchedule(kstDate(new Date(day)), randomInt));
      }
    }
    const result = await db.prepare(`INSERT INTO vault_rounds (id, opens_at, closes_at, base)
      SELECT value->>'id', value->>'opensAt', value->>'closesAt', value->>'base' FROM json_each(?)
      WHERE (SELECT id FROM vault_rounds ORDER BY id DESC LIMIT 1) IS ?`)
      .bind(JSON.stringify(rounds), last?.id ?? null).run();
    if (result.meta.changes && rounds[rounds.length - 1]!.id.startsWith(today)) return;
  }
}

/** Settle in play order, including empty rounds and midnight. All math uses
 * the rows *inside* the batch, never a list read before the last entry landed.
 * A retry may race the first batch, but only one token wins the payout.
 * While an administrator has the game switched off no vault opens: a round
 * that comes due is skipped, so it neither shows in the reports nor touches
 * the carry. A vault already open when the switch went off still settles. */
export async function advanceVault(db: D1Database, now: Date): Promise<void> {
  await schedule(db, now);
  const at = now.toISOString();
  const due = await db.prepare(`SELECT id, opens_at, closes_at, carry IS NULL AS unopened,
      (SELECT opens_at FROM vault_rounds p WHERE p.id < vault_rounds.id AND p.skipped = 0 ORDER BY p.id DESC LIMIT 1) AS before_at,
      EXISTS (SELECT 1 FROM game_switches WHERE game_id = 'vault' AND enabled = 0) AS off
    FROM vault_rounds WHERE claimed IS NULL AND opens_at <= ? AND (carry IS NULL OR closes_at <= ?) ORDER BY opens_at`)
    .bind(at, at).all<{ id: string; opens_at: string; closes_at: string; unopened: number; before_at: string | null; off: number }>();
  let before = due.results[0]?.before_at ?? null;
  const batch: D1PreparedStatement[] = [];
  for (const { id, opens_at, closes_at, unopened, off } of due.results) {
    if ((off || restsOn('vault', id.slice(0, 10))) && unopened) {
      batch.push(db.prepare(`UPDATE vault_rounds SET carry = 0, claimed = 0, token = 'off', skipped = 1
        WHERE id = ? AND carry IS NULL`).bind(id));
      continue;
    }
    // Each vault keeps the rules it opened with, so what it passes on follows the rules of the one before.
    const { maxCarry, maxCarries } = vaultRulesOf({ opensAt: before ?? opens_at });
    before = opens_at;
    // A failed group's payout is zero. Fines never enter the pot. Leftovers
    // roll over at most maxCarries times in a row; the count restarts at zero.
    batch.push(db.prepare(`UPDATE vault_rounds SET (carry, carries) = (
        SELECT COALESCE(MAX(spare), 0), COALESCE(MAX(CASE WHEN spare > 0 THEN rolled + 1 ELSE 0 END), 0) FROM (
          SELECT CASE WHEN carries >= ?1 THEN 0
            ELSE MIN(?2, base + carry - CASE WHEN claimed <= base + carry THEN claimed ELSE 0 END) END AS spare, carries AS rolled
          FROM vault_rounds WHERE id < ?3 AND skipped = 0 ORDER BY id DESC LIMIT 1))
      WHERE id = ?3 AND carry IS NULL`).bind(maxCarries, maxCarry, id));
    if (at < closes_at) {
      batch.push(db.prepare(`INSERT INTO notifications (kind, audience, payload_json, created_at, reference)
        SELECT 'game', 'all', json_object('kind','vault','event','open','roundId',id,'total',base + carry,'carry',carry,'carries',carries,'closesAt',closes_at),
          opens_at, 'notification:vault:' || id || ':open' FROM vault_rounds WHERE id = ? AND claimed IS NULL
        ON CONFLICT (reference) DO NOTHING`).bind(id));
    } else {
      const token = crypto.randomUUID();
      batch.push(
        db.prepare(`UPDATE vault_rounds SET token = ?, claimed = COALESCE((
            SELECT SUM(amount) FROM vault_entries WHERE round_id = ? AND amount <= vault_rounds.base + vault_rounds.carry), 0)
          WHERE id = ? AND claimed IS NULL`).bind(token, id, id),
        db.prepare(`INSERT INTO ledger (id, user_id, currency, amount, reason, reference, created_at)
          SELECT 'vault:' || r.id || ':' || e.user_id, e.user_id, 'gold', e.amount, '금고 털기 성공',
            'vault:' || r.id || ':win:' || e.user_id, r.closes_at
          FROM vault_rounds r JOIN vault_entries e ON e.round_id = r.id
          WHERE r.id = ? AND r.token = ? AND r.claimed <= r.base + r.carry
            AND e.amount > 0 AND e.amount <= r.base + r.carry`).bind(id, token),
        // Read the cash balance inside the winning settlement batch. Everyone
        // who sealed a choice participates, even a zero or an earlier arrest.
        // Integer division drops fractional gold. The ledger disallows zero.
        db.prepare(`INSERT INTO ledger (id, user_id, currency, amount, reason, reference, created_at)
          SELECT ${FAILURE_REFERENCE}, e.user_id, 'gold',
            -CAST(b.gold * ?1 / 100 AS INTEGER), '금고 털기 실패 벌금',
            ${FAILURE_REFERENCE}, r.closes_at
          FROM vault_rounds r JOIN vault_entries e ON e.round_id = r.id
          JOIN user_balances b ON b.user_id = e.user_id
          WHERE r.id = ?2 AND r.token = ?3 AND r.claimed > r.base + r.carry
            AND b.gold * ?1 >= 100`).bind(vaultRulesOf({ opensAt: opens_at }).failureFinePercent, id, token),
        // Do not spoil the reveal in the bell or toast.
        db.prepare(`INSERT INTO notifications (kind, audience, user_id, payload_json, created_at, reference)
          SELECT 'game', 'user', e.user_id, json_object('kind','vault','event','result','roundId',r.id),
            r.closes_at, 'notification:vault:' || r.id || ':result:' || e.user_id
          FROM vault_rounds r JOIN vault_entries e ON e.round_id = r.id WHERE r.id = ? AND r.token = ?`).bind(id, token),
      );
    }
    if (batch.length >= 32) await db.batch(batch.splice(0));
  }
  if (batch.length) await db.batch(batch);
}

interface SummaryRow extends RoundRow {
  mine: number | null; skipped: number | null; latest: string | null; last_id: string | null; due: number;
}

/** At most today's rounds, my own entries and index probes. No current count or
 * other player's choice is read. The first cron or visit initializes the game.
 * Thereafter the lobby catches up a missed cron before it reads the wallet. */
export async function readVaultSummary(db: D1Database, user: Actor, now: Date): Promise<VaultSummary> {
  const day = kstDate(now), at = now.toISOString();
  const load = async () => (await db.prepare(`SELECT r.id, r.opens_at, r.closes_at, r.base, r.carry, r.carries, r.claimed, r.skipped, e.amount AS mine,
      (SELECT id FROM vault_rounds ORDER BY id DESC LIMIT 1) AS latest,
      (SELECT id FROM vault_rounds WHERE claimed IS NOT NULL AND skipped = 0 AND closes_at <= ?1 ORDER BY id DESC LIMIT 1) AS last_id,
      EXISTS (SELECT 1 FROM vault_rounds WHERE claimed IS NULL AND opens_at <= ?1 AND (carry IS NULL OR closes_at <= ?1)) AS due
    FROM (SELECT 1) LEFT JOIN vault_rounds r ON r.id BETWEEN ?2 AND ?3
    LEFT JOIN vault_entries e ON e.round_id = r.id AND e.user_id = ?4`)
    .bind(at, day + ':0', day + ':9', user.id).all<SummaryRow>()).results;
  let rows = await load();
  const state = rows[0]!;
  if (state.due || (state.latest && state.latest.slice(0, 10) < day)) {
    await advanceVault(db, now);
    rows = await load();
  }
  const active = rows.find(r => r.carry !== null && r.claimed === null && r.opens_at <= at && at < r.closes_at);
  return {
    open: active ? roundOf(active) : null, mine: active?.mine ?? null,
    roundsToday: rows.filter(r => r.id && !r.skipped).length,
    completedToday: rows.filter(r => r.claimed !== null && !r.skipped && r.closes_at <= at).length, lastId: rows[0]!.last_id,
  };
}

const closed = () => new VaultError(409, 'VAULT_CLOSED', '지금은 이 금고에 들어갈 수 없어요. 새로고침해 주세요.');
const DB_WINDOW = `unixepoch('now') * 1000 >= unixepoch(r.opens_at) * 1000
  AND unixepoch('now') * 1000 < unixepoch(r.closes_at) * 1000`;

/** Only an overbid costs gold up front. Charge it in the same transaction
 * as the immutable choice, before another game can spend the same 500G. */
async function enter(db: D1Database, user: Actor, input: Record<string, unknown>, now: Date) {
  const { roundId, amount } = input;
  const denied = () => new VaultError(403, 'CANNOT_PLAY', '활성 플레이어만 금고 털기에 참여할 수 있어요.');
  if (user.role !== 'player') throw denied();
  if (typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount < 0 || amount > VAULT_RULES.maxAmount) {
    throw new VaultError(400, 'INVALID_AMOUNT', '가져갈 금액을 0G부터 1G 단위로 적어 주세요.');
  }
  if (typeof roundId !== 'string' || !roundId.startsWith(kstDate(now) + ':')) throw closed();
  const at = now.toISOString(), { fine } = vaultRulesOn(kstDate(now));
  const [insert] = await db.batch([
    db.prepare(`INSERT INTO vault_entries (round_id, user_id, amount, entered_at)
      SELECT r.id, u.id, ?1, ?2 FROM vault_rounds r JOIN users u ON u.id = ?3 AND u.role = 'player' AND u.active = 1
      WHERE r.id = ?4 AND r.carry IS NOT NULL AND r.claimed IS NULL
        AND r.opens_at <= ?2 AND ?2 < r.closes_at
        AND ${DB_WINDOW}
        AND (?1 <= r.base + r.carry OR COALESCE((SELECT gold FROM user_balances WHERE user_id = u.id), 0) >= ?5)
      ON CONFLICT (round_id, user_id) DO NOTHING`).bind(amount, at, user.id, roundId, fine),
    ...(fine ? [db.prepare(`INSERT INTO ledger (id, user_id, currency, amount, reason, reference, created_at)
      SELECT ?, e.user_id, 'gold', ?, '금고 털기 체포 벌금', ?, e.entered_at
      FROM vault_entries e JOIN vault_rounds r ON r.id = e.round_id
      WHERE e.round_id = ? AND e.user_id = ? AND e.amount > r.base + r.carry
      ON CONFLICT (reference) DO NOTHING`)
      .bind(crypto.randomUUID(), -fine, `vault:${roundId}:fine:${user.id}`, roundId, user.id)] : []),
  ]);
  if (insert!.meta.changes) return;
  const state = await db.prepare(`SELECT e.amount, r.base + r.carry AS total, u.active
    FROM vault_rounds r LEFT JOIN users u ON u.id = ?1 AND u.role = 'player'
    LEFT JOIN vault_entries e ON e.round_id = r.id AND e.user_id = ?1
    WHERE r.id = ?2 AND r.claimed IS NULL AND r.carry IS NOT NULL
      AND r.opens_at <= ?3 AND ?3 < r.closes_at
      AND ${DB_WINDOW}`)
    .bind(user.id, roundId, at).first<{ amount: number | null; total: number; active: number | null }>();
  if (!state) throw closed();
  if (!state.active) throw denied();
  if (state.amount === amount) return; // Lost-response retry, including 0G or an overbid.
  if (state.amount !== null) throw new VaultError(409, 'ALREADY_ENTERED', '이미 챙길 금액을 정했어요. 한 번 정하면 바꿀 수 없어요.');
  if (amount > state.total) throw new VaultError(409, 'INSUFFICIENT_GOLD', `벌금 ${fine.toLocaleString('ko-KR')}G가 없어서 금고 총액까지만 고를 수 있어요.`);
  throw closed();
}

interface HistoryRow extends RoundRow {
  user_id: string | null; display_name: string | null; amount: number | null; failure_fine: number | null;
}
type StatsRow = Omit<VaultStats, 'wins'> & { gold: number };

async function response(db: D1Database, user: Actor, now: Date, before: string | null): Promise<VaultResponse> {
  const summary = await readVaultSummary(db, user, now);
  const { firstHour, lastHour, durationMs } = vaultRulesOn(kstDate(now));
  const at = now.toISOString();
  const [page, personal] = await db.batch([
    // The amount would reveal another player's balance. Only look up my own receipt.
    db.prepare(`SELECT r.*, e.user_id, u.display_name, e.amount, -f.amount AS failure_fine
      FROM (SELECT id, opens_at, closes_at, base, carry, carries, claimed FROM vault_rounds
        WHERE claimed IS NOT NULL AND skipped = 0 AND closes_at <= ? AND id < ? ORDER BY id DESC LIMIT ?) r
      LEFT JOIN vault_entries e ON e.round_id = r.id LEFT JOIN users u ON u.id = e.user_id
      LEFT JOIN ledger f ON e.user_id = ? AND f.reference = ${FAILURE_REFERENCE}
      ORDER BY r.id DESC, e.entered_at, e.user_id`).bind(at, before ?? '9999-12-31:99', PAGE + 1, user.id),
    // One row per settled choice. The running nonzero count gives each run
    // of zeros its own group, even across the history page boundary. Probe
    // the round's primary key only for possible solo or team records and
    // stop on the first match, without loading other players' histories.
    db.prepare(`WITH plays AS (
      SELECT e.round_id, e.amount, r.claimed, r.base + r.carry AS total,
        e.amount > r.base + r.carry AS arrested, r.claimed > r.base + r.carry AS failed,
        CASE WHEN e.amount <= r.base + r.carry AND r.claimed <= r.base + r.carry THEN e.amount ELSE 0 END AS payout,
        -f.amount AS failure_fine, -c.amount AS fine, SUM(e.amount <> 0) OVER (ORDER BY e.round_id) AS streak_group
      FROM vault_entries e JOIN vault_rounds r ON r.id = e.round_id
      LEFT JOIN ledger f ON f.reference = ${FAILURE_REFERENCE}
      LEFT JOIN ledger c ON e.amount > r.base + r.carry AND c.reference = 'vault:' || r.id || ':fine:' || e.user_id
      WHERE e.user_id = ?1 AND r.claimed IS NOT NULL AND r.closes_at <= ?2
    ), streaks AS (
      SELECT COUNT(*) AS length FROM plays WHERE amount = 0 GROUP BY streak_group
    )
    SELECT COUNT(*) AS played, COUNT(*) FILTER (WHERE arrested) AS arrests,
      COUNT(*) FILTER (WHERE NOT arrested AND failed) AS failures, COUNT(*) FILTER (WHERE amount = 0) AS zero,
      COALESCE(SUM(failure_fine),0) + COALESCE(SUM(fine),0) AS fines,
      COALESCE(SUM(payout),0) AS earned, COALESCE(MAX(payout),0) AS best,
      COUNT(*) FILTER (WHERE payout = total AND NOT EXISTS (
        SELECT 1 FROM vault_entries o WHERE o.round_id = plays.round_id AND o.user_id <> ?1)) AS soloJackpot,
      COUNT(*) FILTER (WHERE NOT arrested AND claimed = total AND EXISTS (
        SELECT 1 FROM vault_entries o WHERE o.round_id = plays.round_id AND o.user_id <> ?1 AND o.amount <= plays.total)) AS teamPerfect,
      COUNT(*) FILTER (WHERE amount = total AND failed) AS greedy,
      COUNT(*) FILTER (WHERE payout = 1) AS tinyWin,
      COUNT(*) FILTER (WHERE NOT arrested AND claimed = total + 1) AS missedByOne,
      COUNT(*) FILTER (WHERE amount * 100 <= total AND NOT EXISTS (
        SELECT 1 FROM vault_entries o WHERE o.round_id = plays.round_id AND o.user_id <> ?1)) AS timid,
      COALESCE((SELECT MAX(length) FROM streaks),0) AS zeroStreak,
      COALESCE((SELECT gold FROM user_balances WHERE user_id = ?1),0) AS gold
    FROM plays`).bind(user.id, at),
  ]);
  const history: VaultResult[] = [];
  const rounds = new Map<string, { round: VaultRound; entries: VaultChoice[] }>();
  for (const row of page!.results as HistoryRow[]) {
    if (!rounds.has(row.id)) rounds.set(row.id, { round: roundOf(row), entries: [] });
    if (row.user_id !== null) rounds.get(row.id)!.entries.push({
      userId: row.user_id, displayName: row.display_name!, amount: row.amount!,
      ...(row.failure_fine !== null ? { failureFine: row.failure_fine } : {}),
    });
  }
  for (const { round, entries } of rounds.values()) {
    if (history.length === PAGE) break;
    history.push(settleVault(round, entries));
  }
  const { gold, ...counts } = personal!.results[0] as unknown as StatsRow;
  const stats = { ...counts, wins: counts.played - counts.failures - counts.arrests };
  return { summary, hours: { firstHour, lastHour, durationMs }, history, nextBefore: rounds.size > PAGE ? history[PAGE - 1]!.id : null, stats, gold, viewerId: user.id, serverTime: at };
}

export async function vaultRoute(db: D1Database, user: Actor, action: string | undefined, method: string,
  input: Record<string, unknown> | undefined, now: Date, before: string | null = null): Promise<VaultResponse> {
  if (!(action === undefined && method === 'GET') && !(action === 'enter' && method === 'POST')) {
    throw new VaultError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
  }
  if (before !== null && !isVaultId(before)) throw new VaultError(400, 'INVALID_CURSOR', '이전 금고 기록을 확인해 주세요.');
  await advanceVault(db, now);
  if (action === 'enter') await enter(db, user, input ?? {}, now);
  return response(db, user, now, before);
}
