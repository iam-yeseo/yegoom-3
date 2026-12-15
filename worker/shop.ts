import { ANNOUNCEMENT_RULES, DAILY_FREE, PLAY_RULES, playClosed, KUJI_RULES, LOTTO_RULES, SHOP_HISTORY_DAYS, SPEETTO_RULES, SLOT_RULES, kujiCost, lottoPrize, lottoRank } from '../shared/balance';
import type { DailyFreeLeft, Inventory, KujiDraw, KujiGrade, KujiPurchase, KujiResponse, KujiState, KujiSummary, LottoNotice, LottoResponse, LottoTicket, ShopKind, ShopPayment, ShopState, SpeettoResponse, SpeettoSymbol, SpeettoTicket, SlotResponse, SlotSpin, SlotSymbol } from '../shared/types';
import { slotResult } from '../shared/slot';
import { defaultOperation, type KujiOperation } from '../shared/operation-settings';
import { kstDate, kstTimestamp, weekStart } from './rules';
import { notifyPrize } from './notifications';
import { syncAchievementsFor } from './achievements';
import { readBalances } from './balances';

export interface ShopUser { id: string; role: 'player' | 'admin' }
export class ShopError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}
interface PurchaseRow {
  id: string; user_id: string; request_id: string; kind: ShopKind; request_payload: string;
  payment: ShopPayment; cost: number; date: string; created_at: string; outcome: string; last_one: number; free?: number; revealed_at?: string | null;
}
interface BoardRow { id: number; grades: string; rewards_json: string | null }
interface LottoRow extends PurchaseRow {
  draw_date: string; numbers: string; winning_numbers: string | null; matches: number | null; rank: number | null; prize: number | null;
}
interface SlotRow {
  id: string; user_id: string; request_id: string; cost: number; reels: string; prize: number; date: string; created_at: string; free?: number;
}

/** Unbiased crypto randomness. Tests replace this function only in their bundle. */
export function randomInt(max: number): number {
  const limit = Math.floor(0x1_0000_0000 / max) * max;
  const bytes = new Uint32Array(1);
  do { crypto.getRandomValues(bytes); } while (bytes[0]! >= limit);
  return bytes[0]! % max;
}
function shuffled<T>(values: readonly T[]): T[] {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index--) {
    const other = randomInt(index + 1);
    [result[index], result[other]] = [result[other]!, result[index]!];
  }
  return result;
}
export function requestId(input: Record<string, unknown>): string {
  if (typeof input.requestId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(input.requestId)) {
    throw new ShopError(400, 'INVALID_REQUEST_ID', '구매 요청 번호를 확인해 주세요.');
  }
  return input.requestId;
}
function payment(input: Record<string, unknown>): ShopPayment {
  if (input.payment !== 'gold' && input.payment !== 'ticket' && input.payment !== 'free') throw new ShopError(400, 'INVALID_PAYMENT', '골드나 이용권을 선택해 주세요.');
  return input.payment;
}
/** SQL for how many free uses of each item `u.id` has spent on the KST day `?`. */
export const FREE_USED_SQL = {
  lotto: `(SELECT COUNT(*) FROM shop_purchases WHERE user_id = u.id AND kind = 'lotto' AND date = ? AND free = 1)`,
  speetto: `(SELECT COUNT(*) FROM shop_purchases WHERE user_id = u.id AND kind = 'speetto' AND date = ? AND free = 1)`,
  slot: `(SELECT COUNT(*) FROM slot_spins WHERE user_id = u.id AND date = ? AND free = 1)`,
  tag: `(SELECT COUNT(*) FROM nickname_tags WHERE user_id = u.id AND date = ? AND payment = 'free')`,
} as const;
// Lookup inside the read or conditional purchase statement so balances and
// limits come from one snapshot, including on the first purchase at midnight.
const freeLimitsSql = `(SELECT settings_json FROM operation_settings
  WHERE target = 'dailyFree' AND effective_from <= ? ORDER BY effective_from DESC LIMIT 1)`;
export const freeSourceSql = `CROSS JOIN (SELECT ? AS freeDate, ${freeLimitsSql} AS limits) allowance`;
export const freeAvailableSql = (kind: keyof DailyFreeLeft) =>
  `${FREE_USED_SQL[kind].replace('date = ?', 'date = allowance.freeDate')} < COALESCE(json_extract(allowance.limits, '$.${kind}'), ${DAILY_FREE[kind]})`;

export function dayWindow(now: Date): { date: string; start: number; end: number } {
  const date = kstDate(now);
  const start = kstTimestamp(date, '00:00:00');
  return { date, start, end: start + 86_400_000 };
}
function targetDrawDate(now: Date): string {
  const today = kstDate(now);
  return now.getTime() < kstTimestamp(today, LOTTO_RULES.drawTime) ? today : kstDate(new Date(now.getTime() + 86_400_000));
}
function recentPurchaseDate(now: Date): string {
  return kstDate(new Date(now.getTime() - (SHOP_HISTORY_DAYS - 1) * 86_400_000));
}
async function previousPurchase(db: D1Database, user: ShopUser, id: string, kind: ShopKind, payload: string): Promise<PurchaseRow | null> {
  const row = await db.prepare('SELECT * FROM shop_purchases WHERE user_id = ? AND request_id = ?').bind(user.id, id).first<PurchaseRow>();
  if (row && (row.kind !== kind || row.request_payload !== payload)) throw new ShopError(409, 'REQUEST_CONFLICT', '이미 다른 구매에 사용한 요청 번호예요.');
  return row;
}
/** Kuji, lotto, speetto and the slot are games: they close with the rest at
 * 23:50. Only a new purchase is refused. Each buy looks up its request's stored
 * receipt first, so a purchase saved at 23:49 is still answered with its
 * original result after the close (and after midnight) without charging,
 * drawing or paying anything again. */
