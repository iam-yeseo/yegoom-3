import { readFile, readdir } from 'node:fs/promises';
import type { Miniflare } from 'miniflare';
import { createLocalD1 } from '../scripts/local-d1.mjs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { notificationText, type AppNotification } from '../shared/notifications';
import { readAchievements } from '../worker/achievements';

// Migration 0049 closes 마라탕의 무게는?. A day that was never weighed pays its
// bowls and returns its hints, an earned achievement that was never collected
// is paid, and everything already settled is left alone.
type Database = Awaited<ReturnType<Miniflare['getD1Database']>>;
const MIGRATION = '0049_malatang_close.sql';
async function apply(database: Database, names: string[]) {
  for (const name of names) {
    let statement = '';
    for (const sourceLine of (await readFile(new URL(`../migrations/${name}`, import.meta.url), 'utf8')).split('\n')) {
      const line = sourceLine.trim();
      if (!line || line.startsWith('--')) continue;
      statement += `${line}\n`;
      const trigger = /^CREATE TRIGGER\b/i.test(statement);
      if (line.endsWith(';') && (!trigger || /\bEND;$/i.test(line))) { await database.prepare(statement).run(); statement = ''; }
    }
  }
}
let mf: Miniflare; let db: Database;
const rows = (sql: string) => db.prepare(sql).all().then(result => result.results);
beforeAll(async () => {
  mf = createLocalD1();
  db = await mf.getD1Database('DB');
  const all = (await readdir(new URL('../migrations/', import.meta.url))).filter(file => file.endsWith('.sql')).sort();
  await apply(db, all.filter(name => name < MIGRATION));
  for (const id of ['min', 'siwon', 'yeseo']) await db.prepare('INSERT INTO users (id, username, display_name, password_hash, role) VALUES (?, ?, ?, ?, ?)').bind(id, id, id, 'x', 'player').run();
  const at = '2026-12-14T03:00:00.000Z';
  const bowl = (date: string, user: string) => db.prepare(`INSERT INTO malatang_bowls (round_date, user_id, layers_json, units_json, extra_grams, total_grams, volume, created_at, updated_at)
    VALUES (?, ?, '[{"id":"udon","count":1}]', '[{"id":"udon","grams":200}]', 0, 200, 100, ?, ?)`).bind(date, user, at, at);
  const hint = (date: string, guesser: string, owner: string) => [
    db.prepare("INSERT INTO malatang_hints (round_date, guesser_id, owner_id, hint, created_at) VALUES (?, ?, ?, 'side', ?)").bind(date, guesser, owner, at),
    db.prepare("INSERT INTO ledger (id, user_id, currency, amount, reason, reference, created_at) VALUES (?, ?, 'gold', -50, '마라탕의 무게는? · 힌트(옆에서 보기)', ?, ?)")
      .bind(`hint-${date}-${guesser}`, guesser, `malatang:${date}:${guesser}:hint:${owner}:side`, at),
  ];
  await db.batch([
    db.prepare("INSERT INTO ledger (id, user_id, currency, amount, reason, reference, created_at) VALUES ('seed-min', 'min', 'gold', 1000, 'seed', 'seed:min', ?), ('seed-siwon', 'siwon', 'gold', 1000, 'seed', 'seed:siwon', ?), ('seed-yeseo', 'yeseo', 'gold', 1000, 'seed', 'seed:yeseo', ?)").bind(at, at, at),
    // 12-11 (a Friday) was weighed and paid.
    bowl('2026-12-11', 'min'), ...hint('2026-12-11', 'siwon', 'min'),
    db.prepare("INSERT INTO malatang_rounds (round_date, mode, status, dumplings, token, settled_at) VALUES ('2026-12-11', 'target', 'settled', 0, 'weighed', ?)").bind(at),
    db.prepare("INSERT INTO ledger (id, user_id, currency, amount, reason, reference, created_at) VALUES ('join-old', 'min', 'gold', 50, '마라탕 딱 500g · 그릇 담기', 'malatang:2026-12-11:min:join', ?)").bind(at),
    // 12-14 (a Monday) and 12-18 (a Friday) were still open.
    bowl('2026-12-14', 'min'), bowl('2026-12-14', 'siwon'), ...hint('2026-12-14', 'siwon', 'min'), bowl('2026-12-18', 'yeseo'),
    db.prepare(`INSERT INTO achievements (user_id, key, period_key, unlocked_at, claimed_at) VALUES
      ('min', 'malatang_join', '', ?, NULL), ('min', 'malatang_exact', '2026-12-10', ?, NULL), ('siwon', 'malatang_join', '', ?, ?), ('min', 'attend_first', '', ?, NULL)`).bind(at, at, at, at, at),
    db.prepare("INSERT INTO game_switches (game_id, enabled, updated_at, updated_by) VALUES ('malatang', 0, ?, 'min'), ('bingo', 0, ?, 'min')").bind(at, at),
  ]);
  await apply(db, all.filter(name => name >= MIGRATION));
});
afterAll(async () => { await mf.dispose(); });

