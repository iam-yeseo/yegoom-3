import {
  act, advance, canStart, closedAt, configure, waveEnd, DURATION, isAction, isSetupAction,
  dayAt, levelAt, newProfile, openShop, settle, startRun,
  type Profile, type Run,
} from '../shared/bungeo';
import { readSoloWindow } from './solo-hours';
import { soloClockLabel } from '../shared/solo-hours';
import type { BungeoHistory, BungeoRequest, BungeoView } from '../shared/bungeo-api';
import { hashToken } from './crypto';

// Lab play uses only the shop profile and reports. Its simulated funds, score,
// items and regulars have no connection to the real wallet or achievements.
interface Actor { id: string; role: 'player' | 'admin' }
interface ShopRow {
  revision: number; profile_json: string; run_json: string | null; started_at: number | null;
  is_admin: number; action_count: number; request_id: string; request_hash: string;
}
interface HistoryRow { slot: number; elapsed: number; expired: number; stats_json: string }
interface Shop {
  revision: number; profile: Profile; run: Run | null; history: BungeoHistory[];
  startedAt: number | null; admin: boolean; actions: number; requestId: string; requestHash: string;
}

export class BungeoError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}

const invalid = () => new BungeoError(400, 'INVALID_BUNGEO', '영업 기록을 확인해 주세요.');
const conflict = () => new BungeoError(409, 'BUNGEO_CONFLICT', '저장된 영업 내용이 바뀌었어요. 다시 불러와 주세요.');
const HISTORY = 10;
const integer = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;

async function read(db: D1Database, user: Actor): Promise<Shop> {
  const [current, recent] = await db.batch([
    db.prepare('SELECT * FROM bungeo_shops WHERE user_id = ?').bind(user.id),
    db.prepare(`SELECT slot, elapsed, expired, stats_json FROM bungeo_runs
      WHERE user_id = ? ORDER BY slot DESC LIMIT ?`).bind(user.id, HISTORY),
  ]);
  const row = current!.results[0] as unknown as ShopRow | undefined;
  return {
    revision: row?.revision ?? 0,
    profile: row ? JSON.parse(row.profile_json) : newProfile(),
    run: row?.run_json ? JSON.parse(row.run_json) : null,
    startedAt: row?.started_at ?? null, admin: !!row?.is_admin, actions: row?.action_count ?? 0,
    requestId: row?.request_id ?? '', requestHash: row?.request_hash ?? '',
    history: (recent!.results as HistoryRow[]).map(h => ({
      slot: h.slot, elapsed: h.elapsed, expired: !!h.expired, stats: JSON.parse(h.stats_json),
    })),
  };
}

// One row per checkpoint. Only the request whose revision matches can archive
// a run, and both changes roll back together on error. No separate save log.
async function commit(db: D1Database, user: Actor, shop: Shop, now: number, op: BungeoRequest['op'] | 'expired') {
  const { run } = shop;
  const archive = op === 'expired' || (op === 'sync' && run?.finished);
  const checkSwitch = user.role === 'player' && (op === 'start' || op === 'setup');
  const level = levelAt(shop.profile.xp);
  if (run && archive) {
    shop.profile = settle(shop.profile, run);
    shop.history.unshift({ slot: run.slot, elapsed: run.elapsed, stats: run.stats, expired: op === 'expired' });
    shop.history.length = Math.min(shop.history.length, HISTORY);
  }
  const writes = [db.prepare(`INSERT INTO bungeo_shops
      (user_id, revision, profile_json, run_json, started_at, is_admin, action_count, request_id, request_hash, updated_at)
    SELECT u.id, ?1 + 1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9 FROM users u
    WHERE u.id = ?10 AND u.active = 1 AND u.role = ?11
      AND COALESCE((SELECT revision FROM bungeo_shops WHERE user_id = u.id), 0) = ?1
      AND (?12 = 0 OR NOT EXISTS (SELECT 1 FROM game_switches WHERE game_id = 'bungeo' AND enabled = 0))
    ON CONFLICT(user_id) DO UPDATE SET revision = excluded.revision, profile_json = excluded.profile_json,
      run_json = excluded.run_json, started_at = excluded.started_at, is_admin = excluded.is_admin,
      action_count = excluded.action_count, request_id = excluded.request_id,
      request_hash = excluded.request_hash, updated_at = excluded.updated_at`)
    .bind(shop.revision, JSON.stringify(shop.profile), run ? JSON.stringify(run) : null, shop.startedAt,
      Number(shop.admin), shop.actions, shop.requestId, shop.requestHash, now, user.id, user.role, Number(checkSwitch))];
  if (run && archive) {
    const end = run.endsAt ?? waveEnd(run.slot);
    writes.push(db.prepare(`INSERT INTO bungeo_runs
      (user_id, slot, is_admin, started_at, finished_at, expired, elapsed, action_count, level, heat, mix, molds, visitors, stats_json)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE changes() = 1`)
      .bind(user.id, run.slot, Number(shop.admin), shop.startedAt, op === 'expired' ? end : now,
        Number(op === 'expired'), run.elapsed, shop.actions, level, run.heat, run.mix, run.molds.length,
        run.total, JSON.stringify(run.stats)));
  }
  const [result] = await db.batch(writes);
  if (!result!.meta.changes) return false;
  shop.revision++;
  return true;
}