function requireOpenPlay(now: Date): void {
  if (playClosed(now.getTime())) throw new ShopError(409, 'PLAY_CLOSED', PLAY_RULES.closedMessage);
}
async function rejectedPurchase(db: D1Database, user: ShopUser, start: number, end: number): Promise<never> {
  const active = await db.prepare("SELECT 1 FROM users WHERE id = ? AND role = 'player' AND active = 1").bind(user.id).first();
  if (!active) throw new ShopError(403, 'CANNOT_PURCHASE', '플레이어만 구매할 수 있어요.');
  const clock = await db.prepare("SELECT unixepoch('now') * 1000 AS now").first<{ now: number }>();
  if (!clock || clock.now < start || clock.now >= end) throw new ShopError(409, 'PURCHASE_TIME_CHANGED', '구매 날짜나 추첨 회차가 바뀌었어요. 새로고침하고 다시 시도해 주세요.');
  throw new ShopError(409, 'PURCHASE_REJECTED', '잔액과 이용권, 남은 쿠지를 확인하고 다시 시도해 주세요.');
}

export async function readInventory(db: D1Database, userId: string): Promise<Inventory> {
  return (await readBalances(db, userId)).inventory;
}
type FreeRow = DailyFreeLeft & { limits: string | null };
const freeColumns = (Object.keys(FREE_USED_SQL) as (keyof DailyFreeLeft)[])
  .map(kind => `${FREE_USED_SQL[kind].replace('u.id', 'me.id')} AS ${kind}`).join(', ');
function freeState(row: FreeRow | null, player: boolean) {
  const dailyFreeLimits: DailyFreeLeft = row?.limits ? JSON.parse(row.limits) : DAILY_FREE;
  const left = (kind: keyof DailyFreeLeft) => player ? Math.max(0, dailyFreeLimits[kind] - (row?.[kind] ?? 0)) : 0;
  return { dailyFreeLimits, dailyFree: { lotto: left('lotto'), speetto: left('speetto'), slot: left('slot'), tag: left('tag') } };
}

/** Wallet, tickets, and today's free uses and limits in one statement. */
export async function readShopState(db: D1Database, user: ShopUser, now: Date): Promise<ShopState> {
  const date = kstDate(now);
  const row = await db.prepare(`SELECT COALESCE(b.gold, 0) AS gold, COALESCE(b.lotto_tickets, 0) AS lottoTickets,
      COALESCE(b.speetto_tickets, 0) AS speettoTickets, COALESCE(b.tag_tickets, 0) AS tagTickets,
      ${freeColumns}, ${freeLimitsSql} AS limits
    FROM (SELECT ? AS id) me LEFT JOIN user_balances b ON b.user_id = me.id`)
    .bind(date, date, date, date, date, user.id).first<Inventory & FreeRow & { gold: number }>();
  const player = user.role === 'player';
  const { dailyFree: free, dailyFreeLimits: freeLimits } = freeState(row, player);
  return { gold: row?.gold ?? 0, inventory: { lottoTickets: row?.lottoTickets ?? 0, speettoTickets: row?.speettoTickets ?? 0, tagTickets: row?.tagTickets ?? 0 },
    free, freeLimits, canPurchase: player, serverTime: now.toISOString() };
}

/** Keep the same limits and available uses when bootstrap refreshes the shop. */
export async function readDailyFreeState(db: D1Database, user: ShopUser, now: Date) {
  const date = kstDate(now);
  const row = await db.prepare(`SELECT ${freeColumns}, ${freeLimitsSql} AS limits FROM (SELECT ? AS id) me`)
    .bind(date, date, date, date, date, user.id).first<FreeRow>();
  return freeState(row, user.role === 'player');
}

function chargeStatements(db: D1Database, attempt: string, kind: ShopKind): D1PreparedStatement[] {
  const reason = kind === 'kuji' ? '예굼쿠지 구매' : kind === 'lotto' ? '데일리 로또 구매' : '스피또 구매';
  const statements = [db.prepare(`INSERT OR IGNORE INTO ledger (id, user_id, currency, amount, reason, reference, created_at)
    SELECT ?, user_id, 'gold', -cost, ?, 'buy:' || kind || ':' || user_id || ':' || request_id, created_at
    FROM shop_purchases WHERE id = ? AND payment = 'gold' AND cost > 0`).bind(crypto.randomUUID(), reason, attempt)];
  if (kind !== 'kuji') statements.push(db.prepare(`INSERT OR IGNORE INTO inventory_ledger (id, user_id, item, amount, reason, reference, created_at)
    SELECT ?, user_id, ?, -1, ?, 'use:' || kind || ':' || user_id || ':' || request_id, created_at
    FROM shop_purchases WHERE id = ? AND payment = 'ticket'`).bind(crypto.randomUUID(), `${kind}_ticket`, reason, attempt));
  return statements;
}
function grantGold(db: D1Database, attempt: string, amount: number, reason: string, reference: string): D1PreparedStatement {
  return db.prepare(`INSERT OR IGNORE INTO ledger (id, user_id, currency, amount, reason, reference, created_at)
    SELECT ?, user_id, 'gold', ?, ?, ?, created_at FROM shop_purchases WHERE id = ?`)
    .bind(crypto.randomUUID(), amount, reason, reference, attempt);
}

