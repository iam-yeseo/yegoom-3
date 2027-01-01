import { ANNOUNCEMENT_RULES, DAILY_FREE, PLAY_RULES, playClosed, KUJI_RULES, LOTTO_RULES, MAX_TICKET_BATCH, SHOP_HISTORY_DAYS, SPEETTO_RULES, SLOT_RULES, lottoDrawAt, lottoPrize, lottoRank } from '../shared/balance';
import { dayLimits, kujiEvent, kujiPrice, outsideHours, shopPrice, type KujiEvent } from '../shared/shop-rules';
import type { DailyFreeLeft, Inventory, KujiDraw, KujiGrade, KujiPurchase, KujiResponse, KujiState, KujiSummary, LottoNotice, LottoResponse, LottoTicket, ShopKind, ShopPayment, ShopState, SpeettoResponse, SpeettoSymbol, SpeettoTicket, SlotResponse, SlotSpin, SlotSymbol } from '../shared/types';
import { lottoLines, ticketRequestId } from '../shared/tickets';
import { slotResult } from '../shared/slot';
import { rulesAt } from '../shared/live';
import { KUJI_MAX_SIZE, kujiSize, nextKujiTemplate, storedKujiTemplate, type KujiTemplate } from '../shared/kuji';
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
interface LaneRow extends BoardRow { sold: number; opened: number }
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
/** Older requests chose a payment automatically. A new request may fall back
 * to gold only within the confirmed amount, checked alongside the balance. */
