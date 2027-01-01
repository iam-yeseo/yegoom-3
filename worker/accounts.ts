import { ACCOUNT_RULES, giftText, usernameProblem, validCorrection, validGift, type Account, type AccountRecord, type AccountRecords, type AccountsResponse, type GiftId } from '../shared/accounts';
import type { ArtKey } from '../shared/characters';
import { graphemeLength, normalizeNickname } from '../shared/profile';
import { requireAdminGrant, type AdminGrant } from './admin-grant';
import { auditRow } from './console';
import { hashPassword, hashToken } from './crypto';
import { weekStart } from './rules';

export class AccountError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}
interface Row {
  id: string; username: string; display_name: string; character: ArtKey | null; photo_version: number | null; active: number;
  rank_hidden: number; chat_off: number; temp_password_until: number | null; gold: number; speetto: number; lotto: number; tag: number; score: number;
  signed_in: number | null; seen: string | null; earned: string | null;
}
const HOUR = 3_600_000;

/** Every player, those suspended included. Each person costs a few index lookups and this week's score rows. */
export async function readAccounts(db: D1Database, now: Date): Promise<Account[]> {
  const rows = (await db.prepare(`SELECT u.id, u.username, u.display_name, u.character, u.active, u.rank_hidden, u.chat_off, u.temp_password_until,
      CASE WHEN EXISTS (SELECT 1 FROM user_photos WHERE user_id = u.id) THEN u.photo_version ELSE NULL END AS photo_version,
      COALESCE(b.gold, 0) AS gold, COALESCE(b.speetto_tickets, 0) AS speetto, COALESCE(b.lotto_tickets, 0) AS lotto, COALESCE(b.tag_tickets, 0) AS tag,
      COALESCE((SELECT SUM(amount) FROM ledger WHERE currency = 'score' AND week_start = ? AND user_id = u.id), 0) AS score,
      (SELECT MAX(created_at) FROM sessions WHERE user_id = u.id) AS signed_in, u.notifications_seen_at AS seen,
      (SELECT MAX(created_at) FROM ledger WHERE user_id = u.id) AS earned
    FROM users u LEFT JOIN user_balances b ON b.user_id = u.id WHERE u.role = 'player' ORDER BY u.active DESC, u.display_name, u.username`)
    .bind(weekStart(now)).all<Row>()).results;
  return rows.map(row => ({
    id: row.id, username: row.username, displayName: row.display_name, character: row.character, photoVersion: row.photo_version,
    gold: row.gold, score: row.score, tickets: { speetto: row.speetto, lotto: row.lotto, tag: row.tag },
    lastSeen: [row.signed_in === null ? null : new Date(row.signed_in).toISOString(), row.seen, row.earned].filter(at => at !== null).sort().at(-1) ?? null,
    suspended: !row.active, rankHidden: !!row.rank_hidden, chatOff: !!row.chat_off,
    temporaryUntil: row.temp_password_until === null ? null : new Date(row.temp_password_until).toISOString(),
  }));
}