/** One snapshot, bounded by the current board's indexed claims; never creates a board. */
export async function readKujiSummary(db: D1Database): Promise<KujiSummary> {
  const board = await db.prepare(`SELECT b.id AS boardId,
    (SELECT COUNT(*) FROM kuji_claims WHERE board_id = b.id) AS sold
    FROM kuji_boards b ORDER BY b.id DESC LIMIT 1`).first<{ boardId: number; sold: number }>();
  return { boardId: board?.boardId ?? null, remaining: KUJI_RULES.size - (board?.sold ?? 0) };
}

const latestBoard = (db: D1Database) =>
  db.prepare('SELECT id, grades, rewards_json FROM kuji_boards ORDER BY id DESC LIMIT 1').first<BoardRow>();
const boardRewards = (board: BoardRow): KujiOperation =>
  board.rewards_json === null ? defaultOperation('kuji') : JSON.parse(board.rewards_json);

async function ensureBoard(db: D1Database, now: Date): Promise<BoardRow> {
  const current = await latestBoard(db);
  if (current) {
    const sold = await db.prepare('SELECT COUNT(*) AS count FROM kuji_claims WHERE board_id = ?').bind(current.id).first<number>('count');
    if ((sold ?? 0) < KUJI_RULES.size) return current;
  }
  const grades = shuffled(KUJI_RULES.grades.flatMap(tier => Array<KujiGrade>(tier.count).fill(tier.grade)));
  // Select the rewards inside the creation statement so a concurrent settings
  // save and another reader opening the same board cannot split its payouts.
  await db.prepare(`INSERT OR IGNORE INTO kuji_boards (id, grades, created_at, rewards_json)
    SELECT COALESCE(MAX(id), 0) + 1, ?, ?,
      COALESCE((SELECT settings_json FROM operation_settings
        WHERE target = 'kuji' AND effective_from <= ? ORDER BY effective_from DESC LIMIT 1), ?)
    FROM kuji_boards
    HAVING COUNT(*) = 0 OR (SELECT COUNT(*) FROM kuji_claims WHERE board_id = (SELECT MAX(id) FROM kuji_boards)) >= ?`)
    .bind(JSON.stringify(grades), now.toISOString(), kstDate(now), JSON.stringify(defaultOperation('kuji')), KUJI_RULES.size).run();
  return (await latestBoard(db))!;
}
async function readKuji(db: D1Database, user: ShopUser, now: Date, board?: BoardRow): Promise<KujiState> {
  board ??= await ensureBoard(db, now);
  const grades = JSON.parse(board.grades) as KujiGrade[];
  // The board's claims are read once with their purchase, so the recent-draw
  // list costs no extra statement: it is the same rows grouped by purchase.
  const [claims, purchasedToday] = await Promise.all([
    db.prepare(`SELECT c.position, p.id, p.user_id, p.created_at, p.last_one FROM kuji_claims c JOIN shop_purchases p ON p.id = c.purchase_id
      WHERE c.board_id = ? ORDER BY p.created_at DESC, p.id, c.position`)
      .bind(board.id).all<{ position: number; id: string; user_id: string; created_at: string; last_one: number }>(),
    db.prepare('SELECT COUNT(*) AS count FROM kuji_claims c JOIN shop_purchases p ON p.id = c.purchase_id WHERE p.user_id = ? AND p.date = ?')
      .bind(user.id, kstDate(now)).first<number>('count'),
  ]);
  const remainingByGrade = Object.fromEntries(KUJI_RULES.grades.map(tier => [tier.grade, tier.count])) as Record<KujiGrade, number>;
  const claimed = new Map(claims.results.map(claim => [claim.position, claim.user_id]));
  for (const claim of claims.results) remainingByGrade[grades[claim.position]!]--;
  const recent: KujiDraw[] = [];
  for (const claim of claims.results) {
    const last = recent[recent.length - 1];
    if (last?.id === claim.id) last.cells.push({ position: claim.position, grade: grades[claim.position]! });
    else if (recent.length < KUJI_RULES.historyLimit) recent.push({ id: claim.id, userId: claim.user_id, createdAt: claim.created_at, lastOne: Boolean(claim.last_one),
      cells: [{ position: claim.position, grade: grades[claim.position]! }] });
  }
  return { boardId: board.id, rewards: boardRewards(board), remaining: KUJI_RULES.size - claims.results.length, remainingByGrade,
    purchasedToday: purchasedToday ?? 0, nextPrice: kujiCost(purchasedToday ?? 0, 1), recent,
    cells: grades.map((grade, position) => ({ position, grade: claimed.has(position) ? grade : null, buyerId: claimed.get(position) ?? null })) };
}
function kujiReceipt(row: PurchaseRow): KujiPurchase {
  const outcome = JSON.parse(row.outcome) as Omit<KujiPurchase, 'requestId' | 'cost' | 'lastOne' | 'lastOneGold'> & { lastOneGold?: number };
  // Pre-migration receipts lack the bonus field. A configured zero must stay zero.
  const lastOneGold = row.last_one ? outcome.lastOneGold ?? KUJI_RULES.lastOneGold : 0;
  return { ...outcome, requestId: row.request_id, cost: row.cost, lastOne: Boolean(row.last_one), lastOneGold,
    reward: { ...outcome.reward, gold: outcome.reward.gold + lastOneGold } };
}
async function buyKuji(db: D1Database, user: ShopUser, input: Record<string, unknown>, now: Date): Promise<PurchaseRow> {
  const id = requestId(input);
  if (!Number.isSafeInteger(input.boardId) || Number(input.boardId) < 1 || !Array.isArray(input.positions) || input.positions.length < 1 || input.positions.length > KUJI_RULES.size
    || input.positions.some(position => !Number.isInteger(position) || position < 0 || position >= KUJI_RULES.size)
    || new Set(input.positions).size !== input.positions.length) throw new ShopError(400, 'INVALID_KUJI_SELECTION', '구매할 쿠지를 다시 골라 주세요.');
  const positions = [...input.positions as number[]].sort((left, right) => left - right);
  const payload = JSON.stringify({ boardId: input.boardId, positions });
  const previous = await previousPurchase(db, user, id, 'kuji', payload);
  if (previous) return previous;
  requireOpenPlay(now);
  const board = await ensureBoard(db, now);
  if (board.id !== input.boardId) throw new ShopError(409, 'BOARD_CHANGED', '새 쿠지판이 열렸어요. 다시 골라 주세요.');
  const grades = JSON.parse(board.grades) as KujiGrade[];
  const cells = positions.map(position => ({ position, grade: grades[position]! }));
  const rewards = boardRewards(board);
  const reward = { gold: 0, score: 0, lottoTickets: 0, speettoTickets: 0 };
  for (const cell of cells) {
    const tier = rewards.grades.find(value => value.grade === cell.grade)!;
    reward.gold += tier.gold; reward.score += tier.score; reward.lottoTickets += tier.lottoTickets; reward.speettoTickets += tier.speettoTickets;
  }
  const attempt = crypto.randomUUID();
  const window = dayWindow(now);
  const writes = [db.prepare(`WITH bought AS (
      SELECT COUNT(*) AS count FROM kuji_claims c JOIN shop_purchases p ON p.id = c.purchase_id WHERE p.user_id = ? AND p.date = ?
    ), priced AS (SELECT ? * ? - MIN(?, MAX(0, ? - count)) * ? AS cost FROM bought)
    INSERT OR IGNORE INTO shop_purchases (id, user_id, request_id, kind, request_payload, payment, cost, date, created_at, outcome, last_one)
    SELECT ?, u.id, ?, 'kuji', ?, 'gold', priced.cost, ?, ?, ?,
      (SELECT COUNT(*) FROM kuji_claims WHERE board_id = ?) + ? = ?
    FROM users u, priced WHERE u.id = ? AND u.role = 'player' AND u.active = 1
      AND unixepoch('now') * 1000 >= ? AND unixepoch('now') * 1000 < ?
      AND COALESCE((SELECT gold FROM user_balances WHERE user_id = u.id), 0) >= priced.cost
      AND NOT EXISTS (SELECT 1 FROM kuji_claims WHERE board_id = ? AND position IN (SELECT value FROM json_each(?)))`)
    .bind(user.id, window.date, positions.length, KUJI_RULES.higherPrice, positions.length, KUJI_RULES.basePriceCount, KUJI_RULES.higherPrice - KUJI_RULES.basePrice,
      attempt, id, payload, window.date, now.toISOString(), JSON.stringify({ boardId: board.id, cells, reward, lastOneGold: rewards.lastOneGold }), board.id, positions.length, KUJI_RULES.size,
      user.id, window.start, window.end, board.id, JSON.stringify(positions)),
    ...chargeStatements(db, attempt, 'kuji'),
    db.prepare(`INSERT INTO kuji_claims (board_id, position, purchase_id)
      SELECT ?, value, p.id FROM shop_purchases p, json_each(?) WHERE p.id = ?`).bind(board.id, JSON.stringify(positions), attempt),
  ];
  if (reward.gold) writes.push(grantGold(db, attempt, reward.gold, '예굼쿠지 등급 보상', `kuji:gold:${attempt}`));
  if (reward.score) writes.push(db.prepare(`INSERT OR IGNORE INTO ledger (id, user_id, currency, amount, reason, reference, created_at, week_start)
    SELECT ?, user_id, 'score', ?, '예굼쿠지 등급 보상', ?, created_at, ? FROM shop_purchases WHERE id = ?`)
    .bind(crypto.randomUUID(), reward.score, `kuji:score:${attempt}`, weekStart(now), attempt));
  for (const [item, amount] of [['lotto_ticket', reward.lottoTickets], ['speetto_ticket', reward.speettoTickets]] as const) {
    if (amount) writes.push(db.prepare(`INSERT OR IGNORE INTO inventory_ledger (id, user_id, item, amount, reason, reference, created_at)
      SELECT ?, user_id, ?, ?, '예굼쿠지 등급 보상', ?, created_at FROM shop_purchases WHERE id = ?`)
      .bind(crypto.randomUUID(), item, amount, `kuji:${item}:${attempt}`, attempt));
  }
  if (rewards.lastOneGold) writes.push(db.prepare(`INSERT OR IGNORE INTO ledger (id, user_id, currency, amount, reason, reference, created_at)
    SELECT ?, user_id, 'gold', ?, '예굼쿠지 라스트원', ?, created_at FROM shop_purchases WHERE id = ? AND last_one = 1`)
    .bind(crypto.randomUUID(), rewards.lastOneGold, `kuji:last:${board.id}`, attempt));
  await db.batch(writes);
  return await previousPurchase(db, user, id, 'kuji', payload) ?? await rejectedPurchase(db, user, window.start, window.end);
}

