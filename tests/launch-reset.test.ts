import { settleDeferred } from './settle-deferred';
import { spawnSync } from 'node:child_process';
import { chmod, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import type { Miniflare } from 'miniflare';
import { createLocalD1 } from '../scripts/local-d1.mjs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ATTENDANCE_RULES, KUJI_RULES } from '../shared/balance';
import { predictionRulesAt } from '../shared/game-settings';
import { DEFAULT_PUSH_PREFERENCES } from '../shared/push';
import type { AttendanceClaimResponse, BootstrapResponse, ClawResponse, KujiResponse } from '../shared/types';
import { hashToken } from '../worker/crypto';

type Database = Awaited<ReturnType<Miniflare['getD1Database']>>;
const root = fileURLToPath(new URL('..', import.meta.url));
const cleared = ['ledger', 'attendance', 'game_rounds', 'predictions', 'inventory_ledger', 'user_balances', 'shop_purchases',
  'kuji_claims', 'kuji_boards', 'lotto_tickets', 'lotto_draws', 'catchmind_guesses', 'catchmind_requests', 'catchmind_used_words',
  'catchmind_rounds', 'claw_plays', 'claw_coin_purchases', 'claw_accounts', 'login_attempts', 'announcements', 'luck_photos'];
// The launch-era reset does not cover the later slot-machine receipts.
// Post-launch records (slot receipts, nickname tags) are outside the launch-era reset.
const preserved = ['users', 'sessions', 'd1_migrations', 'claw_config', 'user_photos', 'game_settings', 'admin_changes', 'slot_spins', 'nickname_tags', 'nickname_tag_evolutions',
  // Nickname draw tickets (0018) are granted after launch, so the launch-era reset leaves them alone.
  'tag_ticket_ledger',
  // Ranking payouts (0019) start after launch too; their settlement markers stay.
  'ranking_settlements',
  // The notification centre (0020) and achievements (0021) are newer than the launch-era reset as well,
  // and so is the achievements' limit-day watermark (0031).
  'notifications', 'achievements', 'achievement_scans',
  // The stock market (0015) starts after launch; a launch reset never touches it.
  'stock_state', 'stock_ticks', 'stock_daily', 'stock_events', 'stock_news', 'stock_holdings', 'stock_trades', 'market_holidays', 'ai_usage', 'ai_reservations', 'stock_settings',
  'commute_location', // Private office configuration is independent of the launch reset.
  // Official sets (0026) and the restored shot history (0058) both survive.
  'freethrow_sets', 'freethrow_shots',
  // Ranking result snapshots (0027) sit beside their settlement markers.
  'ranking_results',
  // The Christmas gift delivery (0028) is newer than the launch-era reset.
  'santa_runs', 'santa_drops',
  // Curling and penalty sets (0034) and bingo (0035) are newer still.
  'arcade_sets', 'bingo_games', 'bingo_boards', 'bingo_state',
  // 변기 폭파 rounds (0037) and 초속 0cm runs (0038) as well.
  'toilet_rounds', 'subway_runs',
  // 예굼탐정단 runs and first-clear records (0039).
  'mystery_runs', 'mystery_progress', 'mystery_start_receipts',
  'escape_runs', 'escape_bests', 'escape_episode_runs', 'escape_episode_bests',
  // 금고 털기 rounds and sealed choices (0046).
  'vault_rounds', 'vault_entries',
  // 벼락퀴즈대회 questions, rounds and answers (0063).
  'quiz_questions', 'quiz_rounds', 'quiz_entries',
  // The operator's game on/off switches (0047).
  'game_switches', 'operation_settings',
  // Every other value the operator can change (0073).
  'console_settings', 'console_version',
  // Event bonuses and the operator's own notices (0076), and what players reported (0077).
  'reward_sources', 'event_bonuses', 'event_bonus_days', 'posts', 'reports',
  // Lab checkpoints and per-slot reports (0048).
  'bungeo_shops', 'bungeo_runs',
  // 야추다이스 shared game (0055) and private scorecards (0057).
  'yacht_state', 'yacht_single_state',
  // Web push (0056) belongs to preserved users, sessions and notifications.
  'push_preferences', 'push_subscriptions', 'push_queue',
  // 제1회 예굼 올림픽 (0072).
  'olympic_attempts', 'olympic_ceremonies', 'olympic_medals', 'olympic_finals',
  // 수다방 messages, their photos and reactions (0066).
  'chat_messages', 'chat_photos', 'chat_reactions',
  // 예기요 menus and private orders (0067).
  'snack_rounds', 'snack_orders',
  // 마이룸 rooms of the trial and of the released game (0068).
  'myroom_rooms', 'myroom_addresses', 'myroom_photos', 'myroom_photo_reports', 'myroom_guestbook'];
const appendOnly = ['ledger_no_update', 'ledger_no_delete', 'inventory_no_update', 'inventory_no_delete'];
const now = Date.parse('2026-11-02T00:00:00Z');
const token = 'ca'.repeat(32);

// Keep trigger bodies intact, as Wrangler's local --file does before D1 batch().
function statements(sql: string): string[] {
  const result: string[] = [];
  let statement = '';
  for (const source of sql.split('\n')) {
    const line = source.trim();
    if (!line || line.startsWith('--')) continue;
    statement += `${line}\n`;
    if (line.endsWith(';') && (!/^CREATE TRIGGER\b/i.test(statement) || /\bEND;$/i.test(line))) {
      result.push(statement);
      statement = '';
    }
  }
  if (statement.trim()) throw new Error('Incomplete SQL statement');
  return result;
}

describe('launch reset in an isolated local D1', () => {
  let worker: Miniflare;
  let db: Database;
  let script: string;
  let reset: string[];
  let migrations: { name: string; sql: string }[];

  beforeAll(async () => {
    reset = statements(await readFile(new URL('../scripts/launch-reset.sql', import.meta.url), 'utf8'));
    const files = (await readdir(new URL('../migrations/', import.meta.url))).filter(file => file.endsWith('.sql')).sort();
    migrations = await Promise.all(files.map(async name => ({ name, sql: await readFile(new URL(`../migrations/${name}`, import.meta.url), 'utf8') })));
    const result = await build({
      entryPoints: [join(root, 'worker/index.ts')], bundle: true, format: 'esm', platform: 'browser', write: false,
      define: { Date: 'TestDate' },
      banner: { js: `class TestDate extends Date { constructor(...args) { super(...(args.length ? args : [${now}])); } static now() { return ${now}; } }` },
    });
    script = settleDeferred(result.outputFiles[0]!.text.replaceAll("unixepoch('now') * 1000", String(now)));
  });

  beforeEach(async () => {
    await worker?.dispose();
    worker = createLocalD1({ script });
    db = await worker.getD1Database('DB');
    for (const migration of migrations) await db.batch(statements(migration.sql).map(sql => db.prepare(sql)));
    await db.prepare('CREATE TABLE d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)').run();
    for (const migration of migrations) await db.prepare('INSERT INTO d1_migrations (name) VALUES (?)').bind(migration.name).run();
    const profileBytes = Array.from(await readFile(new URL('./fixtures/photo-square.webp', import.meta.url)));
    await db.batch([
      db.prepare("INSERT INTO users (id, username, display_name, password_hash, role, active, character) VALUES ('min', 'min', '민', 'unchanged-player-password', 'player', 1, 'moon'), ('admin', 'admin', '관리자', 'unchanged-admin-password', 'admin', 1, 'cat'), ('inactive', 'inactive', '휴면', 'unchanged-inactive-password', 'player', 0, NULL)"),
      db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)').bind(await hashToken(token), 'min', now + 86400000, now - 86400000),
      db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES ('admin-session', 'admin', ?, ?)").bind(now + 86400000, now - 86400000),
      db.prepare("UPDATE claw_config SET payout_every = 17, weak_pickup = 39, weak_carry = 21, updated_at = '2026-10-31T07:00:00Z'"),
      db.prepare('INSERT INTO commute_location (id, latitude, longitude) VALUES (1, 0, 0)'),
      db.prepare("INSERT INTO olympic_attempts (id, user_id, request_id, date, half, sport, engine, created_at) VALUES ('olympic-game', ?, 'olympic-request', '2027-01-04', 'am', 'archery', 1, ?)").bind('min', '2027-01-04T01:00:00Z'),
      db.prepare("INSERT INTO olympic_ceremonies (date, settled_at) VALUES ('2027-01-04', ?)").bind('2027-01-04T13:00:00Z'),
      db.prepare("INSERT INTO olympic_medals (date, sport, user_id, place, points, gold, half, detail_json) VALUES ('2027-01-04', 'archery', ?, 1, 4, 1000, 'am', '{}')").bind('min'),
      db.prepare("INSERT INTO olympic_finals (user_id, place, points, golds, silvers, bronzes, gold, tag, created_at) VALUES (?, 1, 4, 1, 0, 0, 50000, NULL, ?)").bind('min', '2027-01-04T01:00:00Z'),
      db.prepare("INSERT INTO game_settings (game_id, effective_from, settings_json, created_at, created_by) VALUES ('luck', '2026-11-03', ?, '2026-11-02T00:00:00Z', 'admin')").bind(JSON.stringify({ ...predictionRulesAt('luck', 0), participationGold: 125 })),
      db.prepare("INSERT INTO admin_changes (id, admin_id, target, before_json, after_json, effective_from, created_at) VALUES ('retained-change', 'admin', 'game:luck', ?, ?, '2026-11-03', '2026-11-02T00:00:00Z')").bind(JSON.stringify(predictionRulesAt('luck', 0)), JSON.stringify({ ...predictionRulesAt('luck', 0), participationGold: 125 })),
      db.prepare("UPDATE users SET photo_version = 7 WHERE id = 'min'"),
      db.prepare("INSERT INTO user_photos (user_id, mime, data, updated_at) VALUES ('min', 'image/webp', ?, '2026-11-01T00:00:00Z')").bind(profileBytes),
      db.prepare("INSERT INTO luck_photos (round_date, mime, data, version, updated_at) VALUES ('2026-11-01', 'image/webp', ?, 2, '2026-11-01T00:00:00Z')").bind(profileBytes),
      db.prepare("INSERT INTO announcements (kind, user_id, payload_json, created_at, reference) VALUES ('lotto', 'min', '{\"rank\":2,\"prize\":3000}', '2026-11-01T08:00:00Z', 'old-announcement')"),
      db.prepare("INSERT INTO login_attempts (bucket, attempts, expires_at) VALUES ('test:login', 3, ?) ").bind(now),
      db.prepare("INSERT INTO game_rounds (game_id, round_date, answer, hint, updated_at) VALUES ('luck', '2026-11-01', '88', 'fixture', ?) ").bind(now),
      db.prepare("INSERT INTO predictions (game_id, round_date, player_id, value, updated_at) VALUES ('luck', '2026-11-01', 'min', '87', ?)").bind(now),
      db.prepare("INSERT INTO attendance (user_id, date, streak, created_at) VALUES ('min', '2026-11-01', 6, '2026-11-01T00:00:00Z')"),
      db.prepare("INSERT INTO ledger (id, user_id, currency, amount, reason, reference, created_at, week_start) VALUES ('old-gold', 'min', 'gold', 9000, 'fixture', 'fixture:gold', '2026-11-01T00:00:00Z', NULL), ('old-score', 'min', 'score', 10, 'fixture', 'fixture:score', '2026-11-01T00:00:00Z', '2026-10-26')"),
      db.prepare("INSERT INTO inventory_ledger (id, user_id, item, amount, reason, reference, created_at) VALUES ('old-lotto', 'min', 'lotto_ticket', 3, 'fixture', 'fixture:lotto', '2026-11-01T00:00:00Z'), ('old-speetto', 'min', 'speetto_ticket', 2, 'fixture', 'fixture:speetto', '2026-11-01T00:00:00Z')"),
      db.prepare("INSERT INTO shop_purchases (id, user_id, request_id, kind, request_payload, payment, cost, date, created_at, outcome) VALUES ('old-kuji', 'min', 'old-kuji-request', 'kuji', '{}', 'gold', 300, '2026-11-01', '2026-11-01T00:00:00Z', '{}'), ('old-lotto-purchase', 'min', 'old-lotto-request', 'lotto', '{}', 'gold', 500, '2026-11-01', '2026-11-01T00:00:00Z', '{}')"),
      db.prepare("INSERT INTO kuji_boards (id, grades, created_at) VALUES (7, ?, '2026-11-01T00:00:00Z')").bind(JSON.stringify(KUJI_RULES.grades.flatMap(grade => Array(grade.count).fill(grade.grade)))),
      db.prepare("INSERT INTO kuji_claims (board_id, position, purchase_id) VALUES (7, 0, 'old-kuji')"),
      db.prepare("INSERT INTO lotto_draws (date, numbers, created_at) VALUES ('2026-11-01', '[1,2,3,4,5]', '2026-11-01T08:00:00Z')"),
      db.prepare("INSERT INTO lotto_tickets (id, draw_date, numbers) VALUES ('old-lotto-purchase', '2026-11-01', '[1,2,3,4,5]')"),
      db.prepare("INSERT INTO catchmind_rounds (id, number, drawer_id, word, normalized_word, word_history, status, image, round_date, published_at, created_at) VALUES ('old-round', 12, 'min', '사과', '사과', '[\"사과\"]', 'open', 'data:image/png;base64,Zml4dHVyZQ==', '2026-11-01', '2026-11-01T00:00:00Z', '2026-11-01T00:00:00Z')"),
      // Prompts used before drawers wrote their own answers (migration 0029).
      db.prepare("INSERT INTO catchmind_used_words (word, round_id, used_at) VALUES ('사과', 'old-round', '2026-11-01T00:00:00Z')"),
      db.prepare("UPDATE catchmind_turn SET drawer_id = 'min', round_id = 'old-round' WHERE id = 1"),
      db.prepare("INSERT INTO catchmind_requests (id, user_id, request_id, action, round_id, result_round_id, payload_hash, created_at) VALUES ('old-request', 'min', 'old-catchmind-request', 'guess', 'old-round', 'old-round', 'fixture', '2026-11-01T00:00:00Z')"),
      db.prepare("INSERT INTO catchmind_guesses (id, round_id, player_id, answer, normalized_answer, correct, created_at) VALUES ('old-request', 'old-round', 'min', '배', '배', 0, '2026-11-01T00:00:00Z')"),
      db.prepare("INSERT INTO claw_accounts (user_id, free_coins, purchased_coins, last_grant_slot, board_json, generation, version, power_counter) VALUES ('min', 2, 4, 1, '{}', 3, 5, 7)"),
      db.prepare("INSERT INTO claw_plays (id, user_id, request_id, generation, version, claw_x, caught, score, gold, clear_bonus, result_json, created_at) VALUES ('old-play', 'min', 'old-play-request', 3, 5, 0.5, 1, 1, 10, 0, '{}', '2026-11-01T00:00:00Z')"),
      db.prepare("INSERT INTO claw_coin_purchases (id, user_id, request_id, quantity, cost, created_at) VALUES ('old-coins', 'min', 'old-coins-request', 5, 500, '2026-11-01T00:00:00Z')"),
      db.prepare("INSERT INTO slot_spins (id, user_id, request_id, cost, reels, prize, date, created_at) VALUES ('retained-slot', 'min', 'retained-slot-request', 500, '[\"banana\",\"apple\",\"seven\"]', 0, '2026-11-01', '2026-11-01T00:00:00Z')"),
      db.prepare("INSERT INTO nickname_tags (id, user_id, request_id, grade, text, equipped, date, created_at) VALUES ('retained-tag', 'min', 'retained-tag-request', 'A', '반짝이는', 1, '2026-11-01', '2026-11-01T00:00:00Z')"),
      db.prepare("INSERT INTO nickname_tags (id, user_id, request_id, grade, text, equipped, date, created_at) VALUES ('retained-material', 'min', 'retained-material-request', 'B', '반짝이는', 0, '2026-11-01', '2026-11-01T00:00:00Z')"),
      db.prepare("INSERT INTO nickname_tag_evolutions (id, user_id, request_id, base_id, material_id, text, from_grade, to_grade, material_grade, chance, success, material_lost, cost, date, created_at) VALUES ('retained-evolution', 'min', 'retained-evolution-request', 'retained-tag', 'retained-material', '반짝이는', 'B', 'A', 'B', 15, 1, 1, 0, '2026-11-01', '2026-11-01T00:00:00Z')"),
      db.prepare("INSERT INTO tag_ticket_ledger (id, user_id, amount, reason, reference, created_at) VALUES ('retained-tag-ticket', 'min', 5, '별명 뽑기권 지급', 'tag:grant:welcome:min', '2026-11-01T00:00:00Z')"),
      db.prepare("INSERT INTO ranking_settlements (period, key, settled_at) VALUES ('week', '2026-10-26', '2026-11-02T00:01:00Z')"),
      db.prepare("INSERT INTO ranking_results (period, key, user_id, place, score, gold, players) VALUES ('week', '2026-10-26', 'min', 1, 10, 300, 3)"),
      // The notification below populates push_queue through the actual trigger.
      db.prepare("INSERT INTO yacht_single_state (user_id, version, game_json, best, reward_date, token) VALUES ('min', 5, '{}', 120, '2026-11-02', 'roll')"),
      db.prepare("INSERT INTO push_preferences (user_id, preferences_json) VALUES ('min', ?)")
        .bind(JSON.stringify({ ...DEFAULT_PUSH_PREFERENCES, categories: { ...DEFAULT_PUSH_PREFERENCES.categories, rewards: true } })),
      db.prepare(`INSERT INTO push_subscriptions (session_hash, endpoint, p256dh, auth)
        SELECT token_hash, 'https://push.invalid/device', 'fixture-key', 'fixture-auth' FROM sessions WHERE user_id = 'min'`),
      db.prepare(`INSERT INTO notifications (kind, audience, user_id, actor_id, payload_json, created_at, reference)
        VALUES ('speetto', 'all', NULL, 'min', '{"kind":"speetto","prize":1500}', '2026-11-01T00:00:00Z', 'retained-notification')`),
      db.prepare("INSERT INTO achievements (user_id, key, period_key, unlocked_at, claimed_at, reward_gold) VALUES ('min', 'welcome', '', '2026-11-01T00:00:00Z', '2026-11-01T00:00:00Z', 50)"),
      db.prepare("INSERT INTO achievement_scans (user_id, stock_limit_date, stock_limit_date_v2) VALUES ('min', '2026-10-30', '2026-10-29')"),
      db.prepare("INSERT INTO stock_ticks (ticker, at, price) VALUES ('YEGM', 1, 500)"),
      db.prepare("INSERT INTO stock_daily (ticker, date, open, high, low, close, prev_close) VALUES ('YEGM', '2026-11-05', 500, 510, 490, 505, 495)"),
      db.prepare("INSERT INTO stock_events (id, ticker, kind, effect_bp, apply_at, created_at) VALUES ('retained-event', 'MINJ', 'game', 400, 1, 'x')"),
      db.prepare("INSERT INTO stock_news (id, ticker, kind, publish_at, headline, body, created_at) VALUES ('retained-news', 'YEGM', 'news', 1, '제목', '본문', 'x')"),
      db.prepare("INSERT INTO stock_holdings (user_id, ticker, quantity, cost_basis) VALUES ('min', 'YEGM', 1, 505)"),
      db.prepare("INSERT INTO stock_trades (id, user_id, request_id, ticker, side, quantity, price, fee, total, date, created_at) VALUES ('retained-trade', 'min', 'retained-trade', 'YEGM', 'buy', 1, 500, 5, 505, '2026-11-05', 'x')"),
      db.prepare("INSERT INTO market_holidays (date, reason, created_by, created_at) VALUES ('2026-12-03', '선거', 'admin', 'x')"),
      db.prepare("INSERT INTO ai_usage (date, calls, cost_micro_usd) VALUES ('2026-11-05', 1, 1000)"),
      db.prepare("INSERT INTO ai_reservations (id, date, estimate) VALUES ('retained-ai-reservation', '2026-11-05', 30000)"),
      db.prepare("INSERT INTO freethrow_sets (id, user_id, request_id, slot, date, engine, shots, made, created_at) VALUES ('00000000-0000-4000-8000-000000000001', 'min', 'retained-freethrow-request', 164703, '2026-11-07', 1, 1, 0, '2026-11-07T03:00:00Z')"),
      db.prepare("INSERT INTO freethrow_shots (id, set_id, shot_index, power, aim, made, kind, created_at) VALUES ('retained-shot', '00000000-0000-4000-8000-000000000001', 0, 10, 0, 0, 'short', '2026-11-07T03:00:01Z')"),
      db.prepare("INSERT INTO santa_runs (id, user_id, request_id, slot, date, engine, drops, hits, created_at) VALUES ('00000000-0000-4000-8000-000000000002', 'min', 'retained-santa-request', 41231, '2026-11-10', 1, 1, 0, '2026-11-10T03:00:00Z')"),
      db.prepare("INSERT INTO santa_drops (id, run_id, house_index, release_ms, hit, kind, created_at) VALUES ('retained-drop', '00000000-0000-4000-8000-000000000002', 0, -1, 0, 'pass', '2026-11-10T03:00:01Z')"),
      db.prepare("INSERT INTO subway_runs (id, user_id, request_id, slot, date, engine, created_at) VALUES ('00000000-0000-4000-8000-000000000004', 'min', 'retained-subway-request', 495800, '2026-11-29', 1, '2026-11-29T03:00:00Z')"),
      db.prepare("INSERT INTO arcade_sets (id, user_id, game, request_id, slot, date, engine, created_at) VALUES ('00000000-0000-4000-8000-000000000003', 'min', 'curling', 'retained-curling-request', 165000, '2026-11-20', 1, '2026-11-20T03:00:00Z')"),
      db.prepare("INSERT INTO bingo_games (id, number, leader_id, request_id, topic, lines, words_json, source, status, created_at) VALUES ('retained-bingo', 1, 'min', 'retained-bingo-request', '과일', 3, '[]', 'manual', 'filling', '2026-11-20T03:00:00Z')"),
      db.prepare("INSERT INTO bingo_boards (game_id, user_id, cells_json, submitted_at) VALUES ('retained-bingo', 'min', '[]', '2026-11-20T03:00:01Z')"),
      db.prepare("INSERT INTO toilet_rounds (id, round_date, half, order_json, slots, pushes_json, push_count, turn, turn_started_at, status, token, created_at) VALUES ('2026-11-23:pm', '2026-11-23', 'pm', '[\"min\"]', 3, '[]', 1, 0, '2026-11-23T04:00:00Z', 'playing', 'retained-toilet', '2026-11-23T04:00:00Z')"),
      db.prepare("INSERT INTO vault_rounds (id, opens_at, closes_at, base, carry) VALUES ('2027-01-04:1', '2027-01-04T00:00:00.000Z', '2027-01-04T01:00:00.000Z', 3000, 0)"),
      db.prepare("INSERT INTO vault_entries (round_id, user_id, amount, entered_at) VALUES ('2027-01-04:1', 'min', 0, '2027-01-04T00:00:01.000Z')"),
      db.prepare("INSERT INTO quiz_questions (id, category, level, question, question_key, options_json, answer, explanation, created_at, round_id) VALUES (1, '음식', '쉬움', '문제', '문제', '[\"가\",\"나\",\"다\",\"라\",\"마\"]', 0, '해설', '2027-01-04T00:00:00.000Z', '2027-01-04:0900')"),
      db.prepare("INSERT INTO quiz_rounds (id, opens_at, closes_at, prize, score, carry, question_id) VALUES ('2027-01-04:0900', '2027-01-04T00:00:00.000Z', '2027-01-04T00:10:00.000Z', 60, 6, 0, 1)"),
      db.prepare("INSERT INTO quiz_entries (round_id, user_id, started_at) VALUES ('2027-01-04:0900', 'min', '2027-01-04T00:00:01.000Z')"),
      db.prepare("INSERT INTO snack_rounds (round_date, closes_at, menus_json) VALUES ('2027-01-04', '2027-01-04T12:00:00.000Z', '[\"치즈 라면\",\"국물 떡볶이\",\"페퍼로니 피자\",\"바삭 민두\",\"반반 치킨\"]')"),
      db.prepare("INSERT INTO snack_orders (round_date, user_id, cards_json, request, ordered_at) VALUES ('2027-01-04', 'min', '[1,2,3,4,5]', 0, '2027-01-04T00:00:01.000Z')"),
      db.prepare("INSERT INTO myroom_rooms (user_id, lab, revision, room_json, saved_at) VALUES ('min', 1, 1, '{}', '2027-01-04T00:00:00.000Z')"),
      db.prepare(`INSERT INTO myroom_guestbook (room_id, author_room_id, request_id, message, created_at)
        SELECT a.room_id, b.room_id, 'one-note', '반가워!', 1 FROM myroom_addresses a JOIN myroom_addresses b ON a.lab = b.lab
        WHERE a.user_id = 'min' AND b.user_id = 'admin' AND a.lab = 1`),
      db.prepare("INSERT INTO myroom_photos (id, user_id, lab, mime, data, created_at, used_at) VALUES ('photo-one', 'min', 1, 'image/webp', x'00', 1, 1)"),
      db.prepare("INSERT INTO myroom_photo_reports (photo_id, user_id, reason, created_at) VALUES ('photo-one', 'min', 'other', 1)"),
      db.prepare("INSERT INTO chat_messages (id, user_id, request_id, photo_width, photo_height, photo_until, version, created_at) VALUES (1, 'min', 'chat-one', 1, 1, 9, 1, 1)"),
      db.prepare("INSERT INTO chat_photos (message_id, mime, data, expires_at) VALUES (1, 'image/webp', x'00', 9)"),
      db.prepare("INSERT INTO chat_reactions (message_id, user_id, kind, created_at) VALUES (1, 'min', 'heart', 1)"),
      db.prepare("INSERT INTO bungeo_shops (user_id, revision, profile_json, is_admin, request_id, request_hash, updated_at) VALUES ('min', 1, '{}', 0, 'req', 'hash', 1)"),
      db.prepare("INSERT INTO bungeo_runs (user_id, slot, is_admin, started_at, finished_at, expired, elapsed, action_count, level, heat, mix, molds, visitors, stats_json) VALUES ('min', 0, 0, 1, 2, 0, 1, 0, 1, 1, 0, 4, 20, '{}')"),
      db.prepare(`INSERT INTO operation_settings (target, effective_from, settings_json, updated_at, updated_by)
        VALUES ('claw', '2027-01-05', '{"startHour":7,"intervalHours":5}', '2027-01-04T00:00:00.000Z', 'admin')`),
      db.prepare("INSERT INTO console_settings (key, at, value_json, change_id) VALUES ('grip.payoutEvery', 1, '5', NULL)"),
      db.prepare("INSERT INTO event_bonuses (id, name, currency, target, from_at, until_at, times, cap) VALUES ('retained-event', '이벤트', 'gold', 'all', 0, 1, 2, 100)"),
      db.prepare("INSERT INTO event_bonus_days (event_id, user_id, date, amount) VALUES ('retained-event', 'min', '2027-01-04', 10)"),
      db.prepare("INSERT INTO posts (id, title, summary, lines_json, at, created_by) VALUES ('retained-post', '제목', '요약', '[]', 1, 'admin')"),
      db.prepare("INSERT INTO reports (kind, item_id, user_id, reason, created_at) VALUES ('chat', 1, 'min', 'other', 1)"),
      db.prepare("INSERT INTO game_switches (game_id, enabled, updated_at, updated_by) VALUES ('claw', 0, '2027-01-04T00:00:00.000Z', 'admin')"),
      db.prepare("INSERT INTO mystery_runs (user_id, episode_id, run_id, content_version, state_json, start_request_id, started_at, updated_at) VALUES ('min', 'ep01', '00000000-0000-4000-8000-000000000005', '2026-11-30.1', '{}', 'retained-mystery-request', '2026-11-30T03:00:00Z', '2026-11-30T03:00:00Z')"),
      db.prepare("INSERT INTO mystery_start_receipts (user_id, episode_id, request_id, run_id) SELECT user_id, episode_id, start_request_id, run_id FROM mystery_runs"),
      db.prepare("INSERT INTO mystery_progress (user_id, episode_id, first_started_at) VALUES ('min', 'ep01', '2026-11-30T03:00:00Z')"),
      db.prepare("INSERT INTO escape_episode_runs VALUES (2, 'arcade', 'min', 'garden', 1, '{}', 1000)"),
      db.prepare("INSERT INTO escape_episode_bests VALUES (2, 'arcade', 'min', 'min', 1000, 0, 2000)"),
      db.prepare("INSERT INTO escape_runs VALUES ('arcade', 'min', 'pilot', 1, '{}', 1000)"),
      db.prepare("INSERT INTO escape_bests VALUES ('arcade', 'min', 'min', 1000, 0, 2000)"),
    ]);
  });
  afterAll(async () => { await worker?.dispose(); });

  async function contents(tables: string[]) {
    return Object.fromEntries(await Promise.all(tables.map(async table => [table, (await db.prepare(`SELECT * FROM ${table} ORDER BY 1, 2`).all()).results])));
  }
  async function triggers() {
    return (await db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'trigger' ORDER BY name").all<{ name: string; sql: string }>()).results;
  }
  async function request(path: string, method = 'GET') {
    return worker.dispatchFetch(`http://localhost${path}`, { method,
      headers: { cookie: `yegoom_session=${token}`, ...(method === 'GET' ? {} : { origin: 'http://localhost', 'content-type': 'application/json' }) },
      ...(method === 'GET' ? {} : { body: '{}' }),
    });
  }

  it('clears launch-era game records, preserves accounts/configuration and later slot receipts, and restores the exact immutable triggers', async () => {
    const existingTables = (await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'").all<{ name: string }>()).results.map(row => row.name).sort();
    expect(existingTables).toEqual([...cleared, ...preserved, 'catchmind_turn'].sort());
    for (const table of [...cleared, ...preserved]) expect(await db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).first('count'), table).toBeGreaterThan(0);
    const before = await contents(preserved);
    const originalTriggers = await triggers();
    const results = await db.batch<Record<string, unknown>>(reset.map(sql => db.prepare(sql)));
    for (const table of cleared) expect(await db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).first('count'), table).toBe(0);
    expect(await contents(preserved)).toEqual(before);
    expect(await db.prepare("SELECT id, request_id, cost, reels, prize FROM slot_spins WHERE id = 'retained-slot'").first())
      .toEqual({ id: 'retained-slot', request_id: 'retained-slot-request', cost: 500, reels: '["banana","apple","seven"]', prize: 0 });
    expect(await triggers()).toEqual(originalTriggers);
    expect((await triggers()).filter(trigger => appendOnly.includes(trigger.name))).toHaveLength(4);
    expect(await db.prepare('SELECT * FROM catchmind_turn').all()).toMatchObject({ results: [{ id: 1, drawer_id: null, round_id: null }] });
    expect(results.flatMap(result => result.results).filter(row => 'cleared_table' in row)
      .sort((a, b) => String(a.cleared_table).localeCompare(String(b.cleared_table))))
      .toEqual([...cleared].sort().map(cleared_table => ({ cleared_table, remaining: 0 })));

    // The existing session still authenticates; reads create a fresh wallet/first board.
    const bootstrapResponse = await request('/api/bootstrap');
    expect(bootstrapResponse.status).toBe(200);
    const bootstrap = await bootstrapResponse.json() as BootstrapResponse;
    expect(bootstrap.user).toMatchObject({ id: 'min', displayName: '민', photoVersion: 7, character: 'moon', gold: 0, weeklyScore: 0 });
    // The reset predates the notification centre, so the seeded notice survives.
    // It is a day old, so it counts as unread without riding along for the toast.
    expect(bootstrap.notifications.unread).toBe(1);
    expect(bootstrap.notifications.recent).toEqual([]);
    expect(await db.prepare("SELECT actor_id FROM notifications WHERE reference = 'retained-notification'").first('actor_id')).toBe('min');
    const retainedPhoto = await request('/api/users/min/photo?v=7');
    expect(retainedPhoto.status).toBe(200);
    expect(Buffer.from(await retainedPhoto.arrayBuffer())).toEqual(await readFile(new URL('./fixtures/photo-square.webp', import.meta.url)));
    expect(bootstrap.attendance).toMatchObject({ claimed: false, streak: 1, cycleDay: 1 });
    expect(bootstrap.claw).toMatchObject({ coins: 0 });
    const kujiResponse = await request('/api/shop/kuji');
    expect(kujiResponse.status).toBe(200);
    const { kuji } = await kujiResponse.json() as KujiResponse;
    expect(kuji).toMatchObject({ boardId: 1, remaining: 100, purchasedToday: 0 });
    expect(kuji.cells.every(cell => cell.grade === null && cell.buyerId === null)).toBe(true);
    const clawResponse = await request('/api/claw');
    expect(clawResponse.status).toBe(200);
    expect(await clawResponse.json() as ClawResponse).toMatchObject({ coins: 0, generation: 1, version: 0 });
    const attendanceResponse = await request('/api/me/attendance', 'POST');
    expect(attendanceResponse.status).toBe(200);
    expect(await attendanceResponse.json() as AttendanceClaimResponse).toMatchObject({ awarded: true, attendance: { claimed: true, streak: 1, cycleDay: 1 }, user: { gold: ATTENDANCE_RULES.gold[0]! } });
    await db.prepare("INSERT INTO inventory_ledger (id, user_id, item, amount, reason, reference, created_at) VALUES ('new-ticket', 'min', 'lotto_ticket', 1, 'test', 'after-reset:ticket', '2026-11-02T00:00:00Z')").run();
    expect(await db.prepare("SELECT gold, lotto_tickets, speetto_tickets FROM user_balances WHERE user_id = 'min'").first())
      .toEqual({ gold: ATTENDANCE_RULES.gold[0]!, lotto_tickets: 1, speetto_tickets: 0 });
    for (const table of ['ledger', 'inventory_ledger']) {
      await expect(db.prepare(`UPDATE ${table} SET amount = amount + 1`).run()).rejects.toThrow('append-only');
      await expect(db.prepare(`DELETE FROM ${table}`).run()).rejects.toThrow('append-only');
    }
    // The first attendance claim can add an achievement, a notice and a
    // queued push. All three were compared immediately after the reset above.
    const stable = preserved.filter(table => !['achievements', 'notifications', 'push_queue'].includes(table));
    expect(await contents(stable)).toEqual(Object.fromEntries(stable.map(table => [table, before[table]])));
    expect(await db.prepare("SELECT claimed_at FROM achievements WHERE user_id = 'min' AND key = 'attend_first'").first('claimed_at')).toBeNull();
  });

  it('rolls back deletions and dropped triggers together if the D1 batch fails partway', async () => {
    const allTables = [...cleared, ...preserved, 'catchmind_turn'];
    const before = await contents(allTables);
    const originalTriggers = await triggers();
    const failing = [...reset];
    failing.splice(failing.findIndex(sql => /^CREATE TRIGGER/.test(sql)), 0, "INSERT INTO users (id) VALUES ('invalid-incomplete-user');");
    await expect(db.batch(failing.map(sql => db.prepare(sql)))).rejects.toThrow('NOT NULL constraint failed');
    expect(await contents(allTables)).toEqual(before);
    expect(await triggers()).toEqual(originalTriggers);
    await expect(db.prepare('DELETE FROM ledger').run()).rejects.toThrow('append-only');
    await expect(db.prepare('DELETE FROM inventory_ledger').run()).rejects.toThrow('append-only');
  });
});