describe('migration 0049: closing 마라탕의 무게는?', () => {
  it('pays the bowls of a day that was never weighed and closes the day as void', async () => {
    expect(await rows("SELECT user_id, amount, reference FROM ledger WHERE reference LIKE 'malatang:%:join' ORDER BY reference")).toEqual([
      { user_id: 'min', amount: 50, reference: 'malatang:2026-12-11:min:join' },
      { user_id: 'min', amount: 50, reference: 'malatang:2026-12-14:min:join' },
      { user_id: 'siwon', amount: 50, reference: 'malatang:2026-12-14:siwon:join' },
      { user_id: 'yeseo', amount: 50, reference: 'malatang:2026-12-18:yeseo:join' },
    ]);
    expect(await rows('SELECT round_date, mode, status, token FROM malatang_rounds ORDER BY round_date')).toEqual([
      { round_date: '2026-12-11', mode: 'target', status: 'settled', token: 'weighed' },
      { round_date: '2026-12-14', mode: 'guess', status: 'void', token: 'closed' },
      { round_date: '2026-12-18', mode: 'target', status: 'void', token: 'closed' },
    ]);
  });

  it('returns the hints of those days only', async () => {
    expect(await rows("SELECT user_id, amount, reference FROM ledger WHERE reference LIKE '%:refund'")).toEqual([
      { user_id: 'siwon', amount: 50, reference: 'malatang:2026-12-14:siwon:hint:min:side:refund' },
    ]);
  });

  it('pays the malatang achievements that were never collected, and no others', async () => {
    expect(await rows("SELECT user_id, amount, reason, reference FROM ledger WHERE reference LIKE 'achievement:%' ORDER BY reference")).toEqual([
      { user_id: 'min', amount: 300, reason: '도전과제 · 눈에 저울 달고 다니세요?', reference: 'achievement:malatang_exact:2026-12-10:min' },
      { user_id: 'min', amount: 50, reason: '도전과제 · 맵기 0단계부터 시작합니다', reference: 'achievement:malatang_join::min' },
    ]);
    expect(await rows("SELECT key FROM achievements WHERE claimed_at IS NULL")).toEqual([{ key: 'attend_first' }]);
  });

  it('leaves every wallet with exactly what it was owed, and drops the game switch', async () => {
    // min: 1000 + 50 (12-11) + 50 (12-14) + 300 + 50; siwon: 1000 - 50 - 50 + 50 (bowl) + 50 (refund); yeseo: 1000 + 50.
    expect(await rows('SELECT user_id, gold FROM user_balances ORDER BY user_id')).toEqual([
      { user_id: 'min', gold: 1450 }, { user_id: 'siwon', gold: 1000 }, { user_id: 'yeseo', gold: 1050 },
    ]);
    expect(await rows('SELECT game_id FROM game_switches')).toEqual([{ game_id: 'bingo' }]);
  });

  it('no longer lists or counts the achievements it retired', async () => {
    const view = await readAchievements(db as unknown as D1Database, { id: 'siwon', role: 'player' }, new Date('2026-12-15T00:00:00Z'), false);
    expect(view.progress.map(row => row.key)).not.toContain('malatang_join');
    expect(view.claimedCounts).not.toHaveProperty('malatang_join');
    expect(view.unclaimed).toBe(0);
  });
});

describe('notices sent while 마라탕의 무게는? was open', () => {
  const notice = (payload: AppNotification['payload']): AppNotification => ({ id: 1, actorId: 'min', payload, createdAt: '2026-12-10T09:00:00.000Z', unread: false });
  it('still read, without a link to the closed game', () => {
    expect(notificationText(notice({ kind: 'malatang', date: '2026-12-10', status: 'settled', points: 7, bet: -120 }), name => name))
      .toEqual({ title: '마라탕을 저울에 올렸어요', body: '+7점 · 꼴찌라서 마라탕값 120G', link: null, emoji: '⚖️' });
    expect(notificationText(notice({ kind: 'achievement', key: 'malatang_1kg', periodKey: '' }), name => name))
      .toEqual({ title: '도전과제 달성! 1인분이라고 했잖아요', body: '지금은 문을 닫은 게임의 도전과제예요.', link: null, emoji: '🏅' });
  });
});
