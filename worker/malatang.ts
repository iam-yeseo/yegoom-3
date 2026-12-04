import { MALATANG_RULES } from '../shared/balance';
import { defaultCharacter, type ArtKey } from '../shared/characters';
import {
  bowlTotal, bowlVolume, cleanBowl, dumplingArticle, dumplingCount, dumplingEffectBp, errorBp, guessPoints, isMalatangHint, kstDateOf, malatangDay, malatangPhase,
  rollExtra, rollUnits, settleMalatang, visibleLayers, type MalatangDay, type MalatangHint, type MalatangLayer, type MalatangUnitWeight,
} from '../shared/malatang';
import { resolveShopMascot, type ShopMascot } from '../shared/shop-mascots';
import type {
  CatchmindPlayer, MalatangBowlView, MalatangCodexResponse, MalatangHistoryResponse, MalatangResponse, MalatangResultView, MalatangRoundView, MalatangSummary,
} from '../shared/types';
import { syncAchievementsFor } from './achievements';
import { weekStart } from './rules';

// 마라탕의 무게는? (docs/plan-malatang.md). A bowl's grams are rolled here when
// it is saved and leave the Worker only after the day's weigh-in (18:00 KST).
// The weigh-in is written once: the round row is inserted with a fresh token
// and every payout in the same batch exists only if that token won.

interface Actor { id: string; role: 'player' | 'admin' }
interface BowlRow { round_date: string; user_id: string; layers_json: string; units_json: string; extra_grams: number; total_grams: number; volume: number; updated_at: string }
interface GuessRow { round_date: string; guesser_id: string; owner_id: string; grams: number }
interface HintRow { round_date: string; guesser_id: string; owner_id: string; hint: MalatangHint }
interface RoundRow { round_date: string; mode: string; status: 'settled' | 'void'; bet_json: string | null; dumplings: number; stock_bp: number | null }
interface ResultRow { round_date: string; user_id: string; sight: number; bluff: number; points: number; best_bp: number | null; guessed_by: number; fooled: number; bet: number }
interface PersonRow { id: string; username: string; display_name: string; character: ArtKey | null; shop_mascot: ShopMascot | null; photo_version: number | null; active: number; role: string }
interface Day { day: MalatangDay; bowls: BowlRow[]; guesses: GuessRow[]; hints: HintRow[]; round: RoundRow | null; results: ResultRow[] }

export class MalatangError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}
const DAY_MS = 86_400_000;
const iso = (time: number) => new Date(time).toISOString();
const PEOPLE = `SELECT id, username, display_name, character, shop_mascot, active, role,
  CASE WHEN EXISTS (SELECT 1 FROM user_photos WHERE user_id = users.id) THEN photo_version ELSE NULL END AS photo_version FROM users`;
const randomUnit = () => crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32;
const isDate = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);

const viewOf = (person: PersonRow): CatchmindPlayer => ({ id: person.id, username: person.username, displayName: person.display_name, photoVersion: person.photo_version,
  character: person.character ?? defaultCharacter(person.username), shopMascot: resolveShopMascot(person.shop_mascot, person.character) });

