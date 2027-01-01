import type { Miniflare } from 'miniflare';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createLocalD1 } from '../scripts/local-d1.mjs';
import { advanceSnack, readSnackSummary, snackRoute } from '../worker/snack';
import { advanceStocks } from '../worker/stocks';
import { readNotificationSummary } from '../worker/notifications';
import { seedPushDatabase } from './push-database';

let mf: Miniflare, db: D1Database;
const EVE = '2026-12-24', FRIDAY = '2026-12-25', MONDAY = '2026-12-28';
const at = (day: string, time: string) => new Date(`${day}T${time}+09:00`);
const actor = (id: string) => ({ id, role: id === 'admin' ? 'admin' as const : 'player' as const });
const menus = ['치즈 라면', '국물 떡볶이', '페퍼로니 피자', '바삭 민두', '반반 치킨'];
const hands = [
  [5, 4, 3, 2, 1],
  [5, 3, 4, 2, 1],
  [5, 3, 1, 2, 4],
  [1, 2, 5, 3, 4],
];
const users = ['min', 'siwon', 'yeseo', 'fourth'];
const read = (date: Date, id = 'min') => snackRoute(db, actor(id), undefined, date);
// Freeze D1's clock alongside the Worker, as in the HTTP integration fixtures.
function order(day: string, id: string, cards: number[], request = 0, time = '20:59:59', sqlTime = time) {
  const clock = at(day, sqlTime).getTime();
  const binding = {
    prepare: (sql: string) => db.prepare(sql.replaceAll("unixepoch('now') * 1000", String(clock))),
    batch: (statements: D1PreparedStatement[]) => db.batch(statements),
  } as D1Database;
  return snackRoute(binding, actor(id), { roundDate: day, cards, request }, at(day, time));
}
async function play(day: string, cards = hands) {
  await advanceSnack(db, at(day, '00:00'));
  // Simulate a different draw made by the version deployed at midnight.
  await db.prepare('UPDATE snack_rounds SET menus_json = ? WHERE round_date = ?').bind(JSON.stringify(menus), day).run();
  for (const [i, id] of users.entries()) await order(day, id, cards[i], i);
}
const count = (table: string) => db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<number>('n');

beforeEach(async () => {
  mf = createLocalD1();
  db = await mf.getD1Database('DB') as unknown as D1Database;
  await seedPushDatabase(db);
  await db.prepare("INSERT INTO users (id, username, display_name, password_hash, role) VALUES ('fourth','fourth','넷째','x','player')").run();
});
afterEach(async () => { await mf.dispose(); });