// Start from the server checkpoint, never from client-provided totals. The
// pauseable game clock can trail wall time, but it cannot run ahead of it.
function replay(shop: Shop, input: Record<string, unknown>, now: number, slot: number) {
  let run = shop.run;
  if (!run || run.finished || run.slot !== slot || shop.startedAt === null) throw conflict();
  const { elapsed, actions = [] } = input;
  if (!integer(elapsed) || elapsed < run.elapsed || elapsed > DURATION || elapsed > now - shop.startedAt + 2_000
    || !Array.isArray(actions) || actions.length > 512) throw invalid();
  for (const step of actions) {
    if (!integer(step?.at) || step.at < run.elapsed || step.at > elapsed || !isAction(step.action)) throw invalid();
    const before = advance(run, step.at);
    run = act(before, step.action);
    if (run === before) throw invalid();
  }
  shop.actions += actions.length;
  shop.run = advance(run, elapsed);
}

export async function bungeoRoute(db: D1Database, user: Actor, input?: Record<string, unknown>, now = Date.now()): Promise<BungeoView> {
  const [current, { slotStart, nextSlotAt, hours }] = await Promise.all([read(db, user), readSoloWindow(db, 'bungeo', now)]);
  // Yesterday's last service always ended at 23:50, even before a later opening today.
  const beforeOpening = dayAt(slotStart) !== dayAt(now);
  const slot = beforeOpening ? nextSlotAt : slotStart;
  const closed = beforeOpening || closedAt(now);
  let shop = current;
  const view = (): BungeoView => ({
    revision: shop.revision, profile: shop.profile, history: shop.history,
    run: shop.run?.slot === slot ? shop.run : null, now, slot, closed, nextSlotAt, hours,
  });
  // Resume pauses cooking, cooling and patience. A missed wave settles up to
  // the last save only, including when the first visit back is after midnight.
  while (shop.run && !shop.run.finished && now >= (shop.run.endsAt ?? waveEnd(shop.run.slot))) {
    shop.run = { ...shop.run, finished: true };
    if (await commit(db, user, shop, now, 'expired')) break;
    // A last checkpoint may have won the boundary race. Settle that version.
    const latest = await read(db, user);
    if (latest.revision <= shop.revision) throw conflict();
    shop = latest;
  }
  if (!input) return view();
  const { revision, requestId, expectedSlot, op } = input;
  if (!integer(revision) || typeof requestId !== 'string' || !/^[a-zA-Z0-9_-]{1,96}$/.test(requestId)
    || (expectedSlot !== undefined && !integer(expectedSlot))) throw invalid();
  let payload: string;
  try { payload = JSON.stringify(input); } catch { throw invalid(); }
  const requestHash = await hashToken(payload);
  if (requestId === shop.requestId) {
    if (requestHash !== shop.requestHash) throw conflict();
    return view();
  }
  if (closed) throw new BungeoError(409, 'BUNGEO_CLOSED', `다음 영업은 ${soloClockLabel(nextSlotAt, now)}에 시작해요.`);
  if (revision !== shop.revision || (expectedSlot !== undefined && expectedSlot !== slot)
    || (shop.run && shop.run.slot > slot)) throw conflict();

  if (op === 'setup') {
    if (shop.run && !shop.run.finished) throw conflict();
    if (!isSetupAction(input.setup)) throw invalid();
    const profile = configure(shop.profile, input.setup, now);
    if (profile === shop.profile) throw new BungeoError(409, 'BUNGEO_SETUP', '지금은 이 설정을 적용할 수 없어요.');
    shop.profile = profile;
  } else if (op === 'start') {
    if (shop.run?.slot === slot) throw conflict();
    if (!canStart(shop.profile, now)) throw new BungeoError(409, 'BUNGEO_FUNDS', '영업 준비에 필요한 재료비와 가스비를 확인해 주세요.');
    shop.run = startRun(shop.profile, slot, crypto.getRandomValues(new Uint32Array(1))[0]!);
    shop.run.endsAt = waveEnd(slot, hours);
    shop.profile = openShop(shop.profile, slot);
    shop.startedAt = now;
    shop.actions = 0;
    shop.admin = user.role === 'admin';
  } else if (op === 'sync') {
    replay(shop, input, now, slot);
  } else throw invalid();

  shop.requestId = requestId;
  shop.requestHash = requestHash;
  if (!await commit(db, user, shop, now, op)) {
    // A simultaneous same-request retry may have committed first.
    shop = await read(db, user);
    if (shop.requestId !== requestId || shop.requestHash !== requestHash) throw conflict();
  }
  return view();
}