/** Bowls, guesses, hints, the weigh-in and its results for the given days. One batch. */
async function loadDays(db: D1Database, dates: readonly string[]): Promise<Map<string, Day>> {
  const list = JSON.stringify(dates);
  const [bowls, guesses, hints, rounds, results] = await db.batch([
    db.prepare('SELECT round_date, user_id, layers_json, units_json, extra_grams, total_grams, volume, updated_at FROM malatang_bowls WHERE round_date IN (SELECT value FROM json_each(?)) ORDER BY created_at').bind(list),
    db.prepare('SELECT round_date, guesser_id, owner_id, grams FROM malatang_guesses WHERE round_date IN (SELECT value FROM json_each(?))').bind(list),
    db.prepare('SELECT round_date, guesser_id, owner_id, hint FROM malatang_hints WHERE round_date IN (SELECT value FROM json_each(?))').bind(list),
    db.prepare('SELECT round_date, mode, status, bet_json, dumplings, stock_bp FROM malatang_rounds WHERE round_date IN (SELECT value FROM json_each(?))').bind(list),
    db.prepare('SELECT round_date, user_id, sight, bluff, points, best_bp, guessed_by, fooled, bet FROM malatang_results WHERE round_date IN (SELECT value FROM json_each(?))').bind(list),
  ]);
  const days = new Map<string, Day>(dates.map(date => [date, { day: malatangDay(date), bowls: [], guesses: [], hints: [], round: null, results: [] }]));
  for (const row of bowls!.results as BowlRow[]) days.get(row.round_date)?.bowls.push(row);
  for (const row of guesses!.results as GuessRow[]) days.get(row.round_date)?.guesses.push(row);
  for (const row of hints!.results as HintRow[]) days.get(row.round_date)?.hints.push(row);
  for (const row of rounds!.results as RoundRow[]) { const day = days.get(row.round_date); if (day) day.round = row; }
  for (const row of results!.results as ResultRow[]) days.get(row.round_date)?.results.push(row);
  return days;
}
async function loadPeople(db: D1Database, days: Iterable<Day>): Promise<Map<string, PersonRow>> {
  const named = new Set<string>();
  for (const day of days) {
    for (const bowl of day.bowls) named.add(bowl.user_id);
    for (const guess of day.guesses) named.add(guess.guesser_id);
    for (const result of day.results) named.add(result.user_id);
  }
  const rows = await db.prepare(`${PEOPLE} WHERE (role = 'player' AND active = 1) OR id IN (SELECT value FROM json_each(?))`).bind(JSON.stringify([...named])).all<PersonRow>();
  return new Map(rows.results.map(person => [person.id, person]));
}

// The weigh-in ------------------------------------------------------------

/** The newest day whose weigh-in time has passed. */
const lastWeighedDate = (now: number) => { const today = kstDateOf(now); return now >= malatangDay(today).revealAt ? today : kstDateOf(now - DAY_MS); };

/** Weighs every day that is due and not yet weighed (a week back, so a quiet
 * week still pays). One small read when there is nothing to do. */
export async function settleDueMalatang(db: D1Database, now: Date): Promise<void> {
  const time = now.getTime(), through = lastWeighedDate(time), from = kstDateOf(time - 7 * DAY_MS);
  const due = await db.prepare(`SELECT DISTINCT b.round_date FROM malatang_bowls b WHERE b.round_date >= ? AND b.round_date <= ?
    AND NOT EXISTS (SELECT 1 FROM malatang_rounds r WHERE r.round_date = b.round_date)`).bind(from, through).all<{ round_date: string }>();
  for (const { round_date: date } of due.results) await settleDay(db, date, now);
}