describe('launch reset operator confirmation', () => {
  it('runs no command for anything except exact RESET, then executes the file and read-only checks', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'yegoom-reset-cli-'));
    const log = join(directory, 'invocations.jsonl');
    const mock = join(directory, 'npx');
    try {
      // A local fake npx captures arguments. This test never runs Wrangler or a remote command.
      await writeFile(mock, `#!${process.execPath}\nrequire('node:fs').appendFileSync(process.env.RESET_TEST_LOG, JSON.stringify(process.argv.slice(2)) + '\\n');\n`);
      await chmod(mock, 0o700);
      const env = { ...process.env, PATH: `${directory}:${process.env.PATH}`, RESET_TEST_LOG: log };
      for (const input of ['', '\n', 'reset\n', ' RESET\n', 'RESET \n', 'yes\n', 'RESETplease\n']) {
        const result = spawnSync(process.execPath, ['scripts/launch-reset.mjs'], { cwd: root, input, env, encoding: 'utf8' });
        expect(result.status, input).toBe(1);
        expect(result.stdout).toContain('yegoom-db의 기록을 모두 지웁니다. 계속하려면 RESET 입력');
        expect(result.stdout).toContain('DB 명령을 실행하지 않았습니다.');
        await expect(readFile(log, 'utf8')).rejects.toThrow();
      }
      const confirmed = spawnSync(process.execPath, ['scripts/launch-reset.mjs'], { cwd: root, input: 'RESET\n', env, encoding: 'utf8' });
      expect(confirmed.status, confirmed.stderr).toBe(0);
      const calls = (await readFile(log, 'utf8')).trim().split('\n').map(line => JSON.parse(line) as string[]);
      expect(calls).toHaveLength(3);
      expect(calls[1]).toEqual(['wrangler', 'd1', 'execute', 'yegoom-db', '--remote', '--file', 'scripts/launch-reset.sql']);
      for (const call of [calls[0]!, calls[2]!]) {
        expect(call.slice(0, 6)).toEqual(['wrangler', 'd1', 'execute', 'yegoom-db', '--remote', '--command']);
        expect(statements(call[6]!)).toSatisfy((queries: string[]) => queries.every(sql => /^SELECT\b/.test(sql)));
      }
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});