export async function settleDueLotto(db: D1Database, now: Date): Promise<void> {
  const today = kstDate(now);
  const afterDraw = now.getTime() >= kstTimestamp(today, LOTTO_RULES.drawTime);
  const dueThrough = afterDraw ? today : kstDate(new Date(now.getTime() - 86_400_000));
  // Completed dates disappear from the partial unsettled index. Once today's
  // draw exists, an idle check is one SELECT even after the draw time.
  const dates = (await db.prepare(`SELECT due.draw_date, d.date AS existing_date FROM (
      SELECT DISTINCT draw_date FROM lotto_tickets INDEXED BY lotto_tickets_due_idx
      WHERE settled_at IS NULL AND draw_date <= ?
      UNION
      SELECT ? WHERE ? = 1 AND NOT EXISTS (SELECT 1 FROM lotto_draws WHERE date = ?)
    ) due LEFT JOIN lotto_draws d ON d.date = due.draw_date ORDER BY due.draw_date`)
    .bind(dueThrough, today, Number(afterDraw), today).all<{ draw_date: string; existing_date: string | null }>()).results;
  if (!dates.length) return;
  const missingDraws = dates.filter(date => date.existing_date === null).map(({ draw_date: date }) => {
    const numbers = shuffled(Array.from({ length: LOTTO_RULES.maxNumber }, (_, index) => index + 1))
      .slice(0, LOTTO_RULES.pickCount).sort((left, right) => left - right);
    return db.prepare(`INSERT OR IGNORE INTO lotto_draws (date, numbers, created_at)
      SELECT ?, ?, ? WHERE unixepoch('now') * 1000 >= ?`)
      .bind(date, JSON.stringify(numbers), now.toISOString(), kstTimestamp(date, LOTTO_RULES.drawTime));
  });
  if (missingDraws.length) await db.batch(missingDraws);
  // Read the persisted draw after INSERT OR IGNORE: another reader may have won
  // the race. One query covers every missed date without a per-date call loop.
  const tickets = (await db.prepare(`SELECT t.id, t.numbers, p.user_id, d.numbers AS winning_numbers
    FROM lotto_tickets t JOIN shop_purchases p ON p.id = t.id JOIN lotto_draws d ON d.date = t.draw_date
    WHERE t.settled_at IS NULL AND t.draw_date IN (SELECT value FROM json_each(?))`)
    .bind(JSON.stringify(dates.map(date => date.draw_date)))
    .all<{ id: string; numbers: string; user_id: string; winning_numbers: string }>()).results;
  const writes: D1PreparedStatement[] = [];
  for (const ticket of tickets) {
    const winning = JSON.parse(ticket.winning_numbers) as number[];
    const matches = (JSON.parse(ticket.numbers) as number[]).filter(number => winning.includes(number)).length;
    const prize = lottoPrize(matches);
    const rank = lottoRank(matches);
    if (prize) writes.push(db.prepare(`INSERT OR IGNORE INTO ledger (id, user_id, currency, amount, reason, reference, created_at)
      VALUES (?, ?, 'gold', ?, ?, ?, ?)`)
      .bind(crypto.randomUUID(), ticket.user_id, prize, `데일리 로또 ${rank}등`, `lotto:prize:${ticket.id}`, now.toISOString()));
    if (rank !== null && ANNOUNCEMENT_RULES.lottoRanks.some(value => value === rank)) {
      writes.push(notifyPrize(db, 'lotto', `lotto:prize:${ticket.id}`, rank));
    }
    writes.push(db.prepare('UPDATE lotto_tickets SET matches = ?, rank = ?, prize = ?, settled_at = ? WHERE id = ? AND settled_at IS NULL')
      .bind(matches, rank, prize, now.toISOString(), ticket.id));
  }
  // D1 counts batch() as one invocation query. Catching up several missed dates
  // keeps the same call budget, with payouts, notices and settlement atomic.
  if (writes.length) await db.batch(writes);
  // A first prize or a blank ticket completes an achievement for its owner.
  await syncAchievementsFor(db, tickets.map(ticket => ticket.user_id), now, ['lotto']);
}