async function settleDay(db: D1Database, date: string, now: Date): Promise<void> {
  const loaded = (await loadDays(db, [date])).get(date)!;
  if (loaded.round || !loaded.bowls.length) return;
  const { day } = loaded;
  const people = await loadPeople(db, [loaded]);
  const layersOf = (bowl: BowlRow) => JSON.parse(bowl.layers_json) as MalatangLayer[];
  const bowls = loaded.bowls.map(bowl => ({ owner: bowl.user_id, total: bowl.total_grams, layers: layersOf(bowl) }));
  const hintsFor = (guesser: string, owner: string) => loaded.hints.filter(hint => hint.guesser_id === guesser && hint.owner_id === owner).length;
  const guesses = day.mode === 'guess'
    ? loaded.guesses.map(guess => ({ guesser: guess.guesser_id, owner: guess.owner_id, grams: guess.grams, hints: hintsFor(guess.guesser_id, guess.owner_id) }))
    : [];
  const settlement = settleMalatang(day, bowls, guesses);
  const dumplings = dumplingCount(bowls);
  const stockBp = dumplingEffectBp(dumplings);
  const token = crypto.randomUUID(), at = now.toISOString();
  const week = weekStart(new Date(day.revealAt));
  const guard = 'EXISTS (SELECT 1 FROM malatang_rounds WHERE round_date = ? AND token = ?)';
  const ref = (userId: string, what: string) => `malatang:${date}:${userId}:${what}`;
  const betPay = settlement.bet ? ref(settlement.bet.payer, 'bet') : null;
  const betWin = settlement.bet ? ref(settlement.bet.winner, 'bet') : null;
  const label = day.mode === 'target' ? `마라탕 딱 ${day.target}g` : '마라탕의 무게는?';
  const reasonOf = (entry: (typeof settlement.results)[number]) => (day.mode === 'target'
    ? `${label} · 오차 ${((entry.bestBp ?? 0) / 100).toFixed(1)}%`
    : `${label} · 눈썰미 ${entry.sight} + 속임수 ${entry.bluff}`);
  const article = dumplingArticle(dumplings, bowls.length, stockBp);
  const statements: D1PreparedStatement[] = [
    db.prepare(`INSERT INTO malatang_rounds (round_date, mode, status, bet_json, dumplings, stock_bp, token, settled_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (round_date) DO NOTHING`).bind(date, day.mode, settlement.status, settlement.bet ? JSON.stringify(settlement.bet) : null, dumplings, stockBp, token, at),
    // Every bowl pays for itself, void day or not.
    ...loaded.bowls.map(bowl => db.prepare(`INSERT OR IGNORE INTO ledger (id, user_id, currency, amount, reason, reference, created_at)
      SELECT ?, ?, 'gold', ?, ?, ?, ? WHERE ${guard}`)
      .bind(crypto.randomUUID(), bowl.user_id, MALATANG_RULES.joinGold, `${label} · 그릇 담기`, ref(bowl.user_id, 'join'), at, date, token)),
    ...settlement.results.filter(entry => entry.points !== 0).map(entry => db.prepare(`INSERT OR IGNORE INTO ledger (id, user_id, currency, amount, reason, reference, created_at, week_start)
      SELECT ?, ?, 'score', ?, ?, ?, ?, ? WHERE ${guard}`)
      .bind(crypto.randomUUID(), entry.userId, entry.points, reasonOf(entry), ref(entry.userId, 'score'), at, week, date, token)),
  ];
  if (settlement.bet) {
    // The payer pays what they have, up to the bill; the winner gets exactly that.
    statements.push(
      db.prepare(`INSERT OR IGNORE INTO ledger (id, user_id, currency, amount, reason, reference, created_at)
        SELECT ?, ?, 'gold', -MIN(?, b.gold), ?, ?, ? FROM user_balances b WHERE b.user_id = ? AND b.gold > 0 AND ${guard}`)
        .bind(crypto.randomUUID(), settlement.bet.payer, settlement.bet.amount, `${label} · 꼴찌가 쏜다`, betPay, at, settlement.bet.payer, date, token),
      db.prepare(`INSERT OR IGNORE INTO ledger (id, user_id, currency, amount, reason, reference, created_at)
        SELECT ?, ?, 'gold', -amount, ?, ?, ? FROM ledger WHERE reference = ? AND ${guard}`)
        .bind(crypto.randomUUID(), settlement.bet.winner, `${label} · 1등 마라탕 얻어먹기`, betWin, at, betPay, date, token),
    );
  }
  const betSql = `COALESCE((SELECT amount FROM ledger WHERE reference = ?), 0)`;
  for (const entry of settlement.results) {
    const betRef = entry.userId === settlement.bet?.payer ? betPay : entry.userId === settlement.bet?.winner ? betWin : null;
    statements.push(db.prepare(`INSERT OR IGNORE INTO malatang_results (round_date, user_id, sight, bluff, points, best_bp, guessed_by, fooled, bet)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ${betSql} WHERE ${guard}`)
      .bind(date, entry.userId, entry.sight, entry.bluff, entry.points, entry.bestBp, entry.guessedBy, entry.fooled, betRef ?? '', date, token));
    if (people.has(entry.userId)) statements.push(db.prepare(`INSERT OR IGNORE INTO notifications (kind, audience, user_id, actor_id, payload_json, created_at, reference)
      SELECT 'game', 'user', ?, ?, json_object('kind', 'malatang', 'date', ?, 'status', ?, 'points', ?, 'bet', ${betSql}), ?, ? WHERE ${guard}`)
      .bind(entry.userId, entry.userId, date, settlement.status, entry.points, betRef ?? '', at, `notification:malatang:${date}:${entry.userId}`, date, token));
  }
  // 민두래곤 moves at the weigh-in (or the next open), like a game result.
  statements.push(db.prepare(`INSERT OR IGNORE INTO stock_events (id, ticker, kind, effect_bp, apply_at, context_json, created_at)
    SELECT ?, ?, 'game', ?, ?, ?, ? WHERE ${guard}`)
    .bind(`malatang:${date}`, MALATANG_RULES.stock.ticker, stockBp, day.revealAt, JSON.stringify({ game: 'malatang', date, dumplings, ...article }), at, date, token));
  const [inserted] = await db.batch(statements);
  if (inserted!.meta.changes !== 1) return;
  await syncAchievementsFor(db, settlement.results.map(entry => entry.userId), now, ['malatang']);
}