describe('launch profile additive migration', () => {
  let instance: Miniflare;
  let database: Database;
  let oldMigrations: string[];
  let launchMigration: string[];
  beforeAll(async () => {
    const names = (await readdir(new URL('../migrations/', import.meta.url))).filter(name => name.endsWith('.sql')).sort();
    oldMigrations = await Promise.all(names.filter(name => name < '0007').map(name => readFile(new URL(`../migrations/${name}`, import.meta.url), 'utf8')));
    launchMigration = statements(await readFile(new URL('../migrations/0007_launch_profiles.sql', import.meta.url), 'utf8'));
  });
  beforeEach(async () => {
    await instance?.dispose();
    instance = createLocalD1();
    database = await instance.getD1Database('DB');
    for (const sql of oldMigrations) await database.batch(statements(sql).map(statement => database.prepare(statement)));
    await database.prepare(`INSERT INTO users (id, username, display_name, password_hash, role)
      VALUES ('first', 'first', 'Name', 'unchanged-password', 'player'), ('second', 'second', 'Other', 'other-password', 'player')`).run();
    await database.prepare(`INSERT INTO sessions (token_hash, user_id, expires_at, created_at)
      VALUES ('preserved-session', 'first', ?, ?)`).bind(now + 86400000, now).run();
  });
  afterAll(async () => { await instance?.dispose(); });

  it('refuses existing active nickname duplicates before adding any columns or tables', async () => {
    await database.prepare("UPDATE users SET display_name = 'name' WHERE id = 'second'").run();
    const before = (await database.prepare('SELECT * FROM users ORDER BY id').all()).results;
    await expect(database.batch(launchMigration.map(sql => database.prepare(sql)))).rejects.toThrow('UNIQUE');
    expect((await database.prepare('PRAGMA table_info(users)').all<{ name: string }>()).results.some(column => column.name === 'photo_version')).toBe(false);
    expect(await database.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name IN ('user_photos', 'announcements', 'luck_photos', 'users_active_display_name_idx')").first('n')).toBe(0);
    expect((await database.prepare('SELECT * FROM users ORDER BY id').all()).results).toEqual(before);
  });

  it('preserves existing account/session values and the old SQL write contract when applied before deployment', async () => {
    const before = (await database.prepare('SELECT id, username, display_name, password_hash, role, active, character FROM users ORDER BY id').all()).results;
    await database.batch(launchMigration.map(sql => database.prepare(sql)));
    expect((await database.prepare('SELECT id, username, display_name, password_hash, role, active, character FROM users ORDER BY id').all()).results).toEqual(before);
    expect((await database.prepare('SELECT photo_version FROM users').all<{ photo_version: number | null }>()).results.every(row => row.photo_version === null)).toBe(true);
    expect(await database.prepare('SELECT COUNT(*) AS n FROM sessions').first('n')).toBe(1);
    // These are the pre-launch column lists; additive columns need no old-app writes.
    await database.prepare("INSERT INTO attendance (user_id, date, streak, created_at) VALUES ('first', '2026-11-02', 1, '2026-11-02T00:00:00Z')").run();
    await database.prepare("INSERT INTO ledger (id, user_id, currency, amount, reason, reference, created_at) VALUES ('compat-gold', 'first', 'gold', 100, 'compatibility', 'compat:attendance', '2026-11-02T00:00:00Z')").run();
    await database.prepare("INSERT INTO users (id, username, display_name, password_hash, role) VALUES ('new', 'new', 'New', 'old-column-list', 'player')").run();
    expect(await database.prepare("SELECT SUM(amount) AS gold FROM ledger WHERE user_id = 'first'").first('gold')).toBe(100);
    await expect(database.prepare('DELETE FROM ledger').run()).rejects.toThrow('append-only');
    for (const table of ['user_photos', 'announcements', 'luck_photos']) expect(await database.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first('n')).toBe(0);
  });
});
