import { addTradingDays, kstDateOf, nextDate } from '../shared/market-calendar';
import { applyEffect } from '../shared/stock-engine';
import {
  resolveSnack, snackArticle, snackMenus, snackRulesOn, snackWindow, validSnackOrder,
  type SnackEntry, type SnackMarket, type SnackResponse, type SnackResult, type SnackSummary, type SnackTicker,
} from '../shared/snack';
import { kstTime, kstTimestamp, weekStart } from './rules';

interface Actor { id: string; role: 'player' | 'admin' }
export class SnackError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}

type Window = ReturnType<typeof snackWindow>;
/** The midnight cron draws the menu. A visit repairs a missed draw. Only the
 * winning insert's snapshot is ever read, even on two simultaneous visits. */
async function openSnack(db: D1Database, window: Window) {
  if (window.status !== 'open') return;
  await db.prepare(`INSERT INTO snack_rounds (round_date, closes_at, menus_json)
    SELECT ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM game_switches WHERE game_id = 'snack' AND enabled = 0)
    ON CONFLICT (round_date) DO NOTHING`)
    .bind(window.roundDate, window.closesAt, JSON.stringify(snackMenus(window.roundDate, crypto.getRandomValues(new Uint32Array(1))[0]))).run();
}

type DueSnack = { round_date: string; closes_at: string; menus_json: string; entries: string };
/** A single indexed probe in the usual case. D1 rejects orders at or after
 * closes_at, so the saved orders for every row returned here are immutable. */
export async function settleDueSnacks(db: D1Database, now: Date) {
  const due = await db.prepare(`SELECT round_date, closes_at, menus_json,
    (SELECT json_group_array(json_object('userId', o.user_id, 'displayName', u.display_name,
      'cards', json(o.cards_json), 'request', o.request))
      FROM snack_orders o JOIN users u ON u.id = o.user_id WHERE o.round_date = r.round_date) AS entries
  FROM snack_rounds r WHERE players IS NULL AND closes_at <= ? ORDER BY closes_at`).bind(now.toISOString()).all<DueSnack>();

  // Only the batch that claims the round writes the scores, notifications and
  // stock events. All dates refer to the original cutoff, including on a retry
  // after midnight. A single order is never public, not even to an admin.
  for (const round of due.results) {
    const orders: SnackEntry[] = JSON.parse(round.entries);
    const date = round.round_date, at = round.closes_at, rules = snackRulesOn(date);
    // Too few orders: the round is not in the history either.
    const token = orders.length < rules.minPlayers ? 'canceled' : crypto.randomUUID();
    const batch = [db.prepare(`UPDATE snack_rounds SET players = ?, token = ?
      WHERE round_date = ? AND players IS NULL`).bind(orders.length, token, date)];
    if (orders.length >= rules.minPlayers) {
      const menus: string[] = JSON.parse(round.menus_json);
      const { scores, golds, rows } = resolveSnack(menus, orders, rules);
      const awards = orders.flatMap(({ userId }, i) => ([['score', scores[i]], ['gold', golds[i]]] as const)
        .map(([currency, amount]) => ({ userId, currency, amount, reference: `snack:${date}:${currency}:${userId}` })));
      const events = rows.flatMap(({ ticker, effectBp, winner }, index) => {
        if (!ticker) return [];
        const article = snackArticle(ticker, menus[index], effectBp, winner < 0);
        return [{ id: `snack:${date}:${ticker}`, ticker, effectBp, article }];
      });
      const won = 'EXISTS (SELECT 1 FROM snack_rounds WHERE round_date = ? AND token = ?)';
      batch.push(
        // The history includes zeroes. The ledger accepts nonzero amounts only.
        db.prepare(`INSERT INTO ledger (id, user_id, currency, amount, reason, reference, created_at, week_start)
          SELECT value->>'reference', value->>'userId', value->>'currency', value->>'amount', '예기요', value->>'reference', ?,
            CASE WHEN value->>'currency' = 'score' THEN ? END
          FROM json_each(?) WHERE value->>'amount' > 0 AND ${won}`)
          .bind(at, weekStart(new Date(at)), JSON.stringify(awards), date, token),
        db.prepare(`INSERT INTO notifications (kind, audience, user_id, payload_json, created_at, reference)
          SELECT 'game', 'user', user_id, json_object('kind','snack','roundDate',round_date), ?,
            'notification:snack:' || round_date || ':' || user_id
          FROM snack_orders WHERE round_date = ? AND ${won}`).bind(at, date, date, token),
        // The existing market queues after-hours events until the next open,
        // combining holidays and applying the exchange's normal price limit.
        db.prepare(`INSERT INTO stock_events (id, ticker, kind, effect_bp, apply_at, context_json, created_at)
          SELECT value->>'id', value->>'ticker', 'game', value->>'effectBp', ?, value->'article', ?
          FROM json_each(?) WHERE ${won}`).bind(Date.parse(at), at, JSON.stringify(events), date, token),
      );
    }
    await db.batch(batch);
  }
}