// Views ---------------------------------------------------------------

function roundView(loaded: Day, people: Map<string, PersonRow>, reader: Actor, now: number): MalatangRoundView {
  const { day, round } = loaded;
  const phase = malatangPhase(day, now);
  const weighed = !!round;
  const person = (id: string) => { const row = people.get(id); return row ? viewOf(row) : null; };
  const hintsFor = (guesser: string, owner: string) => loaded.hints.filter(hint => hint.guesser_id === guesser && hint.owner_id === owner);
  const bowls: MalatangBowlView[] = loaded.bowls.flatMap((bowl): MalatangBowlView[] => {
    const owner = person(bowl.user_id);
    if (!owner) return [];
    const layers = JSON.parse(bowl.layers_json) as MalatangLayer[];
    const mine = bowl.user_id === reader.id;
    const bought = hintsFor(reader.id, bowl.user_id).map(hint => hint.hint);
    const myGuess = loaded.guesses.find(guess => guess.guesser_id === reader.id && guess.owner_id === bowl.user_id)?.grams ?? null;
    const base = { owner, myGuess, myHints: bought, total: null, extra: null, units: null, guesses: [] };
    if (weighed) {
      const units = JSON.parse(bowl.units_json) as MalatangUnitWeight[];
      const guesses = day.mode === 'guess' ? loaded.guesses.filter(guess => guess.owner_id === bowl.user_id).flatMap(guess => {
        const guesser = person(guess.guesser_id);
        if (!guesser) return [];
        const bp = errorBp(guess.grams, bowl.total_grams), hints = hintsFor(guess.guesser_id, bowl.user_id).length;
        return [{ guesser, grams: guess.grams, bp, points: guessPoints(bp, hints), hints }];
      }) : [];
      return [{ ...base, layers, buried: 0, taps: units.length, bottom: layers[0] ?? null, volume: bowl.volume, total: bowl.total_grams, extra: bowl.extra_grams, units, guesses }];
    }
    if (mine) return [{ ...base, layers, buried: visibleLayers(layers).buried, taps: layers.reduce((sum, layer) => sum + layer.count, 0), bottom: layers[0] ?? null, volume: bowl.volume }];
    if (phase === 'fill') return [{ ...base, layers: [], buried: null, taps: null, bottom: null, volume: null }];
    const { shown, buried } = visibleLayers(layers);
    return [{ ...base, layers: shown, buried: bought.includes('side') ? buried : null, taps: bought.includes('side') ? layers.reduce((sum, layer) => sum + layer.count, 0) : null,
      bottom: bought.includes('bottom') ? layers[0] ?? null : null, volume: bowl.volume }];
  });
  const results: MalatangResultView[] = loaded.results.flatMap(row => {
    const player = person(row.user_id);
    return player ? [{ player, sight: row.sight, bluff: row.bluff, points: row.points, bestBp: row.best_bp, guessedBy: row.guessed_by, fooled: row.fooled, bet: row.bet }] : [];
  }).sort((a, b) => b.points - a.points);
  const plan = round?.bet_json ? JSON.parse(round.bet_json) as { payer: string; winner: string; amount: number } : null;
  const paid = plan ? loaded.results.find(row => row.user_id === plan.winner)?.bet ?? 0 : 0;
  const payer = plan ? person(plan.payer) : null, winner = plan ? person(plan.winner) : null;
  return {
    date: day.date, mode: day.mode, event: day.event, target: day.target, soldOut: day.soldOut,
    phase, fillEndsAt: iso(day.fillEndsAt), revealAt: iso(day.revealAt),
    status: round?.status ?? 'open', bowls, results,
    bet: payer && winner && paid > 0 ? { payer, winner, amount: paid } : null,
    dumplings: round ? round.dumplings : null, stockBp: round ? round.stock_bp : null,
  };
}

