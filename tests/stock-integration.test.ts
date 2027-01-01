import { setSettings } from './console-settings';
import { setLiveRows } from '../shared/live';
import { settleDeferred } from './settle-deferred';
import { readFile, readdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import type { Miniflare } from 'miniflare';
import { createLocalD1 } from '../scripts/local-d1.mjs';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { hashPassword } from '../worker/crypto';
import { kstTimestamp } from '../shared/market-calendar';
import { stockInfo } from '../shared/stocks';
import { advanceStocks, commuteBaseline, readStockDetail, readStockMarket, runStockCron } from '../worker/stocks';
import { syncAchievements } from '../worker/achievements';
import { writeCloseNews } from '../worker/stock-ai';
import { marketVersion, type StockRow } from '../shared/stock-market';
import { applyEffect } from '../shared/stock-engine';
import type { AdminState } from '../shared/admin';
import type { AchievementsResponse } from '../shared/achievements';
import { STOCK_ORDER_UNFILLED_CODES, type StockDetailView, type StockMarketView, type StockNewsPage, type StockTradeResponse, type StockUnchanged } from '../shared/stock-types';

const ORIGIN = 'http://localhost';
const PASSWORD = 'test-only-password-42!';
const SECRET = 'test-only-stock-seed-secret-2026';
const USERS = ['min', 'siwon', 'yeseo', 'soeun', 'admin'] as const;
type Database = Awaited<ReturnType<Miniflare['getD1Database']>>;
const kst = (date: string, time: string) => kstTimestamp(date, time);

let migration = '';
let passwordHash = '';
const scripts = new Map<number, string>();
const instances: Miniflare[] = [];
const persisted: string[] = [];

/** Freeze JavaScript and the SQL clock in the compiled test bundle only. */
async function workerAt(timestamp: number): Promise<string> {
  const cached = scripts.get(timestamp);
  if (cached) return cached;
  const result = await build({
    entryPoints: [fileURLToPath(new URL('../worker/index.ts', import.meta.url))], bundle: true, format: 'esm', platform: 'browser', write: false,
    define: { Date: 'TestDate' },
    banner: { js: `class TestDate extends Date { constructor(...args) { super(...(args.length ? args : [${timestamp}])); } static now() { return ${timestamp}; } }` },
  });
  const script = settleDeferred(result.outputFiles[0]!.text.replaceAll("unixepoch('now') * 1000", String(timestamp)));
  scripts.set(timestamp, script);
  return script;
}
async function applyMigration(db: Database, sql: string) {
  let statement = '';
  for (const sourceLine of sql.split('\n')) {
    const line = sourceLine.trim();
    if (!line || line.startsWith('--')) continue;
    statement += `${line}\n`;
    const trigger = /^CREATE TRIGGER\b/i.test(statement);
    if (line.endsWith(';') && (!trigger || /\bEND;$/i.test(line))) { await db.prepare(statement).run(); statement = ''; }
  }
}

/** One shared D1 database, served by Workers frozen at different instants. */
class Market {
  constructor(readonly persist: string) {}
  db!: Database;
  cookies = new Map<string, string>();
  workers = new Map<number, Miniflare>();
  static async create(lastTickAt: number) {
    const market = new Market(`.test-build/stock-${crypto.randomUUID()}`);
    persisted.push(market.persist);
    const first = await market.at(lastTickAt);
    market.db = await first.getD1Database('DB');
    await applyMigration(market.db, migration);
    for (const username of USERS) {
      await market.db.prepare('INSERT INTO users (id, username, display_name, password_hash, role) VALUES (?, ?, ?, ?, ?)')
        .bind(username, username, username, passwordHash, username === 'admin' ? 'admin' : 'player').run();
    }
    await market.db.prepare("INSERT INTO ledger (id, user_id, currency, amount, reason, reference, created_at) VALUES ('fixture-min', 'min', 'gold', 100000, '테스트 골드', 'fixture:min', '2026-11-01T00:00:00.000Z')").run();
    await market.db.prepare('UPDATE stock_state SET last_tick_at = ?').bind(lastTickAt).run();
    return market;
  }
  async at(timestamp: number) {
    const cached = this.workers.get(timestamp);
    if (cached) return cached;
    const instance = createLocalD1({ script: await workerAt(timestamp), persistence: this.persist, bindings: { STOCK_SEED_SECRET: SECRET } });
    instances.push(instance);
    this.workers.set(timestamp, instance);
    return instance;
  }
  /** What the operators' record holds about one thing, oldest first. */
  async changes(target: string) {
    return (await this.db.prepare('SELECT before_json, after_json FROM admin_changes WHERE target = ? ORDER BY rowid').bind(target).all<{ before_json: string; after_json: string }>())
      .results.map(row => [JSON.parse(row.before_json), JSON.parse(row.after_json)]);
  }
  async request<T>(timestamp: number, username: string, path: string, method = 'GET', body?: unknown): Promise<{ status: number; data: T }> {
    const worker = await this.at(timestamp);
    let cookie = this.cookies.get(username);
    if (!cookie) {
      const login = await worker.dispatchFetch(`${ORIGIN}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', origin: ORIGIN },
        body: JSON.stringify({ username, password: PASSWORD }) });
      expect(login.status).toBe(200);
      cookie = login.headers.get('set-cookie')!.split(';')[0]!;
      this.cookies.set(username, cookie);
    }
    const headers: Record<string, string> = { cookie };
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (method !== 'GET') headers.origin = ORIGIN;
    const response = await worker.dispatchFetch(`${ORIGIN}${path}`, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: response.status, data: await response.json() as T };
  }
  async gold(user: string) {
    return Number(await this.db.prepare('SELECT gold FROM user_balances WHERE user_id = ?').bind(user).first('gold') ?? 0);
  }
  async expectBalanced() {
    const mismatches = await this.db.prepare(`SELECT u.id FROM users u LEFT JOIN user_balances b ON b.user_id = u.id
      LEFT JOIN (SELECT user_id, SUM(amount) gold FROM ledger WHERE currency = 'gold' GROUP BY user_id) g ON g.user_id = u.id
      WHERE COALESCE(b.gold, 0) != COALESCE(g.gold, 0)`).all();
    expect(mismatches.results).toEqual([]);
  }
}

beforeAll(async () => {
  const files = (await readdir(new URL('../migrations/', import.meta.url))).filter(file => file.endsWith('.sql')).sort();
  migration = (await Promise.all(files.map(file => readFile(new URL(`../migrations/${file}`, import.meta.url), 'utf8')))).join('\n');
  passwordHash = await hashPassword(PASSWORD);
}, 60_000);
afterEach(async () => {
  setLiveRows([]);
  await Promise.all(instances.splice(0).map(instance => instance.dispose()));
  await Promise.all(persisted.splice(0).map(path => rm(path, { recursive: true, force: true })));
});

const thursdayOpen = kst('2026-11-05', '09:00');
const yesterdayClose = kst('2026-11-04', '18:00');

describe('stock market API', () => {
  it('catches up missed ticks on read, answers "unchanged" by version, and never shows future or hidden news', async () => {
    const market = await Market.create(yesterdayClose);
    const now = kst('2026-11-05', '10:03');
    const first = await market.request<StockMarketView>(now, 'min', '/api/stock');
    expect(first.status).toBe(200);
    expect(first.data.market).toMatchObject({ open: true, date: '2026-11-05', holiday: null, nextTickAt: new Date(kst('2026-11-05', '10:10')).toISOString() });
    expect(first.data.stocks).toHaveLength(15);
    expect(first.data.stocks.every(stock => stock.status === 'listed' && stock.version === 7)).toBe(true);
    expect(await market.db.prepare('SELECT COUNT(*) AS n FROM stock_ticks').first('n')).toBe(105);
    const again = await market.request<StockUnchanged>(now, 'min', `/api/stock?since=${first.data.version}`);
    expect(again.data).toMatchObject({ unchanged: true, version: first.data.version });
    // Same instant, another reader: no further writes.
    await market.request(now, 'siwon', '/api/stock');
    expect(await market.db.prepare('SELECT COUNT(*) AS n FROM stock_ticks').first('n')).toBe(105);

    await market.db.prepare(`INSERT INTO stock_news (id, ticker, kind, publish_at, headline, body, source, created_at) VALUES
      ('future', 'YEGM', 'news', ?, '미래 기사', '아직 공개되지 않음', 'template', 'x'),
      ('hidden', 'YEGM', 'news', ?, '숨긴 기사', '운영자가 숨김', 'template', 'x')`).bind(now + 60_000, now - 60_000).run();
    await market.db.prepare("UPDATE stock_news SET hidden = 1 WHERE id = 'hidden'").run();
    for (const user of ['min', 'admin']) {
      const list = await market.request<StockMarketView>(now, user, '/api/stock');
      const page = await market.request<StockNewsPage>(now, user, '/api/stock/news');
      const detail = await market.request<StockDetailView>(now, user, '/api/stock/YEGM');
      for (const news of [list.data.news, page.data.news, detail.data.news]) {
        expect(news.map(item => item.id)).not.toContain('future');
        expect(news.map(item => item.id)).not.toContain('hidden');
        expect(news.every(item => Date.parse(item.publishAt) <= now)).toBe(true);
      }
    }
    const detail = await market.request<StockDetailView>(now, 'min', '/api/stock/YKHX');
    expect(detail.data.ticks).toHaveLength(7);
    expect(detail.data.ticks[0]!.at).toBe(thursdayOpen);
    expect(detail.data.stock).toMatchObject({ ticker: 'YKHX', held: 0, halted: false });
    expect((await market.request(now, 'min', '/api/stock/NOPE')).status).toBe(404);
  });

  it('buys and sells at the server price with a 1% fee, replays a request once, and keeps the ledger balanced', async () => {
    const market = await Market.create(yesterdayClose);
    const now = kst('2026-11-05', '10:03');
    const view = (await market.request<StockMarketView>(now, 'min', '/api/stock')).data;
    const ykhx = view.stocks.find(stock => stock.ticker === 'YKHX')!;
    const order = { requestId: 'buy-1', ticker: 'YKHX', side: 'buy', quantity: 10, expectedVersion: ykhx.version };
    const results = await Promise.all([1, 2, 3].map(() => market.request<StockTradeResponse>(now, 'min', '/api/stock/trade', 'POST', order)));
    expect(results.every(result => result.status === 200 || result.status === 409)).toBe(true);
    const fee = Math.max(1, Math.ceil(ykhx.price * 10 / 100));
    expect(await market.gold('min')).toBe(100000 - ykhx.price * 10 - fee);
    const replay = await market.request<StockTradeResponse>(now, 'min', '/api/stock/trade', 'POST', order);
    expect(replay.data).toMatchObject({ replayed: true, trade: { quantity: 10, price: ykhx.price, fee, total: ykhx.price * 10 + fee }, stock: { held: 10, costBasis: ykhx.price * 10 + fee } });
    expect((await market.request(now, 'min', '/api/stock/trade', 'POST', { ...order, quantity: 11 })).status).toBe(409);
    const ledger = await market.db.prepare("SELECT amount, reason, reference FROM ledger WHERE reference LIKE 'stock:%'").all();
    expect(ledger.results).toEqual([{ amount: -(ykhx.price * 10 + fee), reason: '주식 매수 · YK하이커스 10주', reference: 'stock:buy:min:buy-1' }]);

    const sell = await market.request<StockTradeResponse>(now, 'min', '/api/stock/trade', 'POST', { requestId: 'sell-1', ticker: 'YKHX', side: 'sell', quantity: 4, expectedVersion: ykhx.version });
    const sellFee = Math.max(1, Math.ceil(ykhx.price * 4 / 100));
    expect(sell.data).toMatchObject({ replayed: false, trade: { side: 'sell', total: ykhx.price * 4 - sellFee, costBasis: Math.floor((ykhx.price * 10 + fee) * 4 / 10) }, stock: { held: 6 } });
    expect(sell.data.stock.costBasis).toBe(ykhx.price * 10 + fee - Math.floor((ykhx.price * 10 + fee) * 4 / 10));

    const reject = async (body: Record<string, unknown>, user = 'min') => (await market.request<{ error: { code: string } }>(now, user, '/api/stock/trade', 'POST',
      { requestId: crypto.randomUUID(), ticker: 'YKHX', side: 'buy', quantity: 1, expectedVersion: ykhx.version, ...body })).data.error?.code;
    expect(await reject({ side: 'sell', quantity: 7 })).toBe('NOT_ENOUGH_SHARES');
    expect(await reject({ quantity: 495 })).toBe('HOLDING_LIMIT');
    expect(await reject({ quantity: 80 }, 'siwon')).toBe('NOT_ENOUGH_GOLD');
    expect(await reject({ expectedVersion: ykhx.version - 1 })).toBe('PRICE_CHANGED');
    expect(await reject({ quantity: 501 })).toBe('INVALID_QUANTITY');
    expect(await reject({}, 'admin')).toBe('CANNOT_TRADE');
    expect(await market.db.prepare('SELECT COUNT(*) AS n FROM stock_trades').first('n')).toBe(2);
    await market.expectBalanced();

    // After the next tick the old version is stale.
    const later = kst('2026-11-05', '10:11');
    expect((await market.request<{ error: { code: string } }>(later, 'min', '/api/stock/trade', 'POST',
      { requestId: 'late', ticker: 'YKHX', side: 'buy', quantity: 1, expectedVersion: ykhx.version })).data.error.code).toBe('PRICE_CHANGED');
  });

  it('follows the operator: another fee, no trades at all or of one company, and prices that move on', async () => {
    const market = await Market.create(yesterdayClose), now = kst('2026-11-05', '10:03');
    const quote = async (ticker: string) => (await market.request<StockMarketView>(now, 'min', '/api/stock')).data.stocks.find(stock => stock.ticker === ticker)!;
    const trade = (requestId: string, ticker: string, version: number, side = 'buy') => market.request<StockTradeResponse & { error?: { code: string } }>(now, 'min', '/api/stock/trade', 'POST', { requestId, ticker, side, quantity: 7, expectedVersion: version });
    const { price, version } = await quote('YKHX');
    for (const [index, fee] of [0.025, 0, 0.1].entries()) {
      await setSettings(market.db, { 'stock.fee': fee }, `2026-11-0${index + 1}`);
      const before = await market.gold('min'), paid = fee ? Math.max(1, Math.ceil(Math.round(price * 7 * fee * 1e6) / 1e6)) : 0;
      expect((await trade(`fee-${index}`, 'YKHX', version)).data).toMatchObject({ trade: { fee: paid, total: price * 7 + paid } });
      expect(before - await market.gold('min')).toBe(price * 7 + paid);
    }
    await setSettings(market.db, { 'stock.halts.YKHX': true }, '2026-11-04');
    const halted = await quote('YKHX');
    expect(halted.halted).toBe(true);
    expect((await trade('halted', 'YKHX', halted.version, 'sell')).data.error?.code).toBe('TRADING_STOPPED');
    const open = await quote('SOAR');
    expect((await trade('open', 'SOAR', open.version)).status).toBe(200);
    await setSettings(market.db, { 'stock.trading': false, 'stock.halts.YKHX': false }, '2026-11-05');
    expect((await trade('closed', 'SOAR', open.version, 'sell')).data.error?.code).toBe('TRADING_STOPPED');
    expect((await market.request<StockDetailView>(now, 'min', '/api/stock/SOAR')).data.tradeBlock).toContain('거래를 잠시 쉬고');
    const later = await market.request<StockMarketView>(kst('2026-11-05', '11:03'), 'min', '/api/stock');
    expect(later.data.stocks.find(stock => stock.ticker === 'SOAR')!.version).toBeGreaterThan(open.version);
    await market.expectBalanced();
  });

  it('moves the share, the way and as far as the rules of the round say, and nothing while the link is off', async () => {
    const market = await Market.create(yesterdayClose);
    await setSettings(market.db, { 'link.wake.ticker': 'AMAZ', 'link.wake.percent': 5, 'link.wake.better': 'late', 'link.luck.on': false }, '2026-11-05');
    await setSettings(market.db, { 'link.luck.on': true, 'link.wake.ticker': 'MINJ' }, '2026-11-06');
    const revealed = kst('2026-11-05', '10:04') + 30_000;
    for (const [game, date, answer] of [['wake', '2026-11-04', '08:00:00'], ['wake', '2026-11-05', '08:30:00'], ['luck', '2026-11-05', '100']] as const) {
      const at = date === '2026-11-05' ? revealed : kst(date, '08:00');
      await market.db.prepare('INSERT INTO game_rounds (game_id, round_date, answer, revealed_at, updated_at) VALUES (?, ?, ?, ?, ?)').bind(game, date, answer, at, at).run();
    }
    const events = async () => (await market.db.prepare("SELECT id, ticker, effect_bp FROM stock_events WHERE kind = 'game' ORDER BY id").all()).results;
    const view = await market.request<StockMarketView>(kst('2026-11-05', '10:05'), 'siwon', '/api/stock');
    // The day before keeps its own share; fewer than three answers mean "usual" is 8시.
    const moved = [{ id: 'game:wake:2026-11-04', ticker: 'MINJ', effect_bp: 0 }, { id: 'game:wake:2026-11-05', ticker: 'AMAZ', effect_bp: 500 }];
    expect(await events()).toEqual(moved);
    expect(view.data.news.find(item => item.ticker === 'AMAZ' && item.kind === 'game')!.headline).toContain(stockInfo('AMAZ')!.name);
    // Switched on again the day after: the old luck result still moves nothing.
    await market.request(kst('2026-11-06', '10:05'), 'siwon', '/api/stock');
    expect(await events()).toEqual(moved);
  });

  it('counts a limit day by the daily limit of that day', async () => {
    const market = await Market.create(kst('2026-11-18', '18:00')), db = market.db as unknown as D1Database;
    await setSettings(market.db, { 'stock.dailyLimit': 0.1 }, '2026-11-18');
    await db.batch([
      db.prepare("INSERT INTO stock_daily (ticker, date, open, high, low, close, prev_close) VALUES ('MDRG','2026-11-17',1000,1100,900,1000,1000), ('YEDO','2026-11-18',1000,1100,900,1000,1000)"),
      ...[['min', 'MDRG', '2026-11-17'], ['siwon', 'YEDO', '2026-11-18']].map(([owner, ticker, date]) => db.prepare(`INSERT INTO stock_trades (id,user_id,request_id,ticker,side,quantity,price,fee,total,cost_basis,date,created_at)
        VALUES (?1,?1,?1,?2,'buy',1,1000,10,1010,1010,?3,?3 || 'T00:00:01Z')`).bind(owner, ticker, date)),
    ]);
    const limits = async (owner: string) => (await syncAchievements(db, owner, new Date(kst('2026-11-18', '18:01')), [], ['stock-market'])).map(item => item.key).filter(key => key.startsWith('stock_limit_')).sort();
    expect(await limits('min')).toEqual([]);
    expect(await limits('siwon')).toEqual(['stock_limit_down', 'stock_limit_up']);
  });

  it('answers every retry of a filled order with its one trade, whatever the market has become since', async () => {
    const market = await Market.create(yesterdayClose);
    const now = kst('2026-11-05', '10:03');
    const ykhx = (await market.request<StockMarketView>(now, 'min', '/api/stock')).data.stocks.find(stock => stock.ticker === 'YKHX')!;
    const order = { requestId: 'lost-answer', ticker: 'YKHX', side: 'buy', quantity: 10, expectedVersion: ykhx.version, expectedUserId: 'min' };
    // Twins of one request (a retry racing its original): one trade, and neither is told "not filled".
    const twins = await Promise.all([1, 2, 3, 4].map(() => market.request<StockTradeResponse>(now, 'min', '/api/stock/trade', 'POST', order)));
    expect(twins.map(twin => twin.status)).toEqual([200, 200, 200, 200]);
    expect(twins.filter(twin => !twin.data.replayed)).toHaveLength(1);
    expect(new Set(twins.map(twin => twin.data.trade.id)).size).toBe(1);
    // The id belongs to that order: other input is refused, and another player's same id is their own order.
    const other = await market.request<{ error: { code: string } }>(now, 'min', '/api/stock/trade', 'POST', { ...order, side: 'sell' });
    expect([other.status, other.data.error.code]).toEqual([409, 'REQUEST_CONFLICT']);
    const siwon = await market.request<{ error: { code: string } }>(now, 'siwon', '/api/stock/trade', 'POST', { ...order, expectedUserId: 'siwon', quantity: 80 });
    expect([siwon.status, siwon.data.error.code]).toEqual([409, 'NOT_ENOUGH_GOLD']);
    // The same order after the price moved, after the close and on the next day: still its receipt.
    for (const later of [kst('2026-11-05', '10:11'), kst('2026-11-05', '18:30'), kst('2026-11-06', '09:20')]) {
      const retry = await market.request<StockTradeResponse>(later, 'min', '/api/stock/trade', 'POST', order);
      expect(retry.status, String(later)).toBe(200);
      expect(retry.data).toMatchObject({ replayed: true, trade: { id: twins[0]!.data.trade.id, requestId: 'lost-answer', quantity: 10, price: ykhx.price } });
    }
    expect((await market.db.prepare("SELECT COUNT(*) AS n FROM stock_trades WHERE user_id = 'min'").first('n'))).toBe(1);
    expect((await market.db.prepare("SELECT COUNT(*) AS n FROM ledger WHERE reference LIKE 'stock:%'").first('n'))).toBe(1);
    expect(await market.db.prepare("SELECT quantity FROM stock_holdings WHERE user_id = 'min' AND ticker = 'YKHX'").first('quantity')).toBe(10);
    await market.expectBalanced();
  });

  it('never fills a saved order for another account, and only refuses with a confirmed-unfilled code once no trade is stored', async () => {
    const market = await Market.create(yesterdayClose);
    const now = kst('2026-11-05', '10:03');
    const ykhx = (await market.request<StockMarketView>(now, 'min', '/api/stock')).data.stocks.find(stock => stock.ticker === 'YKHX')!;
    const order = { requestId: 'mins-order', ticker: 'YKHX', side: 'buy', quantity: 1, expectedVersion: ykhx.version, expectedUserId: 'min' };
    // min's browser is now signed in as siwon: the saved order must not become siwon's.
    await market.db.prepare("INSERT INTO ledger (id, user_id, currency, amount, reason, reference, created_at) VALUES ('fixture-siwon', 'siwon', 'gold', 100000, '테스트 골드', 'fixture:siwon', '2026-11-01T00:00:00.000Z')").run();
    const switched = await market.request<{ error: { code: string } }>(now, 'siwon', '/api/stock/trade', 'POST', order);
    expect([switched.status, switched.data.error.code]).toEqual([409, 'ACCOUNT_CHANGED']);
    expect(STOCK_ORDER_UNFILLED_CODES).not.toContain('ACCOUNT_CHANGED');
    expect(await market.db.prepare('SELECT COUNT(*) AS n FROM stock_trades').first('n')).toBe(0);
    expect(await market.gold('siwon')).toBe(100000);

    // Each refusal below leaves no trade under its id, and its code tells the browser so.
    const refused = async (timestamp: number, user: string, body: Record<string, unknown>) => {
      const requestId = crypto.randomUUID();
      const response = await market.request<{ error: { code: string } }>(timestamp, user, '/api/stock/trade', 'POST',
        { requestId, ticker: 'YKHX', side: 'buy', quantity: 1, expectedVersion: ykhx.version, expectedUserId: user, ...body });
      expect(response.status, JSON.stringify(response.data)).toBeGreaterThanOrEqual(400);
      expect(await market.db.prepare('SELECT COUNT(*) AS n FROM stock_trades WHERE request_id = ?').bind(requestId).first('n')).toBe(0);
      return response.data.error.code;
    };
    const codes = [
      await refused(now, 'min', { expectedVersion: ykhx.version + 1 }),
      await refused(now, 'min', { side: 'sell' }),
      await refused(now, 'min', { quantity: 80 }),
      await refused(now, 'siwon', { ticker: 'SIWN' }),
      await refused(now, 'min', { ticker: 'NOPE' }),
      await refused(now, 'min', { side: 'hold' }),
      await refused(now, 'min', { quantity: 0 }),
      await refused(now, 'min', { expectedVersion: -1 }),
    ];
    expect(codes).toEqual(['PRICE_CHANGED', 'NOT_ENOUGH_SHARES', 'NOT_ENOUGH_GOLD', 'AUTHOR_LOCKED', 'UNKNOWN_STOCK', 'INVALID_SIDE', 'INVALID_QUANTITY', 'INVALID_VERSION']);
    // The order itself, sent by its owner, still fills exactly once.
    expect((await market.request<StockTradeResponse>(now, 'min', '/api/stock/trade', 'POST', order)).data).toMatchObject({ replayed: false, stock: { held: 1 } });
    expect((await market.request<StockTradeResponse>(now, 'min', '/api/stock/trade', 'POST', order)).data).toMatchObject({ replayed: true, stock: { held: 1 } });
    codes.push(await refused(kst('2026-11-05', '18:30'), 'min', {}));
    expect(codes[codes.length - 1]).toBe('MARKET_CLOSED');
    for (const code of codes) expect(STOCK_ORDER_UNFILLED_CODES, code).toContain(code);
  });

  it('rejects trades outside market hours, on weekends and on administrator holidays', async () => {
    const market = await Market.create(yesterdayClose);
    const trade = async (timestamp: number) => {
      const view = (await market.request<StockMarketView>(timestamp, 'min', '/api/stock')).data;
      const version = view.stocks.find(stock => stock.ticker === 'MDRG')!.version;
      return (await market.request<{ error: { code: string; message: string } }>(timestamp, 'min', '/api/stock/trade', 'POST',
        { requestId: crypto.randomUUID(), ticker: 'MDRG', side: 'buy', quantity: 1, expectedVersion: version })).data.error;
    };
    expect((await trade(kst('2026-11-05', '08:30'))).code).toBe('MARKET_CLOSED');
    expect((await trade(kst('2026-11-05', '18:00'))).code).toBe('MARKET_CLOSED');
    const added = await market.request<AdminState>(kst('2026-11-05', '19:00'), 'admin', '/api/admin/market-holidays', 'POST', { date: '2026-11-06', reason: '임시 휴장' });
    expect(added.data.marketHolidays).toEqual([{ date: '2026-11-06', reason: '임시 휴장' }]);
    expect((await trade(kst('2026-11-07', '12:00'))).code).toBe('MARKET_CLOSED');
    const closed = await trade(kst('2026-11-06', '11:00'));
    expect(closed).toMatchObject({ code: 'MARKET_CLOSED', message: '오늘은 임시 휴장 휴장이에요.' });
    // No ticks on the holiday.
    expect(await market.db.prepare('SELECT COUNT(*) AS n FROM stock_ticks WHERE at >= ?').bind(kst('2026-11-06', '00:00')).first('n')).toBe(0);
    // Today after the open cannot change; players cannot use the admin API.
    expect((await market.request<{ error: { code: string } }>(kst('2026-11-09', '09:30'), 'admin', '/api/admin/market-holidays', 'POST', { date: '2026-11-09', reason: '늦음' })).data.error.code).toBe('MARKET_ALREADY_OPENED');
    expect((await market.request(kst('2026-11-05', '19:00'), 'min', '/api/admin/market-holidays', 'POST', { date: '2026-11-10', reason: '선거' })).status).toBe(403);
    await market.request(kst('2026-11-05', '19:00'), 'admin', '/api/admin/market-holidays', 'POST', { date: '2026-11-10', reason: '선거' });
    const removed = await market.request<AdminState>(kst('2026-11-05', '19:00'), 'admin', '/api/admin/market-holidays/2026-11-10', 'DELETE');
    expect(removed.data.marketHolidays.map(item => item.date)).toEqual(['2026-11-06']);
    // What was done is on the operators' record; what was refused is not.
    expect(await market.changes('market-holiday')).toEqual([[{}, { date: '2026-11-06', reason: '임시 휴장' }], [{}, { date: '2026-11-10', reason: '선거' }], [{ date: '2026-11-10', reason: '선거' }, {}]]);
  });

  it('delists after a warned close, zeroes holdings with a history row and no gold, then relists', async () => {
    const market = await Market.create(kst('2026-11-05', '17:50'));
    await market.db.prepare(`UPDATE stock_state SET price = 200, prev_close = 200, day_open = 200, day_high = 200, day_low = 200,
      status = 'warning', warning_since = '2026-11-04' WHERE ticker = 'EEVA'`).run();
    await market.db.prepare("INSERT INTO stock_holdings (user_id, ticker, quantity, cost_basis) VALUES ('min', 'EEVA', 12, 6000)").run();
    const goldBefore = await market.gold('min');
    const view = await market.request<StockMarketView>(kst('2026-11-05', '18:00') + 30_000, 'min', '/api/stock');
    expect(view.data.stocks.find(stock => stock.ticker === 'EEVA')).toMatchObject({ status: 'delisted', delistedOn: '2026-11-05', relistOn: '2026-11-19', held: 0 });
    expect(view.data.news[0]).toMatchObject({ headline: '[공시] 에바참치, 상장폐지', kind: 'disclosure' });
    const trades = await market.db.prepare("SELECT user_id, side, quantity, total, cost_basis, request_id FROM stock_trades WHERE ticker = 'EEVA'").all();
    expect(trades.results).toEqual([{ user_id: 'min', side: 'delist', quantity: 12, total: 0, cost_basis: 6000, request_id: 'delist:EEVA:2026-11-05' }]);
    expect(await market.gold('min')).toBe(goldBefore);
    expect(await market.db.prepare('SELECT close FROM stock_daily WHERE ticker = ? AND date = ?').bind('EEVA', '2026-11-05').first('close')).toBeLessThan(400);
    // The relisting day's open: back at the listing price (sessions last a week).
    market.cookies.clear();
    await market.db.prepare("UPDATE stock_state SET last_tick_at = ?").bind(kst('2026-11-18', '18:00')).run();
    const relisted = await market.request<StockMarketView>(kst('2026-11-19', '09:00') + 5_000, 'min', '/api/stock');
    expect(relisted.status, JSON.stringify(relisted.data)).toBe(200);
    expect(relisted.data.stocks.find(stock => stock.ticker === 'EEVA')).toMatchObject({ status: 'listed', price: 500, prevClose: 500 });
    await advanceStocks(market.db as unknown as D1Database, SECRET, kst('2026-11-19', '18:00'));
    expect(await market.db.prepare("SELECT date, prev_close FROM stock_daily WHERE ticker = 'EEVA' ORDER BY date").all().then(rows => rows.results))
      .toEqual([{ date: '2026-11-05', prev_close: 200 }, { date: '2026-11-19', prev_close: 500 }]);
    await market.expectBalanced();
  });

  it('bounds the market read: a few queries, and only reads once the tick is written', async () => {
    const market = await Market.create(yesterdayClose);
    const now = kst('2026-11-05', '09:00') + 1000;
    let statements = 0;
    const counted = new Proxy(market.db, { get(target, key) {
      const value = Reflect.get(target, key);
      if (key === 'prepare') return (sql: string) => { statements++; return target.prepare(sql.replaceAll("unixepoch('now') * 1000", String(now))); };
      return typeof value === 'function' ? value.bind(target) : value;
    } }) as unknown as D1Database;
    await readStockMarket(counted, SECRET, { id: 'min', role: 'player', username: 'min' }, now);
    expect(statements).toBeLessThanOrEqual(12);
    statements = 0;
    const view = await readStockMarket(counted, SECRET, { id: 'min', role: 'player', username: 'min' }, now) as StockMarketView;
    expect(statements).toBe(8); // state + holidays + new game results + pending events, then holdings + news + gold + closing
    statements = 0;
    expect(await readStockMarket(counted, SECRET, { id: 'min', role: 'player', username: 'min' }, now, view.version)).toMatchObject({ unchanged: true });
    // "Unchanged" now also vouches for the news, the gold and the holdings, so the
    // same four shown-row statements run; the answer is still the short one.
    expect(statements).toBe(8);
  });

  it('never answers "unchanged" for a market read whose news, gold or holdings changed while prices stood still', async () => {
    const market = await Market.create(kst('2026-11-05', '17:50'));
    const user = { id: 'min', role: 'player' as const, username: 'min' };
    // The close tick ran; the 18:00 Cron has not written the closing article yet.
    const closed = kst('2026-11-05', '18:00') + 5_000;
    const first = (await market.request<StockMarketView>(closed, 'min', '/api/stock')).data;
    expect(first.market.open).toBe(false);
    expect(first.closing).toEqual({ summary: null, comment: null, weekly: null });
    // Which day the prices are from does not wait for the article.
    expect(first.pricesAt).toBe('2026-11-05T09:00:00.000Z');
    const poll = async (timestamp: number, since: string, username = 'min') =>
      (await market.request<StockMarketView & Partial<StockUnchanged>>(timestamp, username, `/api/stock?since=${encodeURIComponent(since)}`)).data;
    expect(await poll(closed, first.version)).toMatchObject({ unchanged: true, version: first.version });

    // The article is stored a little later: same prices, same tick.
    const rows = (await market.db.prepare('SELECT ticker, price, prev_close AS prevClose, day_open AS dayOpen, status, last_tick_at AS lastTickAt, version FROM stock_state ORDER BY rowid').all<StockRow>()).results;
    await writeCloseNews(market.db as unknown as D1Database, {}, '2026-11-05', rows, closed + 20_000);
    const later = closed + 30_000;
    const withArticle = await poll(later, first.version);
    expect(withArticle.unchanged).toBeUndefined();
    expect(withArticle.closing!.summary).toMatchObject({ id: 'close:2026-11-05', kind: 'close' });
    expect(withArticle.stocks.map(stock => [stock.ticker, stock.price, stock.version])).toEqual(first.stocks.map(stock => [stock.ticker, stock.price, stock.version]));
    // The price part of the version did not move; only the content stamp did.
    expect(withArticle.version.split('.').slice(0, 2)).toEqual(first.version.split('.').slice(0, 2));
    expect(withArticle.version).not.toBe(first.version);
    expect(withArticle.version.startsWith(`${marketVersion(rows)}.`)).toBe(true);
    expect(await poll(later, withArticle.version)).toMatchObject({ unchanged: true, version: withArticle.version });

    // The administrator hides the article, then shows it again.
    expect((await market.request(later, 'admin', '/api/admin/stock/news/close%3A2026-11-05', 'PUT', { hidden: true })).status).toBe(200);
    const hidden = await poll(later, withArticle.version);
    expect(hidden.unchanged).toBeUndefined();
    expect(hidden.closing!.summary).toBeNull();
    expect(await poll(later, hidden.version)).toMatchObject({ unchanged: true });
    expect((await market.request(later, 'admin', '/api/admin/stock/news/close%3A2026-11-05', 'PUT', { hidden: false })).status).toBe(200);
    const shown = await poll(later, hidden.version);
    expect(shown.closing!.summary).toMatchObject({ id: 'close:2026-11-05' });
    expect(shown.version).toBe(withArticle.version);

    // A public article with no price effect (a whale), the player's gold, and their holdings.
    await market.db.prepare("INSERT INTO stock_news (id, ticker, kind, publish_at, headline, body, source, created_at) VALUES ('whale:test', 'YKHX', 'whale', ?, '익명의 큰손, YK하이커스 100주 매수', '본문', 'template', 'x')").bind(closed).run();
    const whale = await poll(later, shown.version);
    expect(whale.news[0]).toMatchObject({ id: 'whale:test' });
    await market.db.prepare("INSERT INTO ledger (id, user_id, currency, amount, reason, reference, created_at) VALUES ('gift', 'min', 'gold', 77, '선물', 'fixture:gift', '2026-11-05T09:00:00.000Z')").run();
    const richer = await poll(later, whale.version);
    expect(richer.gold).toBe(whale.gold + 77);
    await market.db.prepare("INSERT INTO stock_holdings (user_id, ticker, quantity, cost_basis) VALUES ('min', 'YKHX', 3, 4500)").run();
    const holding = await poll(later, richer.version);
    expect(holding.stocks.find(stock => stock.ticker === 'YKHX')).toMatchObject({ held: 3, costBasis: 4500 });
    // Another player's private comment or holdings are not this player's change.
    await market.db.prepare("INSERT INTO stock_holdings (user_id, ticker, quantity, cost_basis) VALUES ('siwon', 'YKHX', 1, 1500)").run();
    expect(await poll(later, holding.version)).toMatchObject({ unchanged: true });
    // A version from before the content stamp (prices only) is never "unchanged".
    expect((await poll(later, marketVersion(rows))).unchanged).toBeUndefined();

    // The cost of a quiet poll does not grow with the news history: 3,000 older articles change nothing.
    const measure = async (since?: string) => {
      let rowsRead = 0;
      const metered = new Proxy(market.db, { get(target, key) {
        const value = Reflect.get(target, key);
        if (key === 'prepare') return (sql: string) => target.prepare(sql.replaceAll("unixepoch('now') * 1000", String(later)));
        if (key === 'batch') return async (statements: never[]) => {
          const results = await target.batch(statements);
          for (const result of results) rowsRead += result.meta.rows_read ?? 0;
          return results;
        };
        return typeof value === 'function' ? value.bind(target) : value;
      } }) as unknown as D1Database;
      const answer = await readStockMarket(metered, SECRET, user, later, since);
      return { rowsRead, version: answer.version, unchanged: 'unchanged' in answer };
    };
    // Enough recent articles to fill the list, so older ones can never enter it.
    await market.db.prepare(`INSERT INTO stock_news (id, ticker, kind, publish_at, headline, body, source, created_at)
      SELECT 'recent:' || value, 'YEGM', 'news', ? - 60000 - value, '오늘 기사', '본문', 'template', 'x' FROM json_each('[1,2,3,4,5,6]')`).bind(closed).run();
    const current = await measure();
    const quiet = await measure(current.version);
    expect(quiet.unchanged).toBe(true);
    for (let offset = 0; offset < 3000; offset += 500) {
      await market.db.prepare(`INSERT INTO stock_news (id, ticker, kind, publish_at, headline, body, source, created_at)
        SELECT 'old:' || value, 'YEGM', 'news', ? - 86400000 - value, '지난 기사', '본문', 'template', 'x' FROM json_each(?)`)
        .bind(closed, JSON.stringify(Array.from({ length: 500 }, (_, index) => offset + index))).run();
    }
    const afterHistory = await measure(current.version);
    expect(afterHistory.unchanged).toBe(true);
    expect(afterHistory.rowsRead).toBe(quiet.rowsRead);
    console.info(`Stock market poll D1 rows_read: full ${current.rowsRead}, unchanged ${quiet.rowsRead}, unchanged after 3,000 older articles ${afterHistory.rowsRead}`);
    expect(quiet.rowsRead).toBeLessThanOrEqual(80);
  });

  it('turns a result published in market hours into an immediate move with a news item, once', async () => {
    const market = await Market.create(yesterdayClose);
    for (const [date, answer] of [['2026-11-02', '08:00:00'], ['2026-11-03', '08:10:00'], ['2026-11-04', '07:50:00']]) {
      await market.db.prepare('INSERT INTO game_rounds (game_id, round_date, answer, revealed_at, updated_at) VALUES (?, ?, ?, ?, ?)')
        .bind('wake', date, answer, kst(date, '08:00'), kst(date, '08:00')).run();
    }
    const tenAm = await market.request<StockMarketView>(kst('2026-11-05', '10:00') + 1000, 'siwon', '/api/stock');
    const before = tenAm.data.stocks.find(stock => stock.ticker === 'MINJ')!;
    const revealed = kst('2026-11-05', '10:04') + 30_000;
    await market.db.prepare('INSERT INTO game_rounds (game_id, round_date, answer, revealed_at, updated_at) VALUES (?, ?, ?, ?, ?)')
      .bind('wake', '2026-11-05', '07:30:00', revealed, revealed).run();
    const now = kst('2026-11-05', '10:05');
    const view = await market.request<StockMarketView>(now, 'siwon', '/api/stock');
    const after = view.data.stocks.find(stock => stock.ticker === 'MINJ')!;
    expect(after.price).toBe(applyEffect(before.price, before.prevClose, 0.08));
    expect(after.version).toBe(before.version + 1);
    expect(view.data.news[0]).toMatchObject({ kind: 'game', ticker: 'MINJ', effectBp: 800, publishAt: new Date(revealed).toISOString(),
      headline: '[속보] min님 07시 30분 기상, MJ일렉트로닉스 들썩' });
    expect(await market.db.prepare("SELECT applied_at FROM stock_events WHERE id = 'game:wake:2026-11-05'").first('applied_at')).toBe(revealed);
    // The three history rounds (within the 4-day lookback) were applied at the 10:00 read.
    expect(await market.db.prepare('SELECT COUNT(*) AS n FROM stock_events WHERE applied_at IS NOT NULL').first('n')).toBe(4);
    await market.request(now + 1000, 'siwon', '/api/stock');
    expect(await market.db.prepare('SELECT COUNT(*) AS n FROM stock_events').first('n')).toBe(4);
    expect(await market.db.prepare("SELECT COUNT(*) AS n FROM stock_news WHERE kind = 'game'").first('n')).toBe(4);
  });

  it('finds recently published game results by date, however many older rounds exist, settled ones included', async () => {
    const market = await Market.create(yesterdayClose);
    const now = kst('2026-11-05', '10:05');
    // Three recent rounds inside the look-back: two already settled, one not; one of them already has its event.
    for (const [game, date, answer, settled] of [['wake', '2026-11-04', '07:50:00', 1], ['offwork', '2026-11-04', '17:40:00', 0], ['luck', '2026-11-03', '90', 1]] as const) {
      await market.db.prepare('INSERT INTO game_rounds (game_id, round_date, answer, revealed_at, settled_at, updated_at) VALUES (?, ?, ?, ?, ?, 0)')
        .bind(game, date, answer, kst(date, '19:00'), settled ? kst(date, '19:01') : null).run();
    }
    const ROUNDS_SQL = `SELECT r.game_id, r.round_date, r.answer, COALESCE(r.revealed_at, r.reveal_at) AS published_at FROM game_rounds r
      WHERE r.answer IS NOT NULL AND r.leave_at IS NULL AND (r.revealed_at IS NOT NULL OR r.reveal_at <= ?) AND r.round_date >= ?
        AND NOT EXISTS (SELECT 1 FROM stock_events e WHERE e.id = 'game:' || r.game_id || ':' || r.round_date)`;
    const lookback = '2026-11-01';
    const plan = async () => (await market.db.prepare(`EXPLAIN QUERY PLAN ${ROUNDS_SQL}`).bind(now, lookback).all<{ detail: string }>()).results.map(row => row.detail).join(' | ');
    const rowsRead = async () => (await market.db.prepare(ROUNDS_SQL).bind(now, lookback).all()).meta.rows_read;
    expect(await plan()).toContain('game_rounds_answered_date_idx');
    const recent = (await market.db.prepare(ROUNDS_SQL).bind(now, lookback).all<{ game_id: string; round_date: string }>()).results;
    expect(recent.map(round => `${round.game_id}:${round.round_date}`).sort()).toEqual(['luck:2026-11-03', 'offwork:2026-11-04', 'wake:2026-11-04']);
    const few = await rowsRead();

    // 10,000 settled rounds from the years before (every one answered and published).
    for (let offset = 0; offset < 3334; offset += 500) {
      await market.db.prepare(`INSERT INTO game_rounds (game_id, round_date, answer, revealed_at, settled_at, updated_at)
        SELECT g.value, date('2026-10-01', '-' || d.value || ' days'), CASE g.value WHEN 'luck' THEN '50' ELSE '08:00:00' END, 1, 2, 0
        FROM json_each('["wake","offwork","luck"]') g, json_each(?) d`)
        .bind(JSON.stringify(Array.from({ length: Math.min(500, 3334 - offset) }, (_, index) => offset + index))).run();
    }
    expect(await market.db.prepare('SELECT COUNT(*) AS n FROM game_rounds').first('n')).toBe(10_005);
    expect(await plan()).toContain('game_rounds_answered_date_idx');
    const many = await rowsRead();
    // What the same statement costs without the index: every answered round.
    const scan = (await market.db.prepare(ROUNDS_SQL.replace('FROM game_rounds r', 'FROM game_rounds r NOT INDEXED')).bind(now, lookback).all()).meta.rows_read;
    console.info(`Stock game-result lookup D1 rows_read: ${few} with 3 rounds, ${many} with 10,005 rounds (full scan of the same query: ${scan})`);
    expect(many).toBe(few);
    expect(many).toBeLessThanOrEqual(12);
    expect(scan).toBeGreaterThanOrEqual(10_005);

    // The advance itself (as a stock read runs it) creates exactly the recent rounds' events, settled or not, once.
    let lookup = 0;
    const metered = new Proxy(market.db, { get(target, key) {
      const value = Reflect.get(target, key);
      if (key === 'prepare') return (sql: string) => target.prepare(sql.replaceAll("unixepoch('now') * 1000", String(now)));
      if (key === 'batch') return async (statements: never[]) => {
        const results = await target.batch(statements);
        // The first batch of an advance is: state, holidays, new game results, pending events.
        if (results.length === 4 && lookup === 0) lookup = results[2]!.meta.rows_read ?? 0;
        return results;
      };
      return typeof value === 'function' ? value.bind(target) : value;
    } }) as unknown as D1Database;
    await advanceStocks(metered, SECRET, now);
    expect(lookup).toBe(many);
    const events = (await market.db.prepare("SELECT id, ticker FROM stock_events WHERE kind = 'game' ORDER BY id").all()).results;
    expect(events).toEqual([{ id: 'game:luck:2026-11-03', ticker: 'YEDO' }, { id: 'game:offwork:2026-11-04', ticker: 'SIWN' }, { id: 'game:wake:2026-11-04', ticker: 'MINJ' }]);
    await advanceStocks(metered, SECRET, now + 1000);
    expect(await market.db.prepare("SELECT COUNT(*) AS n FROM stock_events WHERE kind = 'game'").first('n')).toBe(3);
    // Nothing from before the look-back became an event.
    expect(await market.db.prepare("SELECT COUNT(*) AS n FROM stock_events WHERE id LIKE 'game:%:2026-10-%' OR id LIKE 'game:%:2025%'").first('n')).toBe(0);
  });

  it('leaves the 18:00 luck result pending until the first trading day opens, even after a repeated Cron', async () => {
    const market = await Market.create(kst('2026-11-06', '17:50'));
    const close = kst('2026-11-06', '18:00'), open = kst('2026-11-09', '09:00');
    await market.db.prepare("INSERT INTO game_rounds (game_id, round_date, answer, reveal_at, updated_at) VALUES ('luck', '2026-11-06', '0', ?, ?)")
      .bind(close, close - 60_000).run();
    const db = market.db as unknown as D1Database;
    const event = () => db.prepare("SELECT apply_at, applied_at, effect_bp FROM stock_events WHERE id = 'game:luck:2026-11-06'").first();
    const news = () => db.prepare("SELECT publish_at FROM stock_news WHERE event_id = 'game:luck:2026-11-06'").all();
    await runStockCron(db, SECRET, {}, close);
    await runStockCron(db, SECRET, {}, close);
    const price = await db.prepare("SELECT close FROM stock_daily WHERE ticker = 'YEDO' AND date = '2026-11-06'").first<number>('close');
    expect(price).toBeGreaterThan(950);
    expect(await event()).toEqual({ apply_at: close, applied_at: null, effect_bp: -3000 });
    expect((await news()).results).toEqual([]);
    await runStockCron(db, SECRET, {}, open - 600_000);
    await runStockCron(db, SECRET, {}, open);
    await runStockCron(db, SECRET, {}, open);
    expect(await event()).toEqual({ apply_at: close, applied_at: open, effect_bp: -3000 });
    expect((await news()).results).toEqual([{ publish_at: open }]);
    const effects = await db.prepare("SELECT SUM(effect_bp) AS bp FROM stock_news WHERE ticker = 'YEDO' AND publish_at = ?").bind(open).first<number>('bp');
    expect(await db.prepare("SELECT prev_close, day_open FROM stock_state WHERE ticker = 'YEDO'").first())
      .toEqual({ prev_close: price, day_open: applyEffect(price!, price!, effects! / 10_000) });
  });

  it('keeps SOAR private before publication, locks both sides of an author order and carries the event over to a leave day', async () => {
    const date = '2026-11-05', next = '2026-11-06';
    const close = kst(date, '18:00'), open = kst(next, '09:00');
    const market = await Market.create(kst(date, '17:40'));
    const db = market.db as unknown as D1Database;
    const detail = async (at: number, user = 'soeun') => (await market.request<StockDetailView>(at, user, '/api/stock/SOAR')).data;
    const events = () => db.prepare("SELECT apply_at, applied_at, effect_bp FROM stock_events WHERE ticker = 'SOAR' AND kind = 'game'").all();
    const before = close - 60_000;
    expect((await detail(before)).tradeBlock).not.toBeNull();
    await db.batch([
      db.prepare("INSERT INTO ledger (id, user_id, currency, amount, reason, reference, created_at) VALUES ('fixture-soeun', 'soeun', 'gold', 5000, '테스트 골드', 'fixture:soeun', '2026-11-01T00:00:00.000Z')"),
      db.prepare(`INSERT INTO game_rounds (game_id, round_date, answer, reveal_at, updated_at) VALUES
        ('commute', '2026-10-26', '08:15:00', 1, 0), ('commute', '2026-10-27', '08:40:00', 1, 0),
        ('commute', '2026-10-28', '08:55:00', 1, 0), ('commute', ?, '08:10:00', ?, 0)`).bind(date, close),
    ]);
    const hidden = await detail(before);
    expect(hidden.tradeBlock).not.toBeNull();
    expect(hidden.news.filter(item => item.kind === 'game')).toEqual([]);
    expect((await detail(before, 'min')).tradeBlock).toBeNull();
    for (const side of ['buy', 'sell']) {
      const order = await market.request<{ error: { code: string } }>(before, 'soeun', '/api/stock/trade', 'POST',
        { requestId: `author-${side}`, ticker: 'SOAR', side, quantity: 1, expectedVersion: hidden.stock.version });
      expect(order.data.error.code).toBe('AUTHOR_LOCKED');
    }
    expect((await events()).results).toEqual([]);
    await advanceStocks(db, SECRET, close);
    expect(await commuteBaseline(db, date, close)).toBe(8 * 3600 + 40 * 60);
    expect((await events()).results).toEqual([{ apply_at: close, applied_at: null, effect_bp: 800 }]);
    await db.prepare("INSERT INTO game_rounds (game_id, round_date, leave_at, updated_at) VALUES ('commute', ?, ?, 0)").bind(next, open - 120_000).run();
    expect((await detail(open - 60_000)).tradeBlock).not.toBeNull();
    const shown = await detail(open + 1000);
    expect(shown.tradeBlock).toBeNull();
    expect(shown.news.find(item => item.kind === 'game')).toMatchObject({
      ticker: 'SOAR', headline: '[속보] soeun님 08시 10분 출근, 소니항공 들썩', effectBp: 800, publishAt: new Date(open).toISOString(),
    });
    const buy = await market.request<StockTradeResponse>(open + 1000, 'soeun', '/api/stock/trade', 'POST',
      { requestId: 'after-lock', ticker: 'SOAR', side: 'buy', quantity: 1, expectedVersion: shown.stock.version });
    expect(buy.status).toBe(200);
    expect((await events()).results).toEqual([{ apply_at: close, applied_at: open, effect_bp: 800 }]);
    await market.expectBalanced();
  });

  it('applies an early commute reveal immediately and creates no new author lock on a holiday or weekend', async () => {
    const date = '2026-12-24';
    const market = await Market.create(kst(date, '10:00'));
    const db = market.db as unknown as D1Database;
    const detail = (at: number) => readStockDetail(db, SECRET, { id: 'soeun', role: 'player', username: 'soeun' }, 'SOAR', at);
    const now = kst(date, '10:04');
    const before = await detail(now);
    expect(before.tradeBlock).not.toBeNull();
    await db.prepare(`INSERT INTO game_rounds (game_id, round_date, answer, reveal_at, revealed_at, updated_at)
      VALUES ('commute', ?, '09:00:00', ?, ?, ?)`).bind(date, kst(date, '18:00'), now, now).run();
    const after = await detail(now + 1000);
    expect(after.tradeBlock).toBeNull();
    expect(after.stock.price).toBe(applyEffect(before.stock.price, before.stock.prevClose, -0.08));
    expect(after.news[0]).toMatchObject({ ticker: 'SOAR', kind: 'game', effectBp: -800, publishAt: new Date(now).toISOString() });
    for (const closed of ['2026-12-25', '2026-12-26']) {
      expect((await detail(kst(closed, '12:00'))).tradeBlock).toBeNull();
    }
  });

  it('applies results published after the close at the next open, and locks the author until then', async () => {
    const market = await Market.create(kst('2026-11-05', '17:50'));
    const published = kst('2026-11-05', '18:40');
    await market.db.prepare("INSERT INTO game_rounds (game_id, round_date, answer, revealed_at, updated_at) VALUES ('offwork', '2026-11-05', '17:00:00', ?, ?)")
      .bind(published, published).run();
    await market.request(kst('2026-11-05', '19:00'), 'siwon', '/api/stock');
    expect(await market.db.prepare("SELECT apply_at, applied_at, effect_bp FROM stock_events WHERE id = 'game:offwork:2026-11-05'").first())
      .toEqual({ apply_at: published, applied_at: null, effect_bp: 1600 });
    const blocked = await market.request<StockDetailView>(kst('2026-11-06', '08:59'), 'siwon', '/api/stock/SIWN');
    expect(blocked.data.tradeBlock).toBe('오늘은 출제자라서 거래할 수 없어요 · 결과 반영 후 거래 가능');
    expect((await market.request<StockDetailView>(kst('2026-11-06', '08:59'), 'min', '/api/stock/SIWN')).data.tradeBlock).toBeNull();
    const open = await market.request<StockDetailView>(kst('2026-11-06', '09:00') + 1000, 'siwon', '/api/stock/SIWN');
    expect(open.data.news.find(item => item.kind === 'game')).toMatchObject({ publishAt: new Date(kst('2026-11-06', '09:00')).toISOString() });
    expect(open.data.stock.dayOpen).toBe(applyEffect(open.data.stock.prevClose, open.data.stock.prevClose, 0.16));
    // Friday's own round is not answered yet: siwon stays locked; the game OFF unlocks.
    expect(open.data.tradeBlock).not.toBeNull();
    const trade = await market.request<{ error: { code: string } }>(kst('2026-11-06', '09:00') + 1000, 'siwon', '/api/stock/trade', 'POST',
      { requestId: 'author', ticker: 'SIWN', side: 'buy', quantity: 1, expectedVersion: open.data.stock.version });
    expect(trade.data.error.code).toBe('AUTHOR_LOCKED');
    await market.db.prepare("INSERT INTO game_switches (game_id, enabled, updated_at, updated_by) VALUES ('offwork', 0, 'x', 'admin')").run();
    const off = await market.request<StockDetailView>(kst('2026-11-06', '09:00') + 1000, 'siwon', '/api/stock/SIWN');
    expect(off.data.tradeBlock).toBeNull();
    await market.expectBalanced();
  });

  it('reports whale trades anonymously, at most once an hour per person and stock, with no price effect', async () => {
    const market = await Market.create(yesterdayClose);
    const now = kst('2026-11-05', '10:03');
    const view = (await market.request<StockMarketView>(now, 'min', '/api/stock')).data;
    const yegm = view.stocks.find(stock => stock.ticker === 'YEGM')!;
    const buy = (requestId: string, quantity: number) => market.request<StockTradeResponse>(now, 'min', '/api/stock/trade', 'POST',
      { requestId, ticker: 'YEGM', side: 'buy', quantity, expectedVersion: yegm.version });
    expect((await buy('small', 10)).status).toBe(200);
    expect((await buy('whale-1', 100)).status).toBe(200);
    expect((await buy('whale-2', 60)).status).toBe(200);
    const whales = (await market.db.prepare("SELECT headline, body, ticker, effect_bp FROM stock_news WHERE kind = 'whale'").all<{ headline: string; body: string; ticker: string; effect_bp: number | null }>()).results;
    expect(whales).toHaveLength(1);
    expect(whales[0]).toMatchObject({ headline: '익명의 큰손, 예굼 100주 매수', ticker: 'YEGM', effect_bp: null });
    expect(`${whales[0]!.headline}${whales[0]!.body}`).not.toMatch(/min|민/);
    const after = (await market.request<StockMarketView>(now, 'siwon', '/api/stock')).data;
    expect(after.stocks.find(stock => stock.ticker === 'YEGM')!.price).toBe(yegm.price);
    expect(after.news[0]).toMatchObject({ kind: 'whale' });
  });

  it('lets the administrator hide published news and switch AI news, never touching future news', async () => {
    const market = await Market.create(yesterdayClose);
    const now = kst('2026-11-05', '10:03');
    await market.request(now, 'min', '/api/stock');
    await market.db.prepare(`INSERT INTO stock_news (id, ticker, kind, publish_at, headline, body, source, created_at)
      VALUES ('future-ai', 'YEGM', 'news', ?, '미래', '아직', 'ai', 'x'), ('news:2026-11-05:9', 'YEGM', 'news', ?, '공개됨', '본문', 'template', 'x')`).bind(now + 3_600_000, now - 60_000).run();
    const admin = await market.request<AdminState>(now, 'admin', '/api/admin');
    expect(admin.status, JSON.stringify(admin.data)).toBe(200);
    expect(admin.data.stock.ai).toMatchObject({ enabled: true, provider: 'openai', keys: { anthropic: false, openai: false }, keyConfigured: false, today: { calls: 0, costMicroUsd: 0 } });
    expect(admin.data.stock.news.map(item => item.id)).not.toContain('future-ai');
    const target = admin.data.stock.news[0]!;
    const hidden = await market.request<AdminState>(now, 'admin', `/api/admin/stock/news/${encodeURIComponent(target.id)}`, 'PUT', { hidden: true });
    expect(hidden.data.stock.news.find(item => item.id === target.id)!.hidden).toBe(true);
    const page = await market.request<StockNewsPage>(now, 'min', '/api/stock/news');
    expect(page.data.news.map(item => item.id)).not.toContain(target.id);
    expect((await market.request(now, 'admin', '/api/admin/stock/news/future-ai', 'PUT', { hidden: true })).status).toBe(404);
    expect((await market.request(now, 'min', `/api/admin/stock/news/${encodeURIComponent(target.id)}`, 'PUT', { hidden: false })).status).toBe(403);
    const off = await market.request<AdminState>(now, 'admin', '/api/admin/stock/ai', 'PUT', { enabled: false });
    expect(off.data.stock.ai.enabled).toBe(false);
    const claude = await market.request<AdminState>(now, 'admin', '/api/admin/stock/ai', 'PUT', { provider: 'anthropic' });
    expect(claude.data.stock.ai).toMatchObject({ enabled: false, provider: 'anthropic' });
    expect((await market.request(now, 'admin', '/api/admin/stock/ai', 'PUT', { provider: 'gemini' })).status).toBe(400);
    // Saying the same again is no change.
    for (const [path, input] of [['stock/ai', { enabled: false }], [`stock/news/${encodeURIComponent(target.id)}`, { hidden: true }]] as const) expect((await market.request(now, 'admin', `/api/admin/${path}`, 'PUT', input)).status).toBe(200);
    expect(await market.changes('stock-ai')).toEqual([[{ enabled: true }, { enabled: false }], [{ provider: 'openai' }, { provider: 'anthropic' }]]);
    expect(await market.changes('stock-news')).toEqual([[{ hidden: false }, { name: target.headline, hidden: true }]]);
  });

  it('unlocks the stock achievements: first buy and sell, realized gain and loss tiers, a delisting and limit moves while holding', async () => {
    const market = await Market.create(yesterdayClose);
    const now = kst('2026-11-05', '10:03');
    const unlocked = async () => (await market.request<AchievementsResponse>(now, 'min', '/api/achievements')).data.progress.map(row => row.key).filter(key => key.startsWith('stock_')).sort();
    expect(await unlocked()).toEqual([]);
    const view = (await market.request<StockMarketView>(now, 'min', '/api/stock')).data;
    const ykhx = view.stocks.find(stock => stock.ticker === 'YKHX')!;
    expect((await market.request(now, 'min', '/api/stock/trade', 'POST', { requestId: 'a-buy', ticker: 'YKHX', side: 'buy', quantity: 2, expectedVersion: ykhx.version })).status).toBe(200);
    expect(await unlocked()).toEqual(['stock_buy']);
    expect((await market.request(now, 'min', '/api/stock/trade', 'POST', { requestId: 'a-sell', ticker: 'YKHX', side: 'sell', quantity: 1, expectedVersion: ykhx.version })).status).toBe(200);
    // Selling one of two at the same price loses only the fees: no loss tier yet.
    expect(await unlocked()).toEqual(['stock_buy', 'stock_sell']);

    const trade = (id: string, ticker: string, side: string, total: number, costBasis: number, date: string) => market.db.prepare(`INSERT INTO stock_trades
      (id, user_id, request_id, ticker, side, quantity, price, fee, total, cost_basis, date, created_at) VALUES (?, 'min', ?, ?, ?, 1, 1, 0, ?, ?, ?, ?)`)
      .bind(id, id, ticker, side, total, costBasis, date, `${date}T01:00:00.000Z`);
    await market.db.batch([
      trade('gain', 'MDRG', 'sell', 3600, 1000, '2026-11-03'), // +2,600G
      trade('loss', 'DWSC', 'sell', 100, 1300, '2026-11-03'), // -1,200G
      trade('gone', 'RIAN', 'delist', 0, 400, '2026-11-03'),
      // Bought SOAR on 11/4, the day it closed at the +30% limit over 11/3.
      trade('soar', 'SOAR', 'buy', 750, 750, '2026-11-04'),
      market.db.prepare("INSERT INTO stock_daily (ticker, date, open, high, low, close) VALUES ('SOAR', '2026-11-03', 750, 760, 740, 750), ('SOAR', '2026-11-04', 760, 975, 760, 975)"),
      // Holding GEUU now while it trades at today's -30% limit.
      market.db.prepare("INSERT INTO stock_holdings (user_id, ticker, quantity, cost_basis) VALUES ('min', 'GEUU', 1, 500)"),
      market.db.prepare("UPDATE stock_state SET prev_close = 500, day_open = 480, day_high = 480, day_low = 350, price = 350 WHERE ticker = 'GEUU'"),
    ]);
    expect(await unlocked()).toEqual(['stock_buy', 'stock_delisted', 'stock_gain_100', 'stock_gain_1000', 'stock_gain_2000', 'stock_gain_500',
      'stock_limit_down', 'stock_limit_up', 'stock_loss_100', 'stock_loss_1000', 'stock_loss_500', 'stock_sell']);
  });

  it('checks daily limits against the actual reference price on listing, relisting and ordinary days', async () => {
    const market = await Market.create(kst('2026-11-18', '18:00'));
    const db = market.db as unknown as D1Database;
    const now = new Date(kst('2026-11-18', '18:01'));
    const check = async (owner: string) => (await syncAchievements(db, owner, now, [], ['stock-market']))
      .map(item => item.key).filter(key => key.startsWith('stock_limit_')).sort();
    await db.batch([
      db.prepare(`INSERT INTO stock_daily (ticker, date, open, high, low, close) VALUES
        ('YEDO','2026-11-04',740,741,738,740), ('YEDO','2026-11-18',1000,1020,993,1005),
        ('DWSC','2026-11-18',1060,1299,701,1000),
        ('MDRG','2026-11-17',1200,1210,1190,1200), ('MDRG','2026-11-18',1180,1559,841,1200)`),
      ...[['min', 'YEDO'], ['siwon', 'DWSC'], ['yeseo', 'MDRG']].map(([owner, ticker]) => db.prepare(`INSERT INTO stock_trades
        (id,user_id,request_id,ticker,side,quantity,price,fee,total,cost_basis,date,created_at)
        VALUES (?1,?1,?1,?2,'buy',1,1000,10,1010,1010,'2026-11-18','2026-11-18T00:00:01Z')`).bind(owner, ticker)),
    ]);
    // Legacy candles without prev_close, including a relisting without news.
    for (const user of ['min', 'siwon', 'yeseo']) expect(await check(user)).toEqual([]);
    // An overnight fall can put a relisting's open inside the old price band.
    await db.prepare("UPDATE stock_daily SET open = 900, low = 701, high = 1299 WHERE ticker = 'YEDO' AND date = '2026-11-18'").run();
    await db.prepare(`INSERT INTO stock_news (id, ticker, kind, publish_at, headline, body, created_at)
      VALUES ('disclosure:relist:YEDO:2026-11-18','YEDO','disclosure',0,'재상장','본문','x')`).run();
    expect(await check('min')).toEqual([]);
    // A new candle carries its reference directly even without the disclosure.
    await db.prepare("DELETE FROM stock_news WHERE ticker = 'YEDO'").run();
    await db.prepare("UPDATE stock_daily SET prev_close = 1000 WHERE ticker = 'YEDO' AND date = '2026-11-18'").run();
    expect(await check('min')).toEqual([]);
    await db.prepare("UPDATE stock_daily SET high = high + 1, low = low - 1 WHERE date = '2026-11-18'").run();
    for (const user of ['min', 'siwon', 'yeseo']) expect(await check(user)).toEqual(['stock_limit_down', 'stock_limit_up']);
  });

  it('credits market achievements from the 18:00 Cron, without any request from the holder', async () => {
    const market = await Market.create(kst('2026-11-05', '17:50'));
    // min bought SOAR yesterday, the day it closed at the upper limit; siwon never traded.
    await market.db.batch([
      market.db.prepare(`INSERT INTO stock_trades (id, user_id, request_id, ticker, side, quantity, price, fee, total, cost_basis, date, created_at)
        VALUES ('held', 'min', 'held', 'SOAR', 'buy', 1, 760, 8, 768, 768, '2026-11-04', '2026-11-04T01:00:00.000Z')`),
      market.db.prepare("INSERT INTO stock_holdings (user_id, ticker, quantity, cost_basis) VALUES ('min', 'SOAR', 1, 768)"),
      market.db.prepare("INSERT INTO stock_daily (ticker, date, open, high, low, close) VALUES ('SOAR', '2026-11-03', 750, 760, 740, 750), ('SOAR', '2026-11-04', 760, 975, 760, 975)"),
    ]);
    const now = kst('2026-11-05', '18:00') + 20_000;
    const cronDb = new Proxy(market.db, { get(target, key) {
      const value = Reflect.get(target, key);
      if (key === 'prepare') return (sql: string) => target.prepare(sql.replaceAll("unixepoch('now') * 1000", String(now)));
      return typeof value === 'function' ? value.bind(target) : value;
    } }) as unknown as D1Database;
    const rows = async () => (await market.db.prepare('SELECT user_id, key FROM achievements ORDER BY user_id, key').all()).results;
    expect(await rows()).toEqual([]);
    await runStockCron(cronDb, SECRET, {}, now);
    expect(await rows()).toEqual([{ user_id: 'min', key: 'stock_limit_up' }, { user_id: 'min', key: 'welcome' }]);
    // Today's candles are final after the close; the watermark stops at the last finished day before today.
    expect(await market.db.prepare("SELECT stock_limit_date_v2 FROM achievement_scans WHERE user_id = 'min'").first('stock_limit_date_v2')).toBe('2026-11-04');
    expect(await market.db.prepare("SELECT COUNT(*) AS n FROM notifications WHERE kind = 'achievement' AND user_id = 'min'").first('n')).toBe(2);
    expect(await market.db.prepare("SELECT COUNT(*) AS n FROM stock_news WHERE id = 'close:2026-11-05'").first('n')).toBe(1);
  });

  it('returns 503 until the seed secret is configured', async () => {
    const market = await Market.create(yesterdayClose);
    const worker = createLocalD1({ script: await workerAt(thursdayOpen), persistence: market.persist });
    instances.push(worker);
    const login = await worker.dispatchFetch(`${ORIGIN}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', origin: ORIGIN }, body: JSON.stringify({ username: 'min', password: PASSWORD }) });
    const response = await worker.dispatchFetch(`${ORIGIN}/api/stock`, { headers: { cookie: login.headers.get('set-cookie')!.split(';')[0]! } });
    expect(response.status).toBe(503);
  });
});