/** A daily free use is stored as a zero-cost gold row marked free, so no gold or
 * ticket moves. Paying with 'ticket' spends today's free uses first and then an
 * owned ticket; the same insert decides which, under the batch, from today's
 * free count and the cached balance. 'free' (only today's uses) is still
 * accepted so a purchase sent before tickets and free uses merged settles the
 * way it was asked. */
function simplePurchaseStatement(db: D1Database, user: ShopUser, id: string, kind: 'lotto' | 'speetto', payload: string, method: ShopPayment,
  price: number, outcome: string, attempt: string, now: Date, start: number, end: number): D1PreparedStatement {
  const date = kstDate(now);
  const freeLeft = freeAvailableSql(kind);
  const owned = `COALESCE((SELECT ${kind === 'lotto' ? 'lotto_tickets' : 'speetto_tickets'} FROM user_balances WHERE user_id = u.id), 0) >= 1`;
  const usesFree = method === 'free' ? '1' : method === 'ticket' ? `CASE WHEN ${freeLeft} THEN 1 ELSE 0 END` : '0';
  const storedPayment = method === 'ticket' ? `CASE WHEN ${freeLeft} THEN 'gold' ELSE 'ticket' END` : `'gold'`;
  const funded = method === 'gold' ? 'COALESCE((SELECT gold FROM user_balances WHERE user_id = u.id), 0) >= ?'
    // `? IS NULL` keeps the bound price in every branch; the price is never null.
    : method === 'ticket' ? `(${freeLeft} OR ${owned} OR ? IS NULL)` : `(${freeLeft} OR ? IS NULL)`;
  return db.prepare(`INSERT OR IGNORE INTO shop_purchases (id, user_id, request_id, kind, request_payload, payment, cost, date, created_at, outcome, free)
    SELECT ?, u.id, ?, ?, ?, ${storedPayment}, ?, ?, ?, ?, ${usesFree} FROM users u ${freeSourceSql}
    WHERE u.id = ? AND u.role = 'player' AND u.active = 1
      AND unixepoch('now') * 1000 >= ? AND unixepoch('now') * 1000 < ?
      AND ${funded}`)
    .bind(attempt, id, kind, payload, method === 'gold' ? price : 0, date, now.toISOString(), outcome,
      date, date, user.id, start, end, price);
}
async function buyLotto(db: D1Database, user: ShopUser, input: Record<string, unknown>, now: Date): Promise<PurchaseRow> {
  const id = requestId(input); const method = payment(input);
  if (!Array.isArray(input.numbers) || input.numbers.length !== LOTTO_RULES.pickCount
    || input.numbers.some(value => !Number.isInteger(value) || value < 1 || value > LOTTO_RULES.maxNumber)
    || new Set(input.numbers).size !== LOTTO_RULES.pickCount) throw new ShopError(400, 'INVALID_LOTTO_NUMBERS', '서로 다른 로또 번호를 골라 주세요.');
  const numbers = [...input.numbers as number[]].sort((left, right) => left - right);
  const payload = JSON.stringify({ numbers, payment: method });
  const previous = await previousPurchase(db, user, id, 'lotto', payload);
  if (previous) return previous;
  requireOpenPlay(now);
  const drawDate = targetDrawDate(now); const drawAt = kstTimestamp(drawDate, LOTTO_RULES.drawTime);
  const window = dayWindow(now); const start = Math.max(window.start, drawAt - 86_400_000); const end = Math.min(window.end, drawAt);
  const attempt = crypto.randomUUID();
  await db.batch([
    simplePurchaseStatement(db, user, id, 'lotto', payload, method, LOTTO_RULES.price, JSON.stringify({ drawDate, numbers }), attempt, now, start, end),
    ...chargeStatements(db, attempt, 'lotto'),
    db.prepare(`INSERT INTO lotto_tickets (id, draw_date, numbers) SELECT id, ?, ? FROM shop_purchases WHERE id = ?`)
      .bind(drawDate, JSON.stringify(numbers), attempt),
  ]);
  return await previousPurchase(db, user, id, 'lotto', payload) ?? await rejectedPurchase(db, user, start, end);
}
function lottoTicket(row: LottoRow): LottoTicket {
  return { id: row.id, requestId: row.request_id, purchaseDate: row.date, createdAt: row.created_at, drawDate: row.draw_date, numbers: JSON.parse(row.numbers) as number[], payment: row.free ? 'free' : row.payment, cost: row.cost,
    winningNumbers: row.winning_numbers == null ? null : JSON.parse(row.winning_numbers) as number[], matches: row.matches, rank: row.rank, prize: row.prize };
}
function visibleLottoTicket(row: LottoRow, now: Date): LottoTicket {
  return lottoTicket(kstTimestamp(row.draw_date, LOTTO_RULES.drawTime) <= now.getTime()
    ? row : { ...row, winning_numbers: null, matches: null, rank: null, prize: null });
}
async function readLottoTickets(db: D1Database, userId: string, now: Date): Promise<LottoTicket[]> {
  const rows = (await db.prepare(`SELECT p.*, t.draw_date, t.numbers, t.matches, t.rank, t.prize, d.numbers AS winning_numbers
    FROM shop_purchases p JOIN lotto_tickets t ON t.id = p.id LEFT JOIN lotto_draws d ON d.date = t.draw_date
    WHERE p.user_id = ? AND p.date >= ? AND p.kind = 'lotto' ORDER BY p.created_at DESC, p.id`)
    .bind(userId, recentPurchaseDate(now)).all<LottoRow>()).results;
  return rows.map(row => visibleLottoTicket(row, now));
}