export async function readAccountRecords(db: D1Database, id: string, currency: string | null, before: string | null): Promise<AccountRecords> {
  const cursor = before === null ? null : /^(\d{4}-\d{2}-\d{2}T[\d:.]+Z)\|([\w:#-]{1,200})$/.exec(before);
  if (cursor === undefined || (before !== null && !cursor) || (currency !== null && currency !== 'gold' && currency !== 'score')) throw new AccountError(400, 'INVALID_PAGE', '기록을 다시 불러와 주세요.');
  const page = ACCOUNT_RULES.recordPage;
  const rows = (await db.prepare(`SELECT id, currency, amount, reason, created_at AS createdAt FROM ledger
    WHERE user_id = ?1 AND (?2 IS NULL OR currency = ?2) AND (?3 IS NULL OR (created_at, id) < (?3, ?4)) ORDER BY created_at DESC, id DESC LIMIT ?5`)
    .bind(id, currency, cursor?.[1] ?? null, cursor?.[2] ?? null, page + 1).all<AccountRecord>()).results;
  const records = rows.slice(0, page), last = records.at(-1);
  return { records, nextBefore: rows.length > page && last ? `${last.createdAt}|${last.id}` : null };
}

const ACTIVE = "role = 'player' AND active = 1";
const requestKey = (value: unknown) => {
  if (typeof value !== 'string' || !/^[\w-]{8,64}$/.test(value)) throw new AccountError(400, 'INVALID_REQUEST', '화면을 새로고침한 뒤 다시 해 주세요.');
  return `account-${value}`;
};
const reasonOf = (value: unknown) => {
  const text = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  if (graphemeLength(text) > ACCOUNT_RULES.reasonMax) throw new AccountError(400, 'INVALID_REASON', `이유는 ${ACCOUNT_RULES.reasonMax}자까지 적을 수 있어요.`);
  return text;
};
// No letter or digit that could be read as another one.
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
/** Three groups of four: easy to pass on, and about 59 bits. */
function temporaryPassword(): string {
  const letters: string[] = [];
  while (letters.length < 12) for (const byte of crypto.getRandomValues(new Uint8Array(24))) if (byte < 248 && letters.length < 12) letters.push(ALPHABET[byte % ALPHABET.length]!);
  return [0, 4, 8].map(at => letters.slice(at, at + 4).join('')).join('-');
}
const saved = '(SELECT COUNT(*) FROM admin_changes WHERE id = ?) = 1';

/** What one request changes. The audit row goes first and decides whether anything else in the batch happens. */
async function commit(db: D1Database, admin: AdminGrant, entry: { id: string; target: string; before?: unknown; after: unknown; note?: string; now: number },
  where: string, bindings: unknown[], writes: D1PreparedStatement[], refused: () => Promise<AccountError> | AccountError): Promise<void> {
  // The same request again, after an answer that was lost on the way: it has already been carried out.
  if (await db.prepare('SELECT 1 FROM admin_changes WHERE id = ? AND admin_id = ?').bind(entry.id, admin.id).first()) return;
  const result = await db.batch([auditRow(db, admin, entry, where, bindings), ...writes]);
  if (!result[0]!.meta.changes) { await requireAdminGrant(db, admin); throw await refused(); }
}

/** Gold, or tickets, for everyone in `people` (a WHERE over users). Each person's row has its own reference, so nobody is paid twice. */
function giftWrites(db: D1Database, id: string, gift: GiftId, count: number, reason: string, at: string, people: string, bindings: unknown[]): D1PreparedStatement {
  const from = `FROM users WHERE ${people} AND ${saved}`, reference = `gift:${id}:`;
  if (gift === 'gold') return db.prepare(`INSERT OR IGNORE INTO ledger (id, user_id, currency, amount, reason, reference, created_at)
    SELECT ? || id, id, 'gold', ?, ?, ? || id, ? ${from}`).bind(reference, count, reason, reference, at, ...bindings, id);
  if (gift === 'tag') return db.prepare(`INSERT OR IGNORE INTO tag_ticket_ledger (id, user_id, amount, reason, reference, created_at)
    SELECT ? || id, id, ?, ?, ? || id, ? ${from}`).bind(reference, count, reason, reference, at, ...bindings, id);
  return db.prepare(`INSERT OR IGNORE INTO inventory_ledger (id, user_id, item, amount, reason, reference, created_at)
    SELECT ? || id, id, ?, ?, ?, ? || id, ? ${from}`).bind(reference, `${gift}_ticket`, count, reason, reference, at, ...bindings, id);
}
const missing = () => new AccountError(404, 'ACCOUNT_NOT_FOUND', '계정을 찾을 수 없어요. 목록을 다시 불러와 주세요.');

export async function accountsRoute(db: D1Database, admin: AdminGrant, path: string, method: string, query: URLSearchParams, read: () => Promise<Record<string, unknown>>, now: Date): Promise<AccountsResponse | AccountRecords> {
  const [id, part] = path.split('/').filter(Boolean);
  if (method === 'GET' && !id) return { accounts: await readAccounts(db, now) };
  if (method === 'GET' && id && part === 'records') return readAccountRecords(db, id, query.get('currency'), query.get('before'));
  if (method !== 'POST' || part) throw new AccountError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
  const input = await read();
  now = new Date();
  const temporary = !id ? await createAccount(db, admin, input, now) : id === 'everyone' ? await giveEveryone(db, admin, input, now) : await changeAccount(db, admin, id, input, now);
  return { accounts: await readAccounts(db, new Date()), ...(temporary ? { temporary } : {}) };
}

const nameTaken = () => new AccountError(409, 'NICKNAME_TAKEN', '같은 이름을 쓰는 사람이 있어요. 다른 이름을 골라 주세요.');
const NAME_FREE = 'NOT EXISTS (SELECT 1 FROM users other WHERE other.active = 1 AND other.id != ? AND other.display_name = ? COLLATE NOCASE)';

async function createAccount(db: D1Database, admin: AdminGrant, input: Record<string, unknown>, now: Date) {
  const username = typeof input.username === 'string' ? input.username.trim().toLowerCase() : '', problem = usernameProblem(username);
  if (problem) throw new AccountError(400, 'INVALID_USERNAME', problem);
  const name = normalizeNickname(input.displayName);
  if ('error' in name) throw new AccountError(400, 'INVALID_NICKNAME', name.error.replace('닉네임', '이름'));
  const gold = input.gold;
  if (gold !== 0 && !validGift('gold', gold)) throw new AccountError(400, 'INVALID_AMOUNT', '처음 줄 골드를 확인해 주세요.');
  const userId = crypto.randomUUID(), id = crypto.randomUUID(), password = temporaryPassword(), until = now.getTime() + ACCOUNT_RULES.temporaryHours * HOUR, at = now.toISOString();
  await commit(db, admin, { id, target: `account:${userId}`, after: { name: name.value, created: username, gold: (gold as number) || undefined }, now: now.getTime() },
    `NOT EXISTS (SELECT 1 FROM users WHERE username = ? COLLATE NOCASE) AND ${NAME_FREE}`, [username, userId, name.value], [
      db.prepare(`INSERT INTO users (id, username, display_name, password_hash, role, temp_password_until) SELECT ?, ?, ?, ?, 'player', ? WHERE ${saved}`)
        .bind(userId, username, name.value, await hashPassword(password), until, id),
      // The same reference as scripts/provision-user.mjs: an account gets its first gold once.
      ...(gold ? [db.prepare(`INSERT OR IGNORE INTO ledger (id, user_id, currency, amount, reason, reference, created_at) SELECT ?, ?, 'gold', ?, '정착금', ?, ? WHERE ${saved}`)
        .bind(crypto.randomUUID(), userId, gold, `welcome:gold:${userId}`, at, id)] : []),
    ], async () => await db.prepare('SELECT 1 FROM users WHERE username = ? COLLATE NOCASE').bind(username).first()
      ? new AccountError(409, 'USERNAME_TAKEN', '이미 있는 아이디예요. 다른 아이디를 골라 주세요.') : nameTaken());
  return { accountId: userId, password, until: new Date(until).toISOString() };
}

async function giveEveryone(db: D1Database, admin: AdminGrant, input: Record<string, unknown>, now: Date): Promise<void> {
  const { gift, count } = input, reason = reasonOf(input.reason), id = requestKey(input.requestId), at = now.toISOString();
  if (!validGift(gift, count)) throw new AccountError(400, 'INVALID_AMOUNT', '보낼 것과 수를 확인해 주세요.');
  const text = giftText(gift, count as number);
  await commit(db, admin, { id, target: 'account:everyone', after: { gift: text }, note: reason, now: now.getTime() }, `EXISTS (SELECT 1 FROM users WHERE ${ACTIVE})`, [], [
    giftWrites(db, id, gift, count as number, reason || '운영자가 보낸 선물', at, ACTIVE, []),
    ...(input.notify === false ? [] : [db.prepare(`INSERT OR IGNORE INTO notifications (kind, audience, payload_json, created_at, reference) SELECT 'admin', 'all', ?, ?, ? WHERE ${saved}`)
      .bind(JSON.stringify({ kind: 'admin', title: `${text} 선물이 도착했어요`, body: reason }), at, `gift:${id}`, id)]),
  ], missing);
}

async function changeAccount(db: D1Database, admin: AdminGrant, userId: string, input: Record<string, unknown>, now: Date) {
  const account = await db.prepare("SELECT display_name AS name, active, rank_hidden, chat_off FROM users WHERE id = ? AND role = 'player'").bind(userId)
    .first<{ name: string; active: number; rank_hidden: number; chat_off: number }>();
  if (!account) throw missing();
  const { action } = input, at = now.toISOString(), ms = now.getTime(), target = `account:${userId}`, name = account.name;
  const isPlayer = "EXISTS (SELECT 1 FROM users WHERE id = ? AND role = 'player')";
  const tell = (title: string, body: string, id: string) => db.prepare(`INSERT OR IGNORE INTO notifications (kind, audience, user_id, payload_json, created_at, reference) SELECT 'admin', 'user', ?, ?, ?, ? WHERE ${saved}`)
    .bind(userId, JSON.stringify({ kind: 'admin', title, body }), at, `gift:${id}`, id);

  if (action === 'correct') {
    const { currency, amount } = input as { currency: 'gold' | 'score'; amount: number }, reason = reasonOf(input.reason), id = requestKey(input.requestId);
    if (!validCorrection(currency, amount)) throw new AccountError(400, 'INVALID_AMOUNT', '정정할 양을 확인해 주세요.');
    if (!reason) throw new AccountError(400, 'INVALID_REASON', '이유를 적어 주세요. 받는 사람의 내역에도 보여요.');
    const week = weekStart(now), text = currency === 'gold' ? `${Math.abs(amount).toLocaleString('ko-KR')}G를` : `${Math.abs(amount).toLocaleString('ko-KR')}점을`;
    // Taking away stops at nothing: what the person holds now, or this week's score.
    const [enough, held] = amount > 0 ? [isPlayer, [userId]] : currency === 'gold'
      ? [`${isPlayer} AND COALESCE((SELECT gold FROM user_balances WHERE user_id = ?), 0) >= ?`, [userId, userId, -amount]]
      : [`${isPlayer} AND COALESCE((SELECT SUM(amount) FROM ledger WHERE user_id = ? AND currency = 'score' AND week_start = ?), 0) >= ?`, [userId, userId, week, -amount]];
    await commit(db, admin, { id, target, after: { name, [currency]: amount }, note: reason, now: ms }, enough, held, [
      db.prepare(`INSERT OR IGNORE INTO ledger (id, user_id, currency, amount, reason, reference, created_at, week_start) SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE ${saved}`)
        .bind(id, userId, currency, amount, reason, `correct:${id}`, at, currency === 'score' ? week : null, id),
      ...(input.notify === false ? [] : [tell(`${text} ${amount > 0 ? '받았어요' : '정정했어요'}`, reason, id)]),
    ], () => new AccountError(409, 'NOT_ENOUGH', currency === 'gold' ? '지금 가진 골드보다 많이 뺄 수 없어요.' : '이번 주 점수보다 많이 뺄 수 없어요.'));
    return;
  }
  if (action === 'gift') {
    const { gift, count } = input, reason = reasonOf(input.reason), id = requestKey(input.requestId);
    if (!validGift(gift, count)) throw new AccountError(400, 'INVALID_AMOUNT', '보낼 것과 수를 확인해 주세요.');
    const text = giftText(gift, count as number);
    await commit(db, admin, { id, target, after: { name, gift: text }, note: reason, now: ms }, isPlayer, [userId], [
      giftWrites(db, id, gift, count as number, reason || '운영자가 보낸 선물', at, 'id = ?', [userId]),
      ...(input.notify === false ? [] : [tell(`${text} 선물이 도착했어요`, reason, id)]),
    ], missing);
    return;
  }

  const id = crypto.randomUUID();
  if (action === 'password') {
    const password = temporaryPassword(), until = ms + ACCOUNT_RULES.temporaryHours * HOUR;
    const [hash, bucket] = await Promise.all([hashPassword(password), db.prepare('SELECT username FROM users WHERE id = ?').bind(userId).first<string>('username').then(username => hashToken(`user:${username!.toLowerCase()}`))]);
    await commit(db, admin, { id, target, after: { name, password: true }, now: ms }, isPlayer, [userId], [
      // users_revoke_sessions signs every device out inside this update.
      db.prepare(`UPDATE users SET password_hash = ?, temp_password_until = ? WHERE id = ? AND ${saved}`).bind(hash, until, userId, id),
      db.prepare(`DELETE FROM login_attempts WHERE bucket = ? AND ${saved}`).bind(bucket, id),
    ], missing);
    return { accountId: userId, password, until: new Date(until).toISOString() };
  }
  if (action === 'logout') {
    await commit(db, admin, { id, target, after: { name, logout: true }, now: ms }, isPlayer, [userId],
      [db.prepare(`DELETE FROM sessions WHERE user_id = ? AND ${saved}`).bind(userId, id)], missing);
    return;
  }
  if (action === 'rename') {
    const next = normalizeNickname(input.displayName);
    if ('error' in next) throw new AccountError(400, 'INVALID_NICKNAME', next.error.replace('닉네임', '이름'));
    if (next.value === name) return;
    await commit(db, admin, { id, target, before: { name }, after: { name: next.value }, now: ms }, `${isPlayer} AND ${NAME_FREE}`, [userId, userId, next.value],
      [db.prepare(`UPDATE users SET display_name = ? WHERE id = ? AND ${saved}`).bind(next.value, userId, id)], nameTaken);
    return;
  }
  const switches = { suspend: { key: 'suspended', column: 'active', was: !account.active }, hideRank: { key: 'rankHidden', column: 'rank_hidden', was: !!account.rank_hidden }, stopChat: { key: 'chatOff', column: 'chat_off', was: !!account.chat_off } };
  const change = typeof action === 'string' && Object.hasOwn(switches, action) ? switches[action as keyof typeof switches] : undefined, on = input.on;
  if (!change || typeof on !== 'boolean') throw new AccountError(400, 'INVALID_REQUEST', '계정에서 바꿀 것을 다시 골라 주세요.');
  if (on === change.was) return;
  const waking = action === 'suspend' && !on;
  await commit(db, admin, { id, target, before: { name, [change.key]: change.was }, after: { name, [change.key]: on }, now: ms },
    waking ? `${isPlayer} AND ${NAME_FREE}` : isPlayer, waking ? [userId, userId, name] : [userId],
    [db.prepare(`UPDATE users SET ${change.column} = ? WHERE id = ? AND ${saved}`).bind(Number(action === 'suspend' ? !on : on), userId, id)], waking ? nameTaken : missing);
}