async function respond(db: D1Database, user: Actor, now: Date): Promise<MalatangResponse> {
  const time = now.getTime(), date = kstDateOf(time);
  const loaded = (await loadDays(db, [date])).get(date)!;
  const people = await loadPeople(db, [loaded]);
  const today = roundView(loaded, people, user, time);
  const player = user.role === 'player' && people.get(user.id)?.active === 1;
  const others = today.bowls.filter(bowl => bowl.owner.id !== user.id).length;
  return {
    malatang: { today, canFill: player && today.phase === 'fill', canGuess: player && today.mode === 'guess' && today.phase === 'guess' && others > 0 },
    viewerId: user.id, serverTime: now.toISOString(),
  };
}

/** The home row. Weighs a due day first (one small read when nothing is due). */
/** The home row, in one statement. It does not settle: the cron does that every
 * ten minutes and the screen does it when opened, so until then a weighed day
 * reads as still open. */
export async function readMalatangSummary(db: D1Database, user: Actor, now: Date): Promise<MalatangSummary> {
  const time = now.getTime(), date = kstDateOf(time), day = malatangDay(date);
  const row = await db.prepare(`SELECT
      (SELECT COUNT(*) FROM malatang_bowls WHERE round_date = ?1) AS bowls,
      EXISTS (SELECT 1 FROM malatang_bowls WHERE round_date = ?1 AND user_id = ?2) AS filled,
      (SELECT COUNT(*) FROM malatang_guesses WHERE round_date = ?1 AND guesser_id = ?2) AS guessed,
      (SELECT status FROM malatang_rounds WHERE round_date = ?1) AS status,
      (SELECT points FROM malatang_results WHERE round_date = ?1 AND user_id = ?2) AS points`).bind(date, user.id)
    .first<{ bowls: number; filled: number; guessed: number; status: 'settled' | 'void' | null; points: number | null }>();
  const bowls = row?.bowls ?? 0, filled = !!row?.filled;
  const phase = malatangPhase(day, time);
  return {
    date, mode: day.mode, phase, status: row?.status ?? 'open', target: day.target, bowls, filled,
    guessesLeft: user.role === 'player' && day.mode === 'guess' && phase === 'guess' ? Math.max(0, bowls - (filled ? 1 : 0) - (row?.guessed ?? 0)) : 0,
    points: row?.status ? row.points ?? 0 : null,
  };
}

// Writes --------------------------------------------------------------

async function requirePlayer(db: D1Database, user: Actor): Promise<void> {
  if (user.role !== 'player') throw new MalatangError(403, 'CANNOT_PLAY', '플레이어만 마라탕을 담을 수 있어요.');
  if (!await db.prepare("SELECT 1 FROM users WHERE id = ? AND role = 'player' AND active = 1").bind(user.id).first()) {
    throw new MalatangError(403, 'CANNOT_PLAY', '활성 플레이어만 마라탕을 담을 수 있어요.');
  }
}
function today(input: Record<string, unknown>, now: number): MalatangDay {
  const date = kstDateOf(now);
  if (input.date !== date) throw new MalatangError(409, 'ROUND_CHANGED', '새로운 하루가 시작됐어요. 화면을 새로고침해 주세요.');
  return malatangDay(date);
}

async function saveBowl(db: D1Database, user: Actor, input: Record<string, unknown>, now: Date, random: () => number): Promise<void> {
  await requirePlayer(db, user);
  const time = now.getTime(), day = today(input, time);
  if (malatangPhase(day, time) !== 'fill') throw new MalatangError(409, 'FILL_CLOSED', '그릇 담기는 마감됐어요.');
  const layers = cleanBowl(input.layers, day);
  if (typeof layers === 'string') throw new MalatangError(400, 'INVALID_BOWL', layers);
  const units = rollUnits(layers, random), extra = rollExtra(day, random);
  const at = now.toISOString();
  await db.prepare(`INSERT INTO malatang_bowls (round_date, user_id, layers_json, units_json, extra_grams, total_grams, volume, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (round_date, user_id) DO UPDATE SET layers_json = excluded.layers_json, units_json = excluded.units_json, extra_grams = excluded.extra_grams,
      total_grams = excluded.total_grams, volume = excluded.volume, updated_at = excluded.updated_at`)
    .bind(day.date, user.id, JSON.stringify(layers), JSON.stringify(units), extra, bowlTotal(units, extra, day), bowlVolume(layers), at, at).run();
}