/** Explicit retries retain their original receipt even after it disappears
 * from the seven-day history. Normal purchases use the already loaded list. */
async function readLottoReceipt(db: D1Database, userId: string, id: string, now: Date): Promise<LottoTicket | undefined> {
  const row = await db.prepare(`SELECT p.*, t.draw_date, t.numbers, t.matches, t.rank, t.prize, d.numbers AS winning_numbers
    FROM lotto_tickets t JOIN shop_purchases p ON p.id = t.id LEFT JOIN lotto_draws d ON d.date = t.draw_date
    WHERE t.id = ? AND p.user_id = ?`).bind(id, userId).first<LottoRow>();
  return row ? visibleLottoTicket(row, now) : undefined;
}

/** Today's draw, independent of the purchase-date history window. A notice
 * never needs to load individual tickets or historical purchases. */
export async function readLottoNotice(db: D1Database, userId: string, now: Date): Promise<LottoNotice | null> {
  const today = kstDate(now);
  if (now.getTime() < kstTimestamp(today, LOTTO_RULES.drawTime)) return null;
  const row = await db.prepare(`SELECT COUNT(*) AS tickets,
      COALESCE(SUM(CASE WHEN t.prize > 0 THEN 1 ELSE 0 END), 0) AS winners,
      COALESCE(SUM(t.prize), 0) AS prize
    FROM lotto_tickets t INDEXED BY lotto_unsettled_idx JOIN shop_purchases p ON p.id = t.id
    WHERE t.draw_date = ? AND p.user_id = ?`)
    .bind(today, userId).first<{ tickets: number; winners: number; prize: number }>();
  return row && row.tickets > 0 ? { drawDate: today, tickets: row.tickets, winners: row.winners, prize: row.prize } : null;
}