export async function advanceSnack(db: D1Database, now: Date) {
  await settleDueSnacks(db, now);
  if (kstTime(now) < '00:10:00') await openSnack(db, snackWindow(now.getTime()));
}

/** Bootstrap reads only the count, whether the viewer ordered, and whether a
 * missed cutoff needs to be caught up before reading balances and rankings. */
export async function readSnackSummary(db: D1Database, user: Actor, now: Date): Promise<SnackSummary> {
  const window = snackWindow(now.getTime());
  const row = (await db.prepare(`SELECT (SELECT count(*) FROM snack_orders WHERE round_date = ?1) AS players,
    EXISTS (SELECT 1 FROM snack_orders WHERE round_date = ?1 AND user_id = ?2) AS ordered,
    EXISTS (SELECT 1 FROM snack_rounds WHERE players IS NULL AND closes_at <= ?3) AS due`)
    .bind(window.roundDate, user.id, now.toISOString()).first<{ players: number; ordered: number; due: number }>())!;
  if (row.due) await settleDueSnacks(db, now);
  return { ...window, status: window.status === 'closed' && row.players < snackRulesOn(window.roundDate).minPlayers ? 'cancelled' : window.status,
    players: row.players, ordered: !!row.ordered };
}

const closed = () => new SnackError(409, 'SNACK_CLOSED', '지금은 주문을 받지 않아요. 다음 영업일에 만나요.');
async function order(db: D1Database, user: Actor, window: Window, input: Record<string, unknown>, now: Date) {
  if (user.role !== 'player') throw new SnackError(403, 'CANNOT_PLAY', '플레이어만 주문할 수 있어요.');
  if (window.status !== 'open') throw closed();
  if (input.roundDate !== window.roundDate) throw new SnackError(409, 'ROUND_CHANGED', '오늘 메뉴를 다시 확인해 주세요.');
  if (!validSnackOrder(input.cards, input.request)) throw new SnackError(400, 'INVALID_ORDER', '카드 다섯 장과 요청사항을 확인해 주세요.');
  await openSnack(db, window);
  const { roundDate, closesAt } = window;
  // The database clock also covers a request queued just before closing.
  const result = await db.prepare(`INSERT INTO snack_orders (round_date, user_id, cards_json, request, ordered_at)
    SELECT r.round_date, u.id, ?, ?, ? FROM snack_rounds r JOIN users u ON u.id = ? AND u.role = 'player' AND u.active = 1
    WHERE r.round_date = ? AND r.players IS NULL AND unixepoch('now') * 1000 >= ? AND unixepoch('now') * 1000 < ?
      AND NOT EXISTS (SELECT 1 FROM game_switches WHERE game_id = 'snack' AND enabled = 0)
    ON CONFLICT(round_date, user_id) DO UPDATE SET cards_json = excluded.cards_json,
      request = excluded.request, ordered_at = excluded.ordered_at`)
    .bind(JSON.stringify(input.cards), input.request, now.toISOString(), user.id, roundDate,
      kstTimestamp(roundDate, '00:00:00'), Date.parse(closesAt)).run();
  if (!result.meta.changes) throw closed();
}

type EventRow = {
  roundDate: string; ticker: SnackTicker; effectBp: number; totalBp: number; headline: string;
  appliedAt: number | null; price: number; status: string; previous: number | null; opening: number | null;
};

/** Pending prices illustrate only the snack contribution. Once applied use
 * the actual opening (all news), not a projection from today's quote. A
 * delisted company has no opening tick. */