/** A guess or a hint is about another player's bowl while guessing is open. */
async function guessTarget(db: D1Database, user: Actor, input: Record<string, unknown>, now: number): Promise<{ day: MalatangDay; owner: string; layers: MalatangLayer[] }> {
  await requirePlayer(db, user);
  const day = today(input, now);
  if (day.mode !== 'guess') throw new MalatangError(409, 'NO_GUESSING', '오늘은 딱 맞추기 챌린지라서 맞히기가 없어요.');
  const phase = malatangPhase(day, now);
  if (phase === 'fill') throw new MalatangError(409, 'GUESS_NOT_OPEN', `맞히기는 ${MALATANG_RULES.fillEnd.slice(0, 2)}시에 열려요.`);
  if (phase === 'weighed') throw new MalatangError(409, 'GUESS_CLOSED', '이미 저울에 올렸어요.');
  if (typeof input.owner !== 'string') throw new MalatangError(400, 'INVALID_OWNER', '맞힐 그릇을 골라 주세요.');
  if (input.owner === user.id) throw new MalatangError(400, 'OWN_BOWL', '내 그릇은 맞히지 않아요.');
  const bowl = await db.prepare('SELECT layers_json FROM malatang_bowls WHERE round_date = ? AND user_id = ?').bind(day.date, input.owner).first<{ layers_json: string }>();
  if (!bowl) throw new MalatangError(404, 'NO_BOWL', '그 그릇은 없어요.');
  return { day, owner: input.owner, layers: JSON.parse(bowl.layers_json) as MalatangLayer[] };
}
async function saveGuess(db: D1Database, user: Actor, input: Record<string, unknown>, now: Date): Promise<void> {
  const { day, owner } = await guessTarget(db, user, input, now.getTime());
  const grams = input.grams;
  if (typeof grams !== 'number' || !Number.isInteger(grams) || grams < 1 || grams > MALATANG_RULES.maxGuess) {
    throw new MalatangError(400, 'INVALID_GUESS', `1g부터 ${MALATANG_RULES.maxGuess.toLocaleString('ko-KR')}g 사이로 적어 주세요.`);
  }
  await db.prepare(`INSERT INTO malatang_guesses (round_date, guesser_id, owner_id, grams, updated_at) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (round_date, guesser_id, owner_id) DO UPDATE SET grams = excluded.grams, updated_at = excluded.updated_at`)
    .bind(day.date, user.id, owner, grams, now.toISOString()).run();
}
async function buyHint(db: D1Database, user: Actor, input: Record<string, unknown>, now: Date): Promise<void> {
  if (!isMalatangHint(input.hint)) throw new MalatangError(400, 'INVALID_HINT', '힌트를 골라 주세요.');
  const hint = input.hint;
  const { day, owner, layers } = await guessTarget(db, user, input, now.getTime());
  if (hint === 'bottom' && !visibleLayers(layers).buried) throw new MalatangError(409, 'NOTHING_BURIED', '이 그릇은 바닥까지 다 보여요.');
  const at = now.toISOString(), cost = MALATANG_RULES.hintGold;
  const [bought] = await db.batch([
    db.prepare(`INSERT INTO malatang_hints (round_date, guesser_id, owner_id, hint, created_at)
      SELECT ?, ?, ?, ?, ? WHERE COALESCE((SELECT gold FROM user_balances WHERE user_id = ?), 0) >= ?
      ON CONFLICT DO NOTHING`).bind(day.date, user.id, owner, hint, at, user.id, cost),
    db.prepare(`INSERT OR IGNORE INTO ledger (id, user_id, currency, amount, reason, reference, created_at)
      SELECT ?, ?, 'gold', ?, ?, ?, ? WHERE changes() = 1`)
      .bind(crypto.randomUUID(), user.id, -cost, `마라탕의 무게는? · 힌트(${hint === 'side' ? '옆에서 보기' : '바닥 들춰보기'})`, `malatang:${day.date}:${user.id}:hint:${owner}:${hint}`, at),
  ]);
  if (bought!.meta.changes === 1) return;
  if (await db.prepare('SELECT 1 FROM malatang_hints WHERE round_date = ? AND guesser_id = ? AND owner_id = ? AND hint = ?').bind(day.date, user.id, owner, hint).first()) {
    throw new MalatangError(409, 'HINT_OWNED', '이미 산 힌트예요.');
  }
  throw new MalatangError(409, 'INSUFFICIENT_GOLD', `골드가 부족해요. 힌트는 ${cost}G예요.`);
}