function speettoTicket(row: PurchaseRow): SpeettoTicket {
  const result = JSON.parse(row.outcome) as { cells: SpeettoSymbol[]; won: boolean; prize: number };
  return { ...result, id: row.id, requestId: row.request_id, payment: row.free ? 'free' : row.payment, cost: row.cost, purchaseDate: row.date, createdAt: row.created_at,
    revealed: row.revealed_at != null };
}
/** POST /api/shop/speetto/reveal { ticketId }: remember that my ticket was
 * scratched, so no device covers it again. Nothing is paid here (the prize was
 * paid at purchase) and scratching twice changes nothing. */
async function revealSpeetto(db: D1Database, user: ShopUser, input: Record<string, unknown>, now: Date): Promise<void> {
  if (typeof input.ticketId !== 'string' || !input.ticketId || input.ticketId.length > 128) throw new ShopError(400, 'INVALID_TICKET', '긁을 스피또를 확인해 주세요.');
  const result = await db.prepare(`UPDATE shop_purchases SET revealed_at = COALESCE(revealed_at, ?) WHERE id = ? AND user_id = ? AND kind = 'speetto'`)
    .bind(now.toISOString(), input.ticketId, user.id).run();
  if (!result.meta.changes) throw new ShopError(404, 'TICKET_NOT_FOUND', '내가 산 스피또가 아니에요.');
}
async function buySpeetto(db: D1Database, user: ShopUser, input: Record<string, unknown>, now: Date): Promise<PurchaseRow> {
  const id = requestId(input); const method = payment(input); const payload = JSON.stringify({ payment: method });
  const previous = await previousPurchase(db, user, id, 'speetto', payload);
  if (previous) return previous;
  requireOpenPlay(now);
  const won = randomInt(100) < SPEETTO_RULES.winPercent;
  const characters = SPEETTO_RULES.characters;
  const first = randomInt(characters.length);
  const cells: SpeettoSymbol[] = won ? Array<SpeettoSymbol>(3).fill(characters[first]!)
    : [characters[first]!, characters[randomInt(characters.length)]!, characters[randomInt(characters.length)]!];
  if (!won && cells.every(cell => cell === cells[0])) cells[2] = characters[(first + 1 + randomInt(characters.length - 1)) % characters.length]!;
  const prize = won ? SPEETTO_RULES.prize : 0;
  const attempt = crypto.randomUUID(); const window = dayWindow(now);
  const writes = [simplePurchaseStatement(db, user, id, 'speetto', payload, method, SPEETTO_RULES.price, JSON.stringify({ cells, won, prize }), attempt, now, window.start, window.end),
    ...chargeStatements(db, attempt, 'speetto')];
  if (prize) writes.push(grantGold(db, attempt, prize, '스피또 당첨', `speetto:prize:${attempt}`),
    notifyPrize(db, 'speetto', `speetto:prize:${attempt}`, null));
  await db.batch(writes);
  return await previousPurchase(db, user, id, 'speetto', payload) ?? await rejectedPurchase(db, user, window.start, window.end);
}

function slotSpin(row: SlotRow): SlotSpin {
  return { id: row.id, requestId: row.request_id, reels: JSON.parse(row.reels) as SlotSymbol[], cost: row.free ? 0 : row.cost,
    prize: row.prize, date: row.date, createdAt: row.created_at, free: row.free === 1 };
}
async function previousSlotSpin(db: D1Database, userId: string, id: string): Promise<SlotRow | null> {
  return db.prepare('SELECT * FROM slot_spins WHERE user_id = ? AND request_id = ?').bind(userId, id).first<SlotRow>();
}
async function spinSlot(db: D1Database, user: ShopUser, input: Record<string, unknown>, now: Date): Promise<SlotRow> {
  const id = requestId(input);
  if (input.free !== undefined && typeof input.free !== 'boolean') throw new ShopError(400, 'INVALID_PAYMENT', '무료 이용 여부를 확인해 주세요.');
  // A spin uses today's free spin (이용권) while one is left, otherwise gold.
  // `free: true` from a client before the merge still means "only a free spin".
  const onlyFree = input.free === true;
  const previous = await previousSlotSpin(db, user.id, id);
  if (previous) return previous;
  requireOpenPlay(now);
  const result = slotResult(randomInt);
  const attempt = crypto.randomUUID();
  const window = dayWindow(now);
  const freeLeft = freeAvailableSql('slot');
  const writes = [
    db.prepare(`INSERT OR IGNORE INTO slot_spins (id, user_id, request_id, cost, reels, prize, date, created_at, free)
      SELECT ?, u.id, ?, ?, ?, ?, ?, ?, CASE WHEN ${freeLeft} THEN 1 ELSE 0 END FROM users u ${freeSourceSql}
      WHERE u.id = ? AND u.role = 'player' AND u.active = 1
        AND unixepoch('now') * 1000 >= ? AND unixepoch('now') * 1000 < ?
        AND (${freeLeft} OR (? = 0 AND COALESCE((SELECT gold FROM user_balances WHERE user_id = u.id), 0) >= ?))`)
      .bind(attempt, id, SLOT_RULES.price, JSON.stringify(result.reels), result.prize, window.date, now.toISOString(),
        window.date, window.date, user.id, window.start, window.end, onlyFree ? 1 : 0, SLOT_RULES.price),
    db.prepare(`INSERT INTO ledger (id, user_id, currency, amount, reason, reference, created_at)
      SELECT ?, user_id, 'gold', -cost, '슬롯머신', 'slot:buy:' || user_id || ':' || request_id, created_at
      FROM slot_spins WHERE id = ? AND free = 0`).bind(crypto.randomUUID(), attempt),
  ];
  if (result.prize) writes.push(db.prepare(`INSERT INTO ledger (id, user_id, currency, amount, reason, reference, created_at)
    SELECT ?, user_id, 'gold', prize, '슬롯머신 당첨', 'slot:prize:' || id, created_at
    FROM slot_spins WHERE id = ? AND prize > 0`).bind(crypto.randomUUID(), attempt));
  // Every debit, prize and derived balance trigger shares this one transaction.
  // A duplicate request has no row with this attempt's id and writes no ledger.
  await db.batch(writes);
  const receipt = await previousSlotSpin(db, user.id, id);
  if (receipt) return receipt;
  const active = await db.prepare("SELECT 1 FROM users WHERE id = ? AND role = 'player' AND active = 1").bind(user.id).first();
  if (!active) throw new ShopError(403, 'CANNOT_PURCHASE', '플레이어만 구매할 수 있어요.');
  const clock = await db.prepare("SELECT unixepoch('now') * 1000 AS now").first<{ now: number }>();
  if (!clock || clock.now < window.start || clock.now >= window.end) {
    throw new ShopError(409, 'PURCHASE_TIME_CHANGED', '구매 날짜가 바뀌었어요. 새로고침하고 다시 시도해 주세요.');
  }
  if (onlyFree) throw new ShopError(409, 'NO_FREE_LEFT', '오늘 이용권을 모두 썼어요.');
  throw new ShopError(409, 'INSUFFICIENT_GOLD', '이용권과 골드가 부족해요');
}