async function markets(db: D1Database, history: SnackResult[], now: Date) {
  if (!history.length) return;
  const first = history.at(-1)!.roundDate;
  const [holidays, events] = await db.batch([
    db.prepare('SELECT date, reason FROM market_holidays WHERE date >= ?').bind(first),
    db.prepare(`SELECT substr(e.id, 7, 10) AS roundDate, e.ticker, e.effect_bp AS effectBp, e.applied_at AS appliedAt,
        e.context_json->>'headline' AS headline, s.price, s.status,
        COALESCE(d.prev_close, s.prev_close) AS previous, COALESCE(d.open, t.price) AS opening,
        (SELECT SUM(x.effect_bp) FROM stock_events x WHERE x.applied_at IS e.applied_at
          AND x.ticker = e.ticker AND x.id GLOB 'snack:*' AND x.apply_at <= ?1) AS totalBp
      FROM stock_events e JOIN stock_state s ON s.ticker = e.ticker
      LEFT JOIN stock_daily d ON d.ticker = e.ticker AND d.date = date(e.applied_at / 1000, 'unixepoch', '+9 hours')
      LEFT JOIN stock_ticks t ON t.ticker = e.ticker AND t.at = e.applied_at
      WHERE e.id >= ?2 AND e.id < ?3 AND e.apply_at <= ?1 ORDER BY e.id`)
      .bind(now.getTime(), `snack:${first}:`, `snack:${nextDate(history[0].roundDate)}:`),
  ]);
  const extra = new Map((holidays.results as { date: string; reason: string }[]).map(row => [row.date, row.reason]));
  for (const row of events.results as EventRow[]) {
    const round = history.find(item => item.roundDate === row.roundDate);
    if (!round) continue;
    const applied = row.appliedAt !== null;
    const basePrice = applied ? (row.opening === null ? null : row.previous) : row.status === 'delisted' ? null : row.price;
    const market: SnackMarket = {
      ticker: row.ticker, effectBp: row.effectBp, totalBp: row.totalBp, headline: row.headline,
      applyDate: applied ? kstDateOf(row.appliedAt!) : addTradingDays(row.roundDate, 1, extra), applied, basePrice,
      openPrice: applied ? row.opening : basePrice === null ? null : applyEffect(basePrice, basePrice, row.totalBp / 10_000),
    };
    round.market.push(market);
  }
}

async function recent(db: D1Database, now: Date): Promise<SnackResult[]> {
  const rows = await db.prepare(`SELECT r.round_date, r.menus_json, o.user_id, u.display_name, o.cards_json, o.request
    FROM (SELECT round_date, menus_json FROM snack_rounds WHERE players >= 2 AND token <> 'canceled' AND closes_at <= ?
      ORDER BY round_date DESC LIMIT 3) r
    JOIN snack_orders o ON o.round_date = r.round_date JOIN users u ON u.id = o.user_id
    ORDER BY r.round_date DESC, o.order_no`).bind(now.toISOString()).all<{
      round_date: string; menus_json: string; user_id: string; display_name: string; cards_json: string; request: number;
    }>();
  const history: SnackResult[] = [];
  for (const row of rows.results) {
    if (row.round_date !== history.at(-1)?.roundDate) {
      history.push({ roundDate: row.round_date, menus: JSON.parse(row.menus_json), orders: [], market: [] });
    }
    history.at(-1)!.orders.push({ userId: row.user_id, displayName: row.display_name, cards: JSON.parse(row.cards_json), request: row.request });
  }
  await markets(db, history, now);
  return history;
}

async function receipt(db: D1Database, user: Actor, window: Window) {
  if (window.status === 'rest') return null;
  const load = () => db.prepare(`SELECT r.menus_json, o.cards_json, o.request, o.order_no, o.ordered_at
    FROM snack_rounds r LEFT JOIN snack_orders o ON o.round_date = r.round_date AND o.user_id = ?
    WHERE r.round_date = ?`).bind(user.id, window.roundDate).first<{
      menus_json: string; cards_json: string | null; request: number; order_no: number; ordered_at: string;
    }>();
  const row = await load();
  if (row || window.status !== 'open') return row;
  await openSnack(db, window);
  return load();
}

export async function snackRoute(db: D1Database, user: Actor, input: Record<string, unknown> | undefined, now: Date): Promise<SnackResponse> {
  const window = snackWindow(now.getTime());
  if (input) await order(db, user, window, input, now);
  const summary = await readSnackSummary(db, user, now);
  const [today, history] = await Promise.all([receipt(db, user, window), recent(db, now)]);
  return { serverTime: now.toISOString(), summary, menus: today ? JSON.parse(today.menus_json) : [],
    mine: today?.cards_json ? { cards: JSON.parse(today.cards_json), request: today.request,
      orderNo: today.order_no, orderedAt: today.ordered_at } : null, history };
}