describe('예기요 in D1', () => {
  it('keeps the last valid order through the cutoff and never reveals a lone order', async () => {
    await expect(snackRoute(db, actor('min'), { roundDate: FRIDAY, cards: hands[0], request: 0 }, at(EVE, '12:00')))
      .rejects.toMatchObject({ code: 'ROUND_CHANGED' });
    expect(await count('snack_rounds')).toBe(0);
    const first = await order(EVE, 'min', hands[0], 5, '00:00');
    const edit = await order(EVE, 'min', hands[1], 2);
    expect(edit.mine).toMatchObject({ orderNo: first.mine!.orderNo, cards: hands[1], request: 2 });
    expect(edit.summary).toMatchObject({ players: 1, ordered: true });
    await expect(order(EVE, 'min', [1, 1, 2, 3, 4])).rejects.toMatchObject({ code: 'INVALID_ORDER' });
    await expect(order(EVE, 'min', hands[0], 6)).rejects.toMatchObject({ code: 'INVALID_ORDER' });
    await expect(order(EVE, 'min', hands[0], 0, '20:59:59', '21:00')).rejects.toMatchObject({ code: 'SNACK_CLOSED' });
    await expect(order(EVE, 'min', hands[0], 0, '21:00')).rejects.toMatchObject({ code: 'SNACK_CLOSED' });
    const closed = await read(at(EVE, '21:00'), 'admin');
    expect(closed).toMatchObject({ summary: { status: 'cancelled', players: 1 }, mine: null, history: [] });
    expect((await read(at(EVE, '21:00'))).mine).toEqual(edit.mine);
    expect((await read(at(FRIDAY, '00:00'))).history).toEqual([]);
    expect(await Promise.all(['ledger', 'stock_events', 'notifications'].map(count))).toEqual([0, 0, 0]);
  });

  it('awards the frozen menus once under simultaneous settlement and reveals only a delivery notice', async () => {
    await play(EVE);
    const close = at(EVE, '21:00');
    const privateView = await read(at(EVE, '20:59:59'));
    expect(privateView).toMatchObject({ history: [], menus, summary: { players: 4, status: 'open' } });
    expect(await count('stock_events')).toBe(0);
    await Promise.all([advanceSnack(db, close), read(close), readSnackSummary(db, actor('siwon'), close)]);
    const page = await read(close);
    expect(page.summary.status).toBe('closed');
    expect(page.history[0].orders.map(order => order.cards)).toEqual(hands);
    expect(page.history[0].orders.map(order => order.request)).toEqual([0, 1, 2, 3]);
    expect(Object.fromEntries(page.history[0].market.map(q => [q.ticker, q.effectBp]))).toEqual({ GEUU: 100, EEVA: 0, PZUV: 25, MDRG: -75 });
    expect(await count('stock_events')).toBe(4);
    expect(await count('stock_news')).toBe(0);
    expect(await count('notifications')).toBe(4);
    const notices = (await readNotificationSummary(db, 'siwon', close)).notifications;
    expect(notices.recent.map(item => item.payload)).toEqual([{ kind: 'snack', roundDate: EVE }]);
    expect((await db.prepare('SELECT user_id, currency, amount, week_start, created_at FROM ledger ORDER BY user_id').all()).results).toEqual([
      { user_id: 'fourth', currency: 'score', amount: 10, week_start: '2026-12-21', created_at: close.toISOString() },
      { user_id: 'min', currency: 'score', amount: 4, week_start: '2026-12-21', created_at: close.toISOString() },
    ]);
  });

  it('rounds GU from 500G to 503G in the forecast, opening tick and delivered order', async () => {
    await db.prepare('UPDATE stock_state SET last_tick_at = ?').bind(at(EVE, '18:00').getTime()).run();
    await play(FRIDAY, [[5, 4, 3, 2, 1], [4, 5, 3, 2, 1], [3, 4, 5, 2, 1], [2, 4, 3, 5, 1]]);
    const gu = async (date: Date) => (await read(date)).history[0].market.find(q => q.ticker === 'GEUU');
    const expected = { effectBp: 50, totalBp: 50, applyDate: MONDAY, basePrice: 500, openPrice: 503 };
    expect.soft(await gu(at(FRIDAY, '21:00'))).toMatchObject({ ...expected, applied: false });
    const open = at(MONDAY, '09:00');
    // The scheduled 09:00 news for this seed concerns SOAR, leaving GU's +50bp isolated.
    await advanceStocks(db, 'snack-rounding-2026', open.getTime());
    const tick = await db.prepare("SELECT price FROM stock_ticks WHERE ticker = 'GEUU' AND at = ?").bind(open.getTime()).first('price');
    expect.soft(tick).toBe(503);
    expect(await gu(open)).toMatchObject({ ...expected, applied: true });
  });

  it('opens on market holidays, rests on weekends, combines closures and catches up before the next market tick', async () => {
    await db.prepare("INSERT INTO market_holidays VALUES (?, '임시 휴장', 'admin', ?)").bind(MONDAY, at(EVE, '09:00').toISOString()).run();
    await db.prepare('UPDATE stock_state SET last_tick_at = ?').bind(at(EVE, '18:00').getTime()).run();
    await play(EVE);
    await play(FRIDAY);
    const fri = await read(at(FRIDAY, '21:00'));
    const gu = fri.history[0].market.find(q => q.ticker === 'GEUU');
    expect(gu).toMatchObject({ applyDate: '2026-12-29', applied: false, totalBp: 200, effectBp: 100, basePrice: 500, openPrice: 510 });
    for (const day of ['2026-12-26', '2026-12-27']) {
      await advanceSnack(db, at(day, '00:00'));
      await expect(order(day, 'min', hands[0])).rejects.toMatchObject({ code: 'SNACK_CLOSED' });
      expect(await read(at(day, '21:00'))).toMatchObject({
        summary: { status: 'rest', nextOpenAt: at(MONDAY, '00:00').toISOString() }, menus: [], history: fri.history,
      });
    }
    expect(await count('snack_rounds')).toBe(2);
    expect(await count('stock_events')).toBe(8);
    await play(MONDAY);
    const open = at('2026-12-29', '09:00');
    // No Monday night cron and no app visits: the market itself has to settle.
    const market = () => advanceStocks(db, 'snack-test-seed-12345', open.getTime());
    await market();
    await market();
    const page = await read(open);
    expect(page.history.map(r => r.roundDate)).toEqual([MONDAY, FRIDAY, EVE]);
    const real = await db.prepare("SELECT price FROM stock_ticks WHERE ticker = 'GEUU' AND at = ?").bind(open.getTime()).first('price');
    for (const round of page.history) expect(round.market.find(q => q.ticker === 'GEUU')).toMatchObject({
      applied: true, totalBp: 300, effectBp: 100, applyDate: '2026-12-29', basePrice: 500, openPrice: real,
    });
    const articles = (await db.prepare("SELECT publish_at, headline, body FROM stock_news WHERE event_id GLOB 'snack:*'").all()).results;
    expect(articles).toHaveLength(12);
    expect(articles.every(row => row.publish_at === open.getTime())).toBe(true);
    expect(JSON.stringify(articles)).not.toMatch(/min|siwon|yeseo|넷째/);
  });

  it('counts only actual submissions and does not invent a price during delisting', async () => {
    await db.prepare("UPDATE stock_state SET status = 'delisted', relist_on = '2027-01-20', last_tick_at = ? WHERE ticker = 'GEUU'")
      .bind(at(EVE, '18:00').getTime()).run();
    await advanceSnack(db, at(FRIDAY, '00:00'));
    await db.prepare('UPDATE snack_rounds SET menus_json = ?').bind(JSON.stringify(menus)).run();
    for (const i of [0, 1, 3]) await order(FRIDAY, users[i], hands[i]);
    const page = await read(at(FRIDAY, '21:00'));
    expect(page.history[0].orders).toHaveLength(3);
    expect(page.history[0].market.find(q => q.ticker === 'GEUU')).toMatchObject({
      effectBp: 67, applyDate: MONDAY, applied: false, basePrice: null, openPrice: null,
    });
    const open = at(MONDAY, '09:00');
    await advanceStocks(db, 'snack-test-seed-12345', open.getTime());
    const after = (await read(open)).history[0].market.find(q => q.ticker === 'GEUU');
    expect(after).toMatchObject({ basePrice: null, openPrice: null });
    expect(await db.prepare("SELECT 1 FROM stock_news WHERE event_id LIKE 'snack:%:GEUU'").first()).toBeNull();
  });

  it('keeps a full tie in the last three delivered rounds without awarding points', async () => {
    for (const day of ['2026-12-21', '2026-12-22', '2026-12-23', EVE]) {
      await order(day, 'min', hands[0]);
      await order(day, 'siwon', hands[0]);
      await advanceSnack(db, at(day, '21:00'));
    }
    const page = await read(at(EVE, '21:00'));
    expect(page.history.map(item => item.roundDate)).toEqual([EVE, '2026-12-23', '2026-12-22']);
    expect(page.history[0].market.every(q => q.effectBp === 0 && q.headline.includes('취소'))).toBe(true);
    expect(await count('ledger')).toBe(0);
  });
});