/** Weighed days before `before` (newest first), a page at a time. */
async function readHistory(db: D1Database, user: Actor, before: string | null, now: Date): Promise<MalatangHistoryResponse> {
  const limit = MALATANG_RULES.historyPageSize;
  const rows = await db.prepare('SELECT round_date FROM malatang_rounds WHERE round_date < ? ORDER BY round_date DESC LIMIT ?')
    .bind(before ?? '9999-12-31', limit + 1).all<{ round_date: string }>();
  const dates = rows.results.slice(0, limit).map(row => row.round_date);
  if (!dates.length) return { rounds: [], nextBefore: null };
  const days = await loadDays(db, dates);
  const people = await loadPeople(db, days.values());
  return { rounds: dates.map(date => roundView(days.get(date)!, people, user, now.getTime())), nextBefore: rows.results.length > limit ? dates[dates.length - 1]! : null };
}
/** 마라탕 도감: what each ingredient really weighed, over every weighed bowl. */
async function readCodex(db: D1Database): Promise<MalatangCodexResponse> {
  const [entries, count] = await db.batch([
    db.prepare(`SELECT json_extract(u.value, '$.id') AS id, COUNT(*) AS taps, AVG(json_extract(u.value, '$.grams')) AS average,
        MIN(json_extract(u.value, '$.grams')) AS min, MAX(json_extract(u.value, '$.grams')) AS max
      FROM malatang_bowls b JOIN malatang_rounds r ON r.round_date = b.round_date, json_each(b.units_json) u GROUP BY 1 ORDER BY 1`),
    db.prepare('SELECT COUNT(*) AS bowls FROM malatang_bowls b JOIN malatang_rounds r ON r.round_date = b.round_date'),
  ]);
  return {
    entries: (entries!.results as { id: string; taps: number; average: number; min: number; max: number }[]).map(entry => ({ ...entry, average: Math.round(entry.average * 10) / 10 })),
    bowls: (count!.results[0] as { bowls: number } | undefined)?.bowls ?? 0,
  };
}

export async function malatangRoute(db: D1Database, user: Actor, action: string | undefined, method: string, input: Record<string, unknown> | undefined,
  now: Date, params: URLSearchParams = new URLSearchParams(), random: () => number = randomUnit): Promise<MalatangResponse | MalatangHistoryResponse | MalatangCodexResponse> {
  if (method === 'GET') {
    await settleDueMalatang(db, now);
    if (!action) return respond(db, user, now);
    if (action === 'history') {
      const before = params.get('before');
      if (before !== null && !isDate(before)) throw new MalatangError(400, 'INVALID_PAGE', '불러올 날짜를 확인해 주세요.');
      return readHistory(db, user, before, now);
    }
    if (action === 'codex') return readCodex(db);
    throw new MalatangError(404, 'NOT_FOUND', '요청한 마라탕 기능이 없어요.');
  }
  if (action !== 'bowl' && action !== 'guess' && action !== 'hint') throw new MalatangError(404, 'NOT_FOUND', '요청한 마라탕 기능이 없어요.');
  if (method !== 'POST') throw new MalatangError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
  const body = input ?? {};
  if (action === 'bowl') await saveBowl(db, user, body, now, random);
  else if (action === 'guess') await saveGuess(db, user, body, now);
  else await buyHint(db, user, body, now);
  return respond(db, user, now);
}