export async function shopRoute(db: D1Database, user: ShopUser, path: string, method: string, input: Record<string, unknown> | undefined, now: Date): Promise<ShopState | KujiResponse | LottoResponse | SpeettoResponse | SlotResponse> {
  if (method !== 'GET' && method !== 'POST') throw new ShopError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
  if (method === 'POST' && user.role !== 'player') throw new ShopError(403, 'CANNOT_PURCHASE', '플레이어만 구매할 수 있어요.');
  // The 23:50 close is applied inside each buy, after its stored receipt was
  // looked up (requireOpenPlay). Scratching a ticket already bought is not play.
  const reveal = path === '/api/shop/speetto/reveal';
  if (reveal && method !== 'POST') throw new ShopError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
  await settleDueLotto(db, now);
  if (path === '/api/shop' && method === 'GET') return readShopState(db, user, now);
  if (path === '/api/shop/kuji') {
    const purchase = method === 'POST' ? await buyKuji(db, user, input!, now) : undefined;
    const receipt = purchase && kujiReceipt(purchase);
    const board = receipt ? await db.prepare('SELECT id, grades, rewards_json FROM kuji_boards WHERE id = ?').bind(receipt.boardId).first<BoardRow>() : undefined;
    return { ...await readShopState(db, user, now), kuji: await readKuji(db, user, now, board ?? undefined), ...(receipt ? { purchase: receipt } : {}) };
  }
  if (path === '/api/shop/lotto') {
    const purchase = method === 'POST' ? await buyLotto(db, user, input!, now) : undefined;
    const tickets = await readLottoTickets(db, user.id, now);
    const receipt = purchase && (tickets.find(ticket => ticket.id === purchase.id)
      ?? await readLottoReceipt(db, user.id, purchase.id, now));
    const today = kstDate(now);
    const draw = now.getTime() >= kstTimestamp(today, LOTTO_RULES.drawTime)
      ? await db.prepare('SELECT numbers FROM lotto_draws WHERE date = ?').bind(today).first<{ numbers: string }>() : null;
    return { ...await readShopState(db, user, now), lotto: { targetDrawDate: targetDrawDate(now), todayDraw: { date: today, numbers: draw ? JSON.parse(draw.numbers) as number[] : null }, tickets },
      ...(receipt ? { purchase: receipt } : {}) };
  }
  if (path === '/api/shop/speetto' || reveal) {
    if (reveal) await revealSpeetto(db, user, input!, now);
    const purchase = method === 'POST' && !reveal ? await buySpeetto(db, user, input!, now) : undefined;
    // Only today's tickets are listed; older ones are finished business.
    const rows = (await db.prepare("SELECT * FROM shop_purchases WHERE user_id = ? AND date = ? AND kind = 'speetto' ORDER BY created_at DESC, id")
      .bind(user.id, kstDate(now)).all<PurchaseRow>()).results;
    return { ...await readShopState(db, user, now), speetto: { tickets: rows.map(speettoTicket) }, ...(purchase ? { purchase: speettoTicket(purchase) } : {}) };
  }
  if (path === '/api/shop/slot') {
    const receipt = method === 'POST' ? await spinSlot(db, user, input!, now) : undefined;
    const rows = (await db.prepare(`SELECT * FROM slot_spins WHERE user_id = ? AND date >= ?
      ORDER BY date DESC, created_at DESC, id DESC LIMIT ?`)
      .bind(user.id, recentPurchaseDate(now), SLOT_RULES.historyLimit).all<SlotRow>()).results;
    return { ...await readShopState(db, user, now), slot: { recent: rows.map(slotSpin) }, ...(receipt ? { spin: slotSpin(receipt) } : {}) };
  }
  throw new ShopError(404, 'NOT_FOUND', '요청한 상점 기능이 없어요.');
}