export function goldAllowed(input: Record<string, unknown>, price: number): boolean {
  const max = input.maxGold;
  if (max === undefined) return true;
  if (typeof max !== 'number' || !Number.isSafeInteger(max) || max < 0) {
    throw new ShopError(400, 'INVALID_PAYMENT', '결제할 골드를 확인해 주세요.');
  }
  return max >= price;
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
// The day's limits are those at its 0시; what was used is counted inside the conditional purchase statement.
const freeLimits = (date: string): DailyFreeLeft => ({ ...rulesAt(DAILY_FREE, kstTimestamp(date, '00:00:00')) });
export const freeSourceSql = 'CROSS JOIN (SELECT ? AS freeDate, ? AS limits) allowance';
export const freeBindings = (date: string) => [date, JSON.stringify(freeLimits(date))] as const;
export const freeRemainingSql = (kind: keyof DailyFreeLeft) =>
  `MAX(0, json_extract(allowance.limits, '$.${kind}') - ${FREE_USED_SQL[kind].replace('date = ?', 'date = allowance.freeDate')})`;

export function dayWindow(now: Date): { date: string; start: number; end: number } {
  const date = kstDate(now);
  const start = kstTimestamp(date, '00:00:00');
  return { date, start, end: start + 86_400_000 };
}
function targetDrawDate(now: Date): string {
  const today = kstDate(now);
  return now.getTime() < lottoDrawAt(today) ? today : kstDate(new Date(now.getTime() + 86_400_000));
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
function requireOpenPlay(now: Date, kind: ShopKind): void {
  if (playClosed(now.getTime())) throw new ShopError(409, 'PLAY_CLOSED', PLAY_RULES.closedMessage);
  requireSelling(now, kind);
}
/** The hours the operator sells a product. Like the close, this only ever refuses a new purchase. */
export function requireSelling(now: Date, kind: ShopKind): void {
  const closed = outsideHours(kind, now.getTime());
  if (closed) throw new ShopError(409, 'NOT_ON_SALE', closed);
}
export const PRICE_CHANGED = '가격이 바뀌었어요. 새로고침하고 가격을 다시 확인해 주세요.';
/** How many were sold on the KST day `?`: kuji tickets, or what was paid for with gold. */
const SOLD: Record<ShopKind, (mine: string) => string> = {
  kuji: mine => `(SELECT COUNT(*) FROM kuji_claims c JOIN shop_purchases s ON s.id = c.purchase_id WHERE s.date = ?${mine && ` AND s.user_id = ${mine}`})`,
  lotto: mine => `(SELECT COUNT(*) FROM shop_purchases s WHERE s.kind = 'lotto' AND s.payment = 'gold' AND s.free = 0 AND s.date = ?${mine && ` AND s.user_id = ${mine}`})`,
  speetto: mine => `(SELECT COUNT(*) FROM shop_purchases s WHERE s.kind = 'speetto' AND s.payment = 'gold' AND s.free = 0 AND s.date = ?${mine && ` AND s.user_id = ${mine}`})`,
  slot: mine => `(SELECT COUNT(*) FROM slot_spins s WHERE s.free = 0 AND s.date = ?${mine && ` AND s.user_id = ${mine}`})`,
  tag: mine => `(SELECT COUNT(*) FROM nickname_tags s WHERE s.payment = 'gold' AND s.date = ?${mine && ` AND s.user_id = ${mine}`})`,
};
/** ` AND …` for a purchase statement whose user is `mine`, and its bindings. Empty while there is no limit. */
export function withinLimits(kind: ShopKind, mine: string, date: string, quantity: number): { sql: string; args: (string | number)[] } {
  const limits = dayLimits(kind), parts = [[limits.mine, mine], [limits.all, '']] as const;
  const used = parts.filter(([max]) => max > 0);
  return { sql: used.map(([, whose]) => ` AND ${SOLD[kind](whose)} + ? <= ?`).join(''), args: used.flatMap(([max]) => [date, quantity, max]) };
}
/** After a refused purchase: says which limit it was, if it was one. */
export async function explainLimits(db: D1Database, kind: ShopKind, userId: string, date: string, quantity: number): Promise<void> {
  const { mine, all } = dayLimits(kind);
  if (!mine && !all) return;
  const sold = await db.prepare(`SELECT ${SOLD[kind]('me.id')} AS mine, ${SOLD[kind]('')} AS everyone FROM (SELECT ? AS id) me`).bind(date, date, userId).first<{ mine: number; everyone: number }>();
  const unit = kind === 'slot' || kind === 'tag' ? '번' : '장';
  if (all && (sold?.everyone ?? 0) + quantity > all) throw new ShopError(409, 'SOLD_OUT', sold!.everyone >= all ? '오늘 준비한 수량이 모두 나갔어요.' : `오늘은 ${all - sold!.everyone}${unit} 남았어요.`);
  if (mine && (sold?.mine ?? 0) + quantity > mine) throw new ShopError(409, 'DAILY_LIMIT', sold!.mine >= mine ? `오늘 살 수 있는 ${mine}${unit}을 모두 샀어요.` : `오늘은 ${mine - sold!.mine}${unit} 더 살 수 있어요.`);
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
type FreeRow = DailyFreeLeft;
const freeColumns = (Object.keys(FREE_USED_SQL) as (keyof DailyFreeLeft)[])
  .map(kind => `${FREE_USED_SQL[kind].replace('u.id', 'me.id')} AS ${kind}`).join(', ');
function freeState(row: FreeRow | null, player: boolean, date: string) {
  const dailyFreeLimits = freeLimits(date);
  const left = (kind: keyof DailyFreeLeft) => player ? Math.max(0, dailyFreeLimits[kind] - (row?.[kind] ?? 0)) : 0;
  return { dailyFreeLimits, dailyFree: { lotto: left('lotto'), speetto: left('speetto'), slot: left('slot'), tag: left('tag') } };
}

/** Wallet, tickets, and today's free uses and limits in one statement. */
export async function readShopState(db: D1Database, user: ShopUser, now: Date): Promise<ShopState> {
  const date = kstDate(now);
  const row = await db.prepare(`SELECT COALESCE(b.gold, 0) AS gold, COALESCE(b.lotto_tickets, 0) AS lottoTickets,
      COALESCE(b.speetto_tickets, 0) AS speettoTickets, COALESCE(b.tag_tickets, 0) AS tagTickets,
      ${freeColumns}
    FROM (SELECT ? AS id) me LEFT JOIN user_balances b ON b.user_id = me.id`)
    .bind(date, date, date, date, user.id).first<Inventory & FreeRow & { gold: number }>();
  const player = user.role === 'player';
  const { dailyFree: free, dailyFreeLimits: freeLimits } = freeState(row, player, date);
  return { gold: row?.gold ?? 0, inventory: { lottoTickets: row?.lottoTickets ?? 0, speettoTickets: row?.speettoTickets ?? 0, tagTickets: row?.tagTickets ?? 0 },
    free, freeLimits, canPurchase: player, serverTime: now.toISOString() };
}

export async function readDailyShopState(db: D1Database, user: ShopUser, now: Date) {
  const date = kstDate(now);
  const row = await db.prepare(`SELECT ${freeColumns} FROM (SELECT ? AS id) me`)
    .bind(date, date, date, date, user.id).first<FreeRow>();
  return { ...freeState(row, user.role === 'player', date), kujiNextPrice: shopPrice('kuji') };
}

function chargeGold(db: D1Database, attempt: string, kind: ShopKind): D1PreparedStatement {
  const reason = kind === 'kuji' ? '예굼쿠지 구매' : kind === 'lotto' ? '데일리 로또 구매' : '스피또 구매';
  return db.prepare(`INSERT OR IGNORE INTO ledger (id, user_id, currency, amount, reason, reference, created_at)
    SELECT ?, user_id, 'gold', -cost, ?, 'buy:' || kind || ':' || user_id || ':' || request_id, created_at
    FROM shop_purchases WHERE id = ? AND payment = 'gold' AND cost > 0`).bind(crypto.randomUUID(), reason, attempt);
}
function grantGold(db: D1Database, attempt: string, amount: number, reason: string, reference: string): D1PreparedStatement {
  return db.prepare(`INSERT OR IGNORE INTO ledger (id, user_id, currency, amount, reason, reference, created_at)
    SELECT ?, user_id, 'gold', ?, ?, ?, created_at FROM shop_purchases WHERE id = ?`)
    .bind(crypto.randomUUID(), amount, reason, reference, attempt);
}

const boardTemplate = (board: BoardRow) => storedKujiTemplate(board.rewards_json);
/** Ordinary boards and each event's boards are two rows of boards: one waits while the other is on sale. */
const inLane = (event: KujiEvent | null) => `json_extract(rewards_json, '$.event') ${event ? '= ?' : 'IS NULL'}`;
const laneArgs = (event: KujiEvent | null) => event ? [event.id] : [];
const newestBoard = (db: D1Database, event: KujiEvent | null) => db.prepare(`SELECT b.id, b.grades, b.rewards_json,
    (SELECT COUNT(*) FROM kuji_claims WHERE board_id = b.id) AS sold, ${event ? `(SELECT COUNT(*) FROM kuji_boards WHERE ${inLane(event)})` : '1'} AS opened
  FROM kuji_boards b WHERE ${inLane(event)} ORDER BY b.id DESC LIMIT 1`).bind(...laneArgs(event), ...laneArgs(event)).first<LaneRow>();
const cellsOf = (board: BoardRow) => (JSON.parse(board.grades) as KujiGrade[]).length;
/** What is on sale: the event while it has tickets or another board to open, otherwise the ordinary board. */
async function onSale(db: D1Database, now: Date): Promise<{ event: KujiEvent | null; board: LaneRow | null; open: boolean }> {
  const event = kujiEvent(now.getTime()), board = event && await newestBoard(db, event);
  const open = Boolean(board && board.sold < cellsOf(board));
  if (event && (open || (board?.opened ?? 0) < event.boards)) return { event, board, open };
  const usual = await newestBoard(db, null);
  return { event: null, board: usual, open: Boolean(usual && usual.sold < cellsOf(usual)) };
}
/** Bounded by the current board's indexed claims; never creates a board. */
export async function readKujiSummary(db: D1Database, now: Date): Promise<KujiSummary> {
  const { event, board, open } = await onSale(db, now), next: KujiTemplate = event?.template ?? nextKujiTemplate();
  const template = board && (open || !event) ? boardTemplate(board) : next;
  return { boardId: board?.id ?? null, remaining: board && (open || !event) ? cellsOf(board) - board.sold : kujiSize(next), nextPrice: kujiPrice(template),
    ...(template.name ? { name: template.name } : {}) };
}

async function ensureBoard(db: D1Database, now: Date): Promise<BoardRow> {
  const { event, board, open } = await onSale(db, now);
  if (board && open) return board;
  const template = event?.template ?? nextKujiTemplate();
  const grades = shuffled(template.grades.flatMap(tier => Array<KujiGrade>(tier.count).fill(tier.grade)));
  // Two readers may open the next board at once. The first one's tickets and rewards stand together.
  await db.prepare(`INSERT OR IGNORE INTO kuji_boards (id, grades, created_at, rewards_json)
    SELECT COALESCE((SELECT MAX(id) FROM kuji_boards), 0) + 1, ?, ?, ?
    WHERE NOT EXISTS (SELECT 1 FROM kuji_boards b WHERE b.id = (SELECT MAX(id) FROM kuji_boards WHERE ${inLane(event)})
      AND (SELECT COUNT(*) FROM kuji_claims WHERE board_id = b.id) < json_array_length(b.grades))
      ${event ? `AND (SELECT COUNT(*) FROM kuji_boards WHERE ${inLane(event)}) < ?` : ''}`)
    .bind(JSON.stringify(grades), now.toISOString(), JSON.stringify(template), ...laneArgs(event), ...(event ? [event.id, event.boards] : [])).run();
  return (await newestBoard(db, event))!;
}
async function readKuji(db: D1Database, user: ShopUser, now: Date, board?: BoardRow): Promise<KujiState> {
  board ??= await ensureBoard(db, now);
  const grades = JSON.parse(board.grades) as KujiGrade[], rewards = boardTemplate(board);
  // The board's claims are read once with their purchase, so the recent-draw
  // list costs no extra statement: it is the same rows grouped by purchase.
  const [claims, purchasedToday] = await Promise.all([
    db.prepare(`SELECT c.position, p.id, p.user_id, p.created_at, p.last_one FROM kuji_claims c JOIN shop_purchases p ON p.id = c.purchase_id
      WHERE c.board_id = ? ORDER BY p.created_at DESC, p.id, c.position`)
      .bind(board.id).all<{ position: number; id: string; user_id: string; created_at: string; last_one: number }>(),
    db.prepare('SELECT COUNT(*) AS count FROM kuji_claims c JOIN shop_purchases p ON p.id = c.purchase_id WHERE p.user_id = ? AND p.date = ?')
      .bind(user.id, kstDate(now)).first<number>('count'),
  ]);
  const remainingByGrade = Object.fromEntries(rewards.grades.map(tier => [tier.grade, tier.count])) as Record<KujiGrade, number>;
  const claimed = new Map(claims.results.map(claim => [claim.position, claim.user_id]));
  for (const claim of claims.results) remainingByGrade[grades[claim.position]!]--;
  const recent: KujiDraw[] = [];
  for (const claim of claims.results) {
    const last = recent[recent.length - 1];
    if (last?.id === claim.id) last.cells.push({ position: claim.position, grade: grades[claim.position]! });
    else if (recent.length < KUJI_RULES.historyLimit) recent.push({ id: claim.id, userId: claim.user_id, createdAt: claim.created_at, lastOne: Boolean(claim.last_one),
      cells: [{ position: claim.position, grade: grades[claim.position]! }] });
  }
  return { boardId: board.id, rewards, remaining: grades.length - claims.results.length, remainingByGrade,
    purchasedToday: purchasedToday ?? 0, nextPrice: kujiPrice(rewards), recent,
    cells: grades.map((grade, position) => ({ position, grade: claimed.has(position) ? grade : null, buyerId: claimed.get(position) ?? null })) };
}
function kujiReceipt(row: PurchaseRow): KujiPurchase {
  const outcome = JSON.parse(row.outcome) as Omit<KujiPurchase, 'requestId' | 'cost' | 'lastOne' | 'lastOneGold' | 'lastOneScore'> & { lastOneGold?: number; lastOneScore?: number };
  // Pre-migration receipts lack the bonus field. A configured zero must stay zero.
  const lastOneGold = row.last_one ? outcome.lastOneGold ?? storedKujiTemplate(null).lastOneGold : 0;
  const lastOneScore = row.last_one ? outcome.lastOneScore ?? 0 : 0;
  return { ...outcome, requestId: row.request_id, cost: row.cost, lastOne: Boolean(row.last_one), lastOneGold, lastOneScore,
    reward: { ...outcome.reward, gold: outcome.reward.gold + lastOneGold, score: outcome.reward.score + lastOneScore } };
}
async function buyKuji(db: D1Database, user: ShopUser, input: Record<string, unknown>, now: Date): Promise<PurchaseRow> {
  const id = requestId(input);
  if (!Number.isSafeInteger(input.boardId) || Number(input.boardId) < 1 || !Array.isArray(input.positions) || input.positions.length < 1 || input.positions.length > KUJI_MAX_SIZE
    || input.positions.some(position => !Number.isInteger(position) || position < 0 || position >= KUJI_MAX_SIZE)
    || new Set(input.positions).size !== input.positions.length) throw new ShopError(400, 'INVALID_KUJI_SELECTION', '구매할 쿠지를 다시 골라 주세요.');
  const positions = [...input.positions as number[]].sort((left, right) => left - right);
  const payload = JSON.stringify({ boardId: input.boardId, positions });
  const previous = await previousPurchase(db, user, id, 'kuji', payload);
  if (previous) return previous;
  requireOpenPlay(now, 'kuji');
  if (KUJI_RULES.orderMax && positions.length > KUJI_RULES.orderMax) throw new ShopError(409, 'ORDER_LIMIT', `한 번에 ${KUJI_RULES.orderMax}장까지 뽑을 수 있어요.`);
  const board = await ensureBoard(db, now);
  // Older tabs showed a lower price. Never charge a new order without the displayed total.
  // Existing receipts above are replayed at their original price, including pre-update requests.
  const cost = positions.length * kujiPrice(boardTemplate(board));
  if (board.id === input.boardId && input.expectedCost !== cost) throw new ShopError(409, 'KUJI_PRICE_CHANGED', '쿠지 가격이 바뀌었어요. 새로고침 후 다시 골라 주세요.');
  if (board.id !== input.boardId) throw new ShopError(409, 'BOARD_CHANGED', '새 쿠지판이 열렸어요. 다시 골라 주세요.');
  const grades = JSON.parse(board.grades) as KujiGrade[];
  if (positions.at(-1)! >= grades.length) throw new ShopError(400, 'INVALID_KUJI_SELECTION', '구매할 쿠지를 다시 골라 주세요.');
  const cells = positions.map(position => ({ position, grade: grades[position]! }));
  const rewards = boardTemplate(board);
  const reward = { gold: 0, score: 0, lottoTickets: 0, speettoTickets: 0, tagTickets: 0 };
  for (const cell of cells) {
    const tier = rewards.grades.find(value => value.grade === cell.grade)!;
    reward.gold += tier.gold; reward.score += tier.score; reward.lottoTickets += tier.lottoTickets; reward.speettoTickets += tier.speettoTickets; reward.tagTickets += tier.tagTickets ?? 0;
  }
  const attempt = crypto.randomUUID();
  const window = dayWindow(now), limits = withinLimits('kuji', 'u.id', window.date, positions.length);
  const writes = [db.prepare(`
    INSERT OR IGNORE INTO shop_purchases (id, user_id, request_id, kind, request_payload, payment, cost, date, created_at, outcome, last_one)
    SELECT ?, u.id, ?, 'kuji', ?, 'gold', ?, ?, ?, ?,
      (SELECT COUNT(*) FROM kuji_claims WHERE board_id = ?) + ? = ?
    FROM users u WHERE u.id = ? AND u.role = 'player' AND u.active = 1
      AND unixepoch('now') * 1000 >= ? AND unixepoch('now') * 1000 < ?
      AND COALESCE((SELECT gold FROM user_balances WHERE user_id = u.id), 0) >= ?
      AND NOT EXISTS (SELECT 1 FROM kuji_claims WHERE board_id = ? AND position IN (SELECT value FROM json_each(?)))${limits.sql}`)
    .bind(attempt, id, payload, cost, window.date, now.toISOString(), JSON.stringify({ boardId: board.id, cells, reward, lastOneGold: rewards.lastOneGold, lastOneScore: rewards.lastOneScore }), board.id, positions.length, grades.length,
      user.id, window.start, window.end, cost, board.id, JSON.stringify(positions), ...limits.args),
    chargeGold(db, attempt, 'kuji'),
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
  if (reward.tagTickets) writes.push(db.prepare(`INSERT OR IGNORE INTO tag_ticket_ledger (id, user_id, amount, reason, reference, created_at)
    SELECT ?, user_id, ?, '예굼쿠지 등급 보상', ?, created_at FROM shop_purchases WHERE id = ?`)
    .bind(crypto.randomUUID(), reward.tagTickets, `kuji:tag_ticket:${attempt}`, attempt));
  if (rewards.lastOneScore) writes.push(db.prepare(`INSERT OR IGNORE INTO ledger (id, user_id, currency, amount, reason, reference, created_at, week_start)
    SELECT ?, user_id, 'score', ?, '예굼쿠지 라스트원', ?, created_at, ? FROM shop_purchases WHERE id = ? AND last_one = 1`)
    .bind(crypto.randomUUID(), rewards.lastOneScore, `kuji:last:score:${board.id}`, weekStart(now), attempt));
  if (rewards.lastOneGold) writes.push(db.prepare(`INSERT OR IGNORE INTO ledger (id, user_id, currency, amount, reason, reference, created_at)
    SELECT ?, user_id, 'gold', ?, '예굼쿠지 라스트원', ?, created_at FROM shop_purchases WHERE id = ? AND last_one = 1`)
    .bind(crypto.randomUUID(), rewards.lastOneGold, `kuji:last:${board.id}`, attempt));
  await db.batch(writes);
  const receipt = await previousPurchase(db, user, id, 'kuji', payload);
  if (receipt) return receipt;
  await explainLimits(db, 'kuji', user.id, window.date, positions.length);
  return rejectedPurchase(db, user, window.start, window.end);
}

export async function settleDueLotto(db: D1Database, now: Date): Promise<void> {
  const today = kstDate(now);
  const afterDraw = now.getTime() >= lottoDrawAt(today);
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
      .bind(date, JSON.stringify(numbers), now.toISOString(), lottoDrawAt(date));
  });
  if (missingDraws.length) await db.batch(missingDraws);
  // Read the persisted draw after INSERT OR IGNORE: another reader may have won
  // the race. One query covers every missed date without a per-date call loop.
  const tickets = (await db.prepare(`SELECT t.id, t.numbers, p.user_id, p.created_at, d.numbers AS winning_numbers
    FROM lotto_tickets t JOIN shop_purchases p ON p.id = t.id JOIN lotto_draws d ON d.date = t.draw_date
    WHERE t.settled_at IS NULL AND t.draw_date IN (SELECT value FROM json_each(?))`)
    .bind(JSON.stringify(dates.map(date => date.draw_date)))
    .all<{ id: string; numbers: string; user_id: string; created_at: string; winning_numbers: string }>()).results;
  const writes: D1PreparedStatement[] = [];
  for (const ticket of tickets) {
    const winning = JSON.parse(ticket.winning_numbers) as number[];
    const matches = (JSON.parse(ticket.numbers) as number[]).filter(number => winning.includes(number)).length;
    const prize = lottoPrize(matches, ticket.created_at);
    const rank = lottoRank(matches, ticket.created_at);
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

function lottoNumbers(values: unknown): number[] {
  if (!Array.isArray(values) || values.length !== LOTTO_RULES.pickCount
    || values.some(value => !Number.isInteger(value) || value < 1 || value > LOTTO_RULES.maxNumber)
    || new Set(values).size !== LOTTO_RULES.pickCount) throw new ShopError(400, 'INVALID_LOTTO_NUMBERS', '서로 다른 로또 번호를 골라 주세요.');
  return [...values].sort((left, right) => left - right);
}
function speettoOutcome() {
  const roll = randomInt(100), { winPercent, pairPercent } = SPEETTO_RULES, pairs = pairPercent > 0;
  const won = roll < winPercent, pair = !won && roll < winPercent + pairPercent;
  const characters = SPEETTO_RULES.characters;
  const first = randomInt(characters.length);
  const cells: SpeettoSymbol[] = won ? Array<SpeettoSymbol>(3).fill(characters[first]!)
    : [characters[first]!, characters[randomInt(characters.length)]!, characters[randomInt(characters.length)]!];
  if (!won && cells.every(cell => cell === cells[0])) cells[2] = characters[(first + 1 + randomInt(characters.length - 1)) % characters.length]!;
  // While a pair wins, every other ticket shows three different characters.
  if (!won && pairs) {
    const others = shuffled(characters.filter(character => character !== characters[first]));
    cells.splice(0, 3, ...pair ? shuffled([characters[first]!, characters[first]!, others[0]!]) : [characters[first]!, others[0]!, others[1]!]);
  }
  return { cells, won: won || pair, prize: won ? SPEETTO_RULES.prize : pair ? SPEETTO_RULES.pairPrize : 0 };
}

/** One request buys one or more individual tickets. The first row owns the
 * request ID; later rows have reserved suffixes. The same suffixes on a fresh
 * attempt UUID keep the purchase ordered and gate every debit, payout and draw
 * entry on this attempt having actually inserted the rows. */
async function buyTickets(db: D1Database, user: ShopUser, kind: 'lotto' | 'speetto', input: Record<string, unknown>, now: Date): Promise<string[]> {
  const id = requestId(input); const method = payment(input);
  const quantity = input.quantity === undefined ? 1 : input.quantity;
  if (typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity < 1 || quantity > MAX_TICKET_BATCH
    || (quantity > 1 && method !== 'ticket')) throw new ShopError(400, 'INVALID_QUANTITY', '사용할 이용권 수량을 확인해 주세요.');
  const reveal = input.reveal === true;
  if (input.reveal !== undefined && (typeof input.reveal !== 'boolean' || kind !== 'speetto' || (reveal && method !== 'ticket'))) {
    throw new ShopError(400, 'INVALID_REVEAL', '바로 긁기는 스피또 이용권으로만 할 수 있어요.');
  }
  const numbers = kind === 'lotto' ? lottoNumbers(input.numbers) : undefined;
  // Preserve old single-ticket payloads, including the legacy 'free' method.
  const payload = JSON.stringify({ numbers, payment: method, quantity: quantity > 1 ? quantity : undefined, reveal: reveal || undefined });
  const ticketIds = (attempt: string) => Array.from({ length: quantity }, (_, i) => ticketRequestId(attempt, i));
  const previous = await previousPurchase(db, user, id, kind, payload);
  if (previous) return ticketIds(previous.id);
  requireOpenPlay(now, kind);

  const { date, start, end } = dayWindow(now);
  const drawDate = targetDrawDate(now);
  const drawAt = lottoDrawAt(drawDate);
  // A ticket for tomorrow is sold from the moment today's numbers are drawn.
  const from = numbers && drawDate !== date ? lottoDrawAt(date) : start;
  const until = numbers ? Math.min(end, drawAt) : end;
  const price = shopPrice(kind);
  if (method === 'gold' && !goldAllowed(input, price)) throw new ShopError(409, 'PRICE_CHANGED', PRICE_CHANGED);
  const ids = ticketIds(crypto.randomUUID());
  const outcomes = numbers ? lottoLines(numbers, quantity, randomInt).map(line => ({ drawDate, numbers: line }))
    : Array.from({ length: quantity }, speettoOutcome);
  const rows = outcomes.map((outcome, i) => ({ id: ids[i], requestId: ticketRequestId(id, i), outcome }));

  // Decide funding once inside the insert. If another session already bought
  // this order or spent the tickets, no rows are inserted. Free uses are still
  // zero-cost gold rows marked free, followed by owned tickets, never paid gold.
  const limits = method === 'gold' ? withinLimits(kind, 'u.id', date, quantity) : { sql: '', args: [] };
  const funded = method === 'ticket' ? 'daily + owned >= ?' : method === 'free' ? 'daily >= ?' : 'gold >= ?';
  const writes = [db.prepare(`WITH wallet AS MATERIALIZED (
      SELECT u.id, ${freeRemainingSql(kind)} AS daily, COALESCE(b.${kind}_tickets, 0) AS owned, COALESCE(b.gold, 0) AS gold
      FROM users u LEFT JOIN user_balances b ON b.user_id = u.id ${freeSourceSql}
      WHERE u.id = ? AND u.role = 'player' AND u.active = 1
        AND unixepoch('now') * 1000 >= ? AND unixepoch('now') * 1000 < ?
        AND NOT EXISTS (SELECT 1 FROM shop_purchases WHERE user_id = u.id AND request_id = ?)${limits.sql}
    )
    INSERT INTO shop_purchases (id, user_id, request_id, kind, request_payload, payment, cost, date, created_at, outcome, free, revealed_at)
    SELECT json_extract(t.value, '$.id'), w.id, json_extract(t.value, '$.requestId'), ?, ?,
      CASE WHEN ? = 'ticket' AND t.key >= daily THEN 'ticket' ELSE 'gold' END, ?, ?, ?, json_extract(t.value, '$.outcome'),
      ? != 'gold' AND t.key < daily, ?
    FROM wallet w, json_each(?) t WHERE ${funded}`)
    .bind(...freeBindings(date), user.id, from, until, id, ...limits.args, kind, payload, method, method === 'gold' ? price : 0,
      date, now.toISOString(), method, reveal ? now.toISOString() : null, JSON.stringify(rows), method === 'gold' ? price : quantity)];

  if (method === 'gold') writes.push(chargeGold(db, ids[0]!, kind));
  if (method === 'ticket') writes.push(db.prepare(`INSERT INTO inventory_ledger (id, user_id, item, amount, reason, reference, created_at)
    SELECT id, user_id, ?, -1, ?, 'use:' || kind || ':' || user_id || ':' || request_id, created_at
    FROM shop_purchases WHERE id IN (SELECT value FROM json_each(?)) AND payment = 'ticket'`)
    .bind(`${kind}_ticket`, kind === 'lotto' ? '데일리 로또 구매' : '스피또 구매', JSON.stringify(ids)));
  if (kind === 'lotto') {
    writes.push(db.prepare(`INSERT INTO lotto_tickets (id, draw_date, numbers)
      SELECT id, ?, json_extract(outcome, '$.numbers') FROM shop_purchases WHERE id IN (SELECT value FROM json_each(?))`)
      .bind(drawDate, JSON.stringify(ids)));
  } else {
    const winners = rows.filter(({ outcome }) => 'won' in outcome && outcome.won).map(row => row.id);
    if (winners.length) writes.push(db.prepare(`INSERT INTO ledger (id, user_id, currency, amount, reason, reference, created_at)
      SELECT id, user_id, 'gold', json_extract(outcome, '$.prize'), '스피또 당첨', 'speetto:prize:' || id, created_at
      FROM shop_purchases WHERE id IN (SELECT value FROM json_each(?)) AND json_extract(outcome, '$.prize') > 0`).bind(JSON.stringify(winners)),
      notifyPrize(db, 'speetto', rows.filter(({ outcome }) => 'won' in outcome && outcome.won && new Set(outcome.cells).size === 1).map(row => row.id).map(ticket => `speetto:prize:${ticket}`), null));
  }
  await db.batch(writes);
  const receipt = await previousPurchase(db, user, id, kind, payload);
  if (receipt) return ticketIds(receipt.id);
  if (method === 'gold') await explainLimits(db, kind, user.id, date, quantity);
  return rejectedPurchase(db, user, from, until);
}

/** Normal receipts come from the already loaded history. An explicit retry
 * after the history window still returns every purchased ticket in order. */
async function ticketReceipts<T extends { id: string }>(ids: string[], tickets: T[], readOlder: () => Promise<T[]>) {
  if (!ids.length) return {};
  const selected = new Set(ids);
  const recent = tickets.filter(ticket => selected.has(ticket.id));
  const purchases = recent.length === ids.length ? recent : await readOlder();
  return { purchase: purchases[0], ...(purchases.length > 1 ? { purchases } : {}) };
}
function lottoTicket(row: LottoRow): LottoTicket {
  return { id: row.id, requestId: row.request_id, purchaseDate: row.date, createdAt: row.created_at, drawDate: row.draw_date, numbers: JSON.parse(row.numbers) as number[], payment: row.free ? 'free' : row.payment, cost: row.cost,
    winningNumbers: row.winning_numbers == null ? null : JSON.parse(row.winning_numbers) as number[], matches: row.matches, rank: row.rank, prize: row.prize };
}
function visibleLottoTicket(row: LottoRow, now: Date): LottoTicket {
  return lottoTicket(lottoDrawAt(row.draw_date) <= now.getTime()
    ? row : { ...row, winning_numbers: null, matches: null, rank: null, prize: null });
}
async function readLottoTickets(db: D1Database, userId: string, now: Date, ids?: string[]): Promise<LottoTicket[]> {
  const rows = (await db.prepare(`SELECT p.*, t.draw_date, t.numbers, t.matches, t.rank, t.prize, d.numbers AS winning_numbers
    FROM shop_purchases p JOIN lotto_tickets t ON t.id = p.id LEFT JOIN lotto_draws d ON d.date = t.draw_date
    WHERE p.user_id = ? AND ${ids ? 'p.id IN (SELECT value FROM json_each(?))' : 'p.date >= ?'} AND p.kind = 'lotto' ORDER BY p.created_at DESC, p.id`)
    .bind(userId, ids ? JSON.stringify(ids) : recentPurchaseDate(now)).all<LottoRow>()).results;
  return rows.map(row => visibleLottoTicket(row, now));
}

/** Today's draw, independent of the purchase-date history window. A notice
 * never needs to load individual tickets or historical purchases. */
export async function readLottoNotice(db: D1Database, userId: string, now: Date): Promise<LottoNotice | null> {
  const today = kstDate(now);
  if (now.getTime() < lottoDrawAt(today)) return null;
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
async function readSpeettoTickets(db: D1Database, userId: string, now: Date, ids?: string[]): Promise<SpeettoTicket[]> {
  const rows = (await db.prepare(`SELECT * FROM shop_purchases
    WHERE user_id = ? AND ${ids ? 'id IN (SELECT value FROM json_each(?))' : 'date = ?'} AND kind = 'speetto' ORDER BY created_at DESC, id`)
    .bind(userId, ids ? JSON.stringify(ids) : kstDate(now)).all<PurchaseRow>()).results;
  return rows.map(speettoTicket);
}

/** Mark only the requested tickets as scratched, and only if all belong to
 * this player. Repeating a reveal keeps the original timestamp and pays nothing. */
async function revealSpeetto(db: D1Database, user: ShopUser, input: Record<string, unknown>, now: Date): Promise<void> {
  const ids = input.ticketIds === undefined ? [input.ticketId] : input.ticketIds;
  if ((input.ticketId !== undefined && input.ticketIds !== undefined) || !Array.isArray(ids) || !ids.length || ids.length > MAX_TICKET_BATCH
    || ids.some(id => typeof id !== 'string' || !id || id.length > 128) || new Set(ids).size !== ids.length) {
    throw new ShopError(400, 'INVALID_TICKET', '긁을 스피또를 확인해 주세요.');
  }
  const result = await db.prepare(`WITH mine AS MATERIALIZED (
      SELECT id FROM shop_purchases WHERE id IN (SELECT value FROM json_each(?)) AND user_id = ? AND kind = 'speetto'
    )
    UPDATE shop_purchases SET revealed_at = COALESCE(revealed_at, ?)
    WHERE id IN (SELECT id FROM mine) AND (SELECT COUNT(*) FROM mine) = ?`)
    .bind(JSON.stringify(ids), user.id, now.toISOString(), ids.length).run();
  if (!result.meta.changes) throw new ShopError(404, 'TICKET_NOT_FOUND', '내가 산 스피또가 아니에요.');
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
  const previous = await previousSlotSpin(db, user.id, id);
  if (previous) return previous;
  const allowGold = goldAllowed(input, shopPrice('slot')) && input.free !== true;
  requireOpenPlay(now, 'slot');
  const result = slotResult(randomInt);
  const attempt = crypto.randomUUID();
  const window = dayWindow(now);
  const freeLeft = `${freeRemainingSql('slot')} > 0`, price = shopPrice('slot'), limits = withinLimits('slot', 'u.id', window.date, 1);
  const writes = [
    db.prepare(`INSERT OR IGNORE INTO slot_spins (id, user_id, request_id, cost, reels, prize, date, created_at, free)
      SELECT ?, u.id, ?, ?, ?, ?, ?, ?, CASE WHEN ${freeLeft} THEN 1 ELSE 0 END FROM users u ${freeSourceSql}
      WHERE u.id = ? AND u.role = 'player' AND u.active = 1
        AND unixepoch('now') * 1000 >= ? AND unixepoch('now') * 1000 < ?
        AND (${freeLeft} OR (? = 1 AND COALESCE((SELECT gold FROM user_balances WHERE user_id = u.id), 0) >= ?${limits.sql}))`)
      .bind(attempt, id, price, JSON.stringify(result.reels), result.prize, window.date, now.toISOString(),
        ...freeBindings(window.date), user.id, window.start, window.end, Number(allowGold), price, ...limits.args),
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
  if (allowGold) await explainLimits(db, 'slot', user.id, window.date, 1);
  if (!allowGold) throw new ShopError(409, 'NO_FREE_LEFT', '오늘 이용권을 모두 썼어요. 골드 가격을 확인하고 다시 눌러 주세요.');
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
    const ids = method === 'POST' ? await buyTickets(db, user, 'lotto', input!, now) : [];
    const tickets = await readLottoTickets(db, user.id, now);
    const receipt = await ticketReceipts(ids, tickets, () => readLottoTickets(db, user.id, now, ids));
    const today = kstDate(now);
    const draw = now.getTime() >= lottoDrawAt(today)
      ? await db.prepare('SELECT numbers FROM lotto_draws WHERE date = ?').bind(today).first<{ numbers: string }>() : null;
    return { ...await readShopState(db, user, now), lotto: { targetDrawDate: targetDrawDate(now), todayDraw: { date: today, numbers: draw ? JSON.parse(draw.numbers) as number[] : null }, tickets },
      ...receipt };
  }
  if (path === '/api/shop/speetto' || reveal) {
    if (reveal) await revealSpeetto(db, user, input!, now);
    const ids = method === 'POST' && !reveal ? await buyTickets(db, user, 'speetto', input!, now) : [];
    const tickets = await readSpeettoTickets(db, user.id, now);
    const receipt = await ticketReceipts(ids, tickets, () => readSpeettoTickets(db, user.id, now, ids));
    return { ...await readShopState(db, user, now), speetto: { tickets }, ...receipt };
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
