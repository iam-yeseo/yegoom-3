import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, unlinkSync } from 'node:fs';
import { resolve } from 'node:path';
import { pbkdf2Sync, randomBytes } from 'node:crypto';
import { build } from 'esbuild';

const wrangler = 'node_modules/wrangler/bin/wrangler.js';
const env = { ...process.env, CI: 'true' };
// Extra launch-date browser fixtures run in their own local Worker and D1.
// These options belong only to this test harness, never the production Worker.
const port = Number(process.env.E2E_PORT ?? 8788);
const timestamp = Date.parse(process.env.E2E_NOW ?? '2026-10-30T00:00:00Z');
// Everything normally happens at one instant. With E2E_FLOW=1 the clock starts there and goes on, for looking at the
// app by hand or on a phone: a second play has to wait for the claw, as it does for a player.
const shift = process.env.E2E_FLOW === '1' ? Date.now() - timestamp : null;
const clock = shift === null ? String(timestamp) : `(Date.now() - ${shift})`;
if (!Number.isInteger(port) || port < 1024 || port > 55000 || !Number.isFinite(timestamp)) throw new Error('Invalid E2E_PORT or E2E_NOW fixture');
mkdirSync('.test-build', { recursive: true });
// Every run gets a fresh local database. Keep the append-only ledger triggers
// intact instead of deleting accounting rows between browser test runs.
const state = mkdtempSync(`.test-build/e2e-${port}-`);
// Time-boundary suites serve ONE database from several Workers, each frozen at
// its own instant (23:49, 23:50, 00:00 ...). E2E_PERSIST_DIR names that shared
// database directory: the first server creates, migrates and seeds it, and a
// server started with E2E_ATTACH=1 only serves what is already there. Every
// server keeps its own build files (its clock is compiled into worker.js).
const persist = process.env.E2E_PERSIST_DIR ? resolve(process.env.E2E_PERSIST_DIR) : state;
const attach = process.env.E2E_ATTACH === '1';
if (attach && !process.env.E2E_PERSIST_DIR) throw new Error('E2E_ATTACH needs E2E_PERSIST_DIR');
mkdirSync(persist, { recursive: true });
const cleanup = () => {
  rmSync(state, { recursive: true, force: true });
  if (!attach) rmSync(persist, { recursive: true, force: true });
};
process.once('exit', cleanup);
const configPath = `${state}/wrangler.json`;
const config = JSON.parse(readFileSync('wrangler.jsonc', 'utf8'));
config.main = './worker.js';
config.assets.directory = '../../dist';
for (const database of config.d1_databases) database.migrations_dir = '../../migrations';
// A fixed, test-only stock seed; production reads its own Worker secret.
config.vars = { ...config.vars, STOCK_SEED_SECRET: 'e2e-only-stock-seed-secret-2026' };
writeFileSync(configPath, JSON.stringify(config));

// Freeze time only in the compiled test artifact, just like integration tests.
// This still runs real login, Worker and D1 code. Production has no clock hook,
// header, environment override or test seed endpoint.
const artifact = await build({
  entryPoints: ['worker/index.ts'], bundle: true, format: 'esm', platform: 'browser', write: false,
  define: { Date: 'TestDate' },
  // With a frozen clock every escape-room run takes 0 ms. The shortest accepted
  // time is covered with a moving clock in tests/escape.test.ts instead.
  plugins: [{ name: 'frozen-escape-pace', setup(bundle) {
    bundle.onLoad({ filter: /[\\/]worker[\\/]escape-pace\.ts$/ }, () => ({ contents: 'export const shortestClear = () => 0;' }));
    // The browser tests move their own clock forward; the server's clock stays where it is.
    bundle.onLoad({ filter: /[\\/]worker[\\/]solo-pace\.ts$/ }, () => ({ contents: 'export const coversPlay = () => true; export const arcadePlayMs = () => 0;' }));
  } }, ...(process.env.E2E_ROOM_RELEASED === '1' ? [{ name: 'released-room', setup(bundle) {
    // 마이룸 as it will be once its trial is over: the one switch that the release turns, in this artifact only.
    bundle.onLoad({ filter: /[\\/]shared[\\/]balance\.ts$/ }, ({ path }) => {
      const source = readFileSync(path, 'utf8'), trial = /(ROOM_RULES[^=]*= \{\s*lab: )true/;
      if (!trial.test(source)) throw new Error('ROOM_RULES.lab was not found');
      // Nobody has decided what the glass case costs. A test that buys it brings a price of its own.
      const price = Number(process.env.E2E_DOME_PRICE) || null, open = /(\n  dome: )null/;
      if (price && !open.test(source)) throw new Error('ROOM_RULES.dome was not found');
      return { contents: source.replace(trial, '$1false').replace(open, `$1${price}`), loader: 'ts' };
    });
  } }] : [])],
  banner: { js: `class TestDate extends Date { constructor(...args) { super(...(args.length ? args : [${clock}])); } static now() { return ${clock}; } }` },
});
// The Worker checks achievements after it has answered (context.waitUntil).
// Browser tests read state right after a response, so this test artifact waits
// for that deferred work first (the same wrapper as tests/settle-deferred.ts).
const exported = /export\s*\{\s*(\w+)\s+as\s+default\s*\};?\s*$/;
const compiled = artifact.outputFiles[0].text.replaceAll("unixepoch('now') * 1000", shift === null ? String(timestamp) : `(unixepoch('now') * 1000 - ${shift})`);
const entry = compiled.match(exported)?.[1];
if (!entry) throw new Error('Worker default export was not found');
writeFileSync(`${state}/worker.js`, `${compiled.replace(exported, '')}
const settled_default = { ...${entry}, async fetch(request, env, context) {
  const pending = [];
  const response = await ${entry}.fetch(request, env, { waitUntil: promise => { pending.push(promise); }, passThroughOnException: () => context?.passThroughOnException?.() });
  await Promise.all(pending);
  return response;
},
// A Cron run triggered by a test (/cdn-cgi/handler/scheduled) happens at this
// artifact's frozen instant, like everything else it does, and has finished
// when the trigger returns.
async scheduled(event, env, context) {
  const pending = [];
  await ${entry}.scheduled({ cron: event.cron, scheduledTime: ${clock}, noRetry() {} }, env, { waitUntil: promise => { pending.push(promise); }, passThroughOnException() {} });
  await Promise.all(pending);
} };
export { settled_default as default };`);
const run = (args) => {
  const result = spawnSync(process.execPath, [wrangler, ...args, '--config', configPath], { env, stdio: 'inherit' });
  if (result.status !== 0) { cleanup(); process.exit(result.status || 1); }
};
if (!attach) run(['d1', 'migrations', 'apply', 'DB', '--local', '--persist-to', persist]);
// This fixed password exists exclusively in an isolated local browser-test database.
const salt = randomBytes(16);
const passwordHash = `pbkdf2-sha256$100000$${salt.toString('hex')}$${pbkdf2Sync('e2e-only-password-2026', salt, 100000, 32, 'sha256').toString('hex')}`;
const statements = ['min', 'siwon', 'yeseo', 'admin'].map(username =>
  `INSERT INTO users (id, username, display_name, password_hash, role) VALUES ('e2e-${username}', '${username}', '${username}', '${passwordHash}', '${username === 'admin' ? 'admin' : 'player'}');`);
if (process.env.E2E_PROFILE === 'commute') {
  statements.push(`INSERT INTO users (id, username, display_name, password_hash, role) VALUES ('e2e-soeun', 'soeun', '소은', '${passwordHash}', 'player');`);
  statements.push('INSERT INTO commute_location (id, latitude, longitude) VALUES (1, 0, 0);');
}
// A six-day streak earns the seventh-day reward today. A September record
// verifies that changing calendar months loads server history rather than the
// current month's bootstrap days. Legacy browser attendance is never seeded.
for (const [date, streak] of [
  ['2026-09-29', 1], ['2026-10-24', 1], ['2026-10-25', 2],
  ['2026-10-26', 3], ['2026-10-27', 4], ['2026-10-28', 5], ['2026-10-29', 6],
]) {
  const createdAt = `${date}T00:00:00.000Z`;
  statements.push(`INSERT INTO attendance (user_id, date, streak, created_at) VALUES ('e2e-min', '${date}', ${streak}, '${createdAt}');`);
  statements.push(`INSERT INTO ledger (id, user_id, currency, amount, reason, reference, created_at) VALUES ('fixture-attendance-${date}', 'e2e-min', 'gold', 100, '출석 보상', 'attendance:${date}:e2e-min', '${createdAt}');`);
}
// Test-only spending money and coupons; production has no automatic grants.
for (const username of ['min', 'siwon', 'yeseo']) {
  statements.push(`INSERT INTO ledger (id, user_id, currency, amount, reason, reference, created_at) VALUES ('fixture-gold-${username}', 'e2e-${username}', 'gold', 10000, '브라우저 테스트 시작 골드', 'fixture:gold:${username}', '2026-10-23T00:00:00.000Z');`);
  for (const item of ['lotto_ticket', 'speetto_ticket']) {
    statements.push(`INSERT INTO inventory_ledger (id, user_id, item, amount, reason, reference, created_at) VALUES ('fixture-${item}-${username}', 'e2e-${username}', '${item}', 2, '브라우저 테스트 이용권', 'fixture:${item}:${username}', '2026-10-23T00:00:00.000Z');`);
  }
}
// Only min holds nickname draw tickets here, so the other fixtures keep paying
// gold. The real grant is migration 0018, which runs before these users exist.
statements.push(`INSERT INTO tag_ticket_ledger (id, user_id, amount, reason, reference, created_at) VALUES ('fixture-tag-ticket-min', 'e2e-min', 2, '브라우저 테스트 뽑기권', 'fixture:tag_ticket:min', '2026-10-23T00:00:00.000Z');`);
// The migration seeds the stock cursor at the real clock; start it at the
// frozen fixture's previous close so prices replay deterministically.
statements.push(`UPDATE stock_state SET last_tick_at = ${Date.parse('2026-10-29T18:00:00+09:00')};`);
// Real, untouched physics boards provide repeatable single/multiple catches.
// Seeds were re-chosen for the 15 doll types (a type count changes every layout).
// Only this isolated fixture selects the board and the tenth (strong) attempt;
// production has no seed endpoint, forced outcome, or browser-only physics.
const physicsArtifact = await build({
  entryPoints: ['shared/claw-physics.ts'], bundle: true, format: 'esm', platform: 'node', write: false,
});
const { createBoard } = await import(`data:text/javascript;base64,${Buffer.from(physicsArtifact.outputFiles[0].text).toString('base64')}`);
const clawFixtureAccounts = [
  ['min', 1, 1792405759], ['siwon', 7, 681308164], ['yeseo', 1, 1792405759],
];
if (process.env.E2E_PROFILE === 'admin-console') clawFixtureAccounts.push(['admin', 1, 1792405759]);
for (const [username, generation, seed] of clawFixtureAccounts) {
  const board = JSON.stringify(createBoard(generation, seed));
  statements.push(`INSERT INTO claw_accounts (user_id, free_coins, purchased_coins, last_grant_slot, board_json, generation, version, next_play_at, power_counter) VALUES ('e2e-${username}', 0, ${username === 'admin' ? 0 : 5}, ${Math.floor(timestamp / 10800000)}, '${board}', ${generation}, 0, 0, 9);`);
}
// A complete, valid board makes browser reward assertions and screenshots
// deterministic. Production board creation still uses crypto randomness.
const kujiFixtureGrades = ['A', 'E', ...[
  ['B', 2], ['C', 3], ['D', 6], ['E', 9], ['F', 15], ['G', 25], ['H', 38],
].flatMap(([grade, count]) => Array(count).fill(grade))];
statements.push(`INSERT INTO kuji_boards (id, grades, created_at) VALUES (1, '${JSON.stringify(kujiFixtureGrades)}', '2026-10-30T00:00:00.000Z');`);
// An overdue winning lotto ticket exercises real settlement and historical
// results. The owned speetto fixture was already paid when it was purchased.
const lottoFixture = '00000000-0000-4000-8000-000000000002';
const speettoFixture = '00000000-0000-4000-8000-000000000001';
const fixtureNumbers = [1, 2, 3, 4, 5];
statements.push(`INSERT INTO lotto_draws (date, numbers, created_at) VALUES ('2026-10-29', '${JSON.stringify(fixtureNumbers)}', '2026-10-29T08:00:00.000Z');`);
statements.push(`INSERT INTO shop_purchases (id, user_id, request_id, kind, request_payload, payment, cost, date, created_at, outcome) VALUES ('${lottoFixture}', 'e2e-yeseo', 'fixture-lotto-yeseo', 'lotto', '${JSON.stringify({ numbers: fixtureNumbers, payment: 'gold' })}', 'gold', 500, '2026-10-29', '2026-10-29T00:00:00.000Z', '${JSON.stringify({ drawDate: '2026-10-29', numbers: fixtureNumbers })}');`);
statements.push(`INSERT INTO lotto_tickets (id, draw_date, numbers) VALUES ('${lottoFixture}', '2026-10-29', '${JSON.stringify(fixtureNumbers)}');`);
statements.push(`INSERT INTO ledger (id, user_id, currency, amount, reason, reference, created_at) VALUES ('fixture-lotto-cost', 'e2e-yeseo', 'gold', -500, '데일리 로또 구매', 'buy:lotto:e2e-yeseo:fixture-lotto-yeseo', '2026-10-29T00:00:00.000Z');`);
statements.push(`INSERT INTO shop_purchases (id, user_id, request_id, kind, request_payload, payment, cost, date, created_at, outcome) VALUES ('${speettoFixture}', 'e2e-siwon', 'fixture-speetto-siwon', 'speetto', '${JSON.stringify({ payment: 'gold' })}', 'gold', 300, '2026-10-29', '2026-10-29T00:00:00.000Z', '${JSON.stringify({ cells: ['cat', 'cat', 'cat'], won: true, prize: 1500 })}');`);
statements.push(`INSERT INTO ledger (id, user_id, currency, amount, reason, reference, created_at) VALUES ('fixture-speetto-cost', 'e2e-siwon', 'gold', -300, '스피또 구매', 'buy:speetto:e2e-siwon:fixture-speetto-siwon', '2026-10-29T00:00:00.000Z');`);
statements.push(`INSERT INTO ledger (id, user_id, currency, amount, reason, reference, created_at) VALUES ('fixture-speetto-prize', 'e2e-siwon', 'gold', 1500, '스피또 당첨', 'speetto:prize:${speettoFixture}', '2026-10-29T00:00:00.000Z');`);
// Four published days plus an empty day exercise the recent-three-round UI.
// The rows are intentionally unsettled so the real read path generates payouts.
for (const [game, author, answer, secondGuess] of [
  ['wake', 'min', '08:37:42', '08:38:42'],
  ['offwork', 'siwon', '18:37:42', '18:38:42'],
  ['luck', 'yeseo', '77', '84'],
]) {
  for (const date of ['2026-10-29', '2026-10-27', '2026-10-24', '2026-10-23']) {
    const revealedAt = Date.parse(`${date}T19:00:00+09:00`);
    statements.push(`INSERT INTO game_rounds (game_id, round_date, answer, revealed_at, updated_at) VALUES ('${game}', '${date}', '${answer}', ${revealedAt}, ${revealedAt});`);
    const players = ['min', 'siwon', 'yeseo'].filter(name => name !== author);
    players.forEach((username, index) => {
      statements.push(`INSERT INTO predictions (game_id, round_date, player_id, value, updated_at) VALUES ('${game}', '${date}', 'e2e-${username}', '${index ? secondGuess : answer}', ${revealedAt - 3600000});`);
      statements.push(`INSERT INTO ledger (id, user_id, currency, amount, reason, reference, created_at) VALUES ('fixture-${game}-${date}-${username}', 'e2e-${username}', 'gold', 100, '예측 참여', 'predict:${game}:${date}:e2e-${username}', '${new Date(revealedAt - 3600000).toISOString()}');`);
    });
  }
  statements.push(`INSERT INTO game_rounds (game_id, round_date, updated_at) VALUES ('${game}', '2026-10-28', ${timestamp});`);
}
if (process.env.E2E_PROFILE === 'vault') {
  // Only the draw is fixed. The Worker closes the empty morning vault, carries
  // its 10,000G forward, and opens and settles the afternoon vault itself.
  statements.push(`INSERT INTO vault_rounds (id, opens_at, closes_at, base) VALUES
    ('2026-10-30:1','2026-10-30T00:00:00.000Z','2026-10-30T01:00:00.000Z',10000),
    ('2026-10-30:2','2026-10-30T06:00:00.000Z','2026-10-30T07:00:00.000Z',7500);`);
}
if (process.env.E2E_PROFILE === 'quiz') {
  // The questions and the draw are fixed. Nobody solved the first round, so the
  // Worker adds its 480G to the second, which it opens and closes itself.
  statements.push(`INSERT INTO quiz_questions (category, level, question, question_key, options_json, answer, explanation, created_at, round_id) VALUES
    ('스포츠', '매우 어려움', '제1회 아테네 올림픽에서 1위 선수가 받은 메달은 무엇으로 만들었을까요?', 'e2e1', '["금","은","동","철","주석"]', 1, '1위에게 은메달을 줬어요.', '2026-10-30T00:00:00.000Z', '2026-10-30:1320'),
    ('과학/IT', '보통', '햇빛이 태양을 떠나 지구에 닿기까지 걸리는 시간은 약 얼마일까요?', 'e2e2', '["약 8초","약 1분","약 8분 20초","약 1시간","약 하루"]', 2, '약 500초가 걸려요.', '2026-10-30T00:00:00.000Z', NULL);`);
  statements.push(`INSERT INTO quiz_rounds (id, opens_at, closes_at, prize, score, carry, question_id, winners, token) VALUES
    ('2026-10-30:1320','2026-10-30T04:20:00.000Z','2026-10-30T04:30:00.000Z',480,18,0,(SELECT id FROM quiz_questions WHERE round_id = '2026-10-30:1320'),0,'fixture'),
    ('2026-10-30:1410','2026-10-30T05:10:00.000Z','2026-10-30T05:20:00.000Z',240,12,NULL,NULL,NULL,NULL);`);
}
if (process.env.E2E_PROFILE === 'launch-b') {
  // Isolated browser scenarios for the launch-B suite, never seeded into the
  // baseline suites or production. Real settlement still creates the latest
  // first-prize announcement from the original overdue lotto fixture above.
  for (const [id, username, kind, rank, prize, offset] of [
    [1001, 'siwon', 'lotto', 3, 1000, -600001],
    [1002, 'min', 'lotto', 1, 5000, -4000],
    [1003, 'siwon', 'speetto', null, 1500, -3000],
    [1004, 'yeseo', 'lotto', 2, 3000, -2000],
    [1005, 'siwon', 'speetto', null, 1500, 60000],
  ]) {
    const payload = kind === 'lotto' ? { kind, rank, prize } : { kind, prize };
    statements.push(`INSERT INTO notifications (id, kind, audience, user_id, actor_id, payload_json, created_at, reference) VALUES (${id}, '${kind}', 'all', NULL, 'e2e-${username}', '${JSON.stringify(payload)}', '${new Date(timestamp + offset).toISOString()}', 'fixture:notification:${id}');`);
  }
  const fourthId = '00000000-0000-4000-8000-000000000004';
  const fourthNumbers = [1, 2, 6, 7, 8];
  statements.push(`INSERT INTO shop_purchases (id, user_id, request_id, kind, request_payload, payment, cost, date, created_at, outcome) VALUES ('${fourthId}', 'e2e-min', 'fixture-lotto-fourth', 'lotto', '${JSON.stringify({ numbers: fourthNumbers, payment: 'gold' })}', 'gold', 500, '2026-10-29', '2026-10-29T00:00:00.000Z', '${JSON.stringify({ drawDate: '2026-10-29', numbers: fourthNumbers })}');`);
  statements.push(`INSERT INTO lotto_tickets (id, draw_date, numbers) VALUES ('${fourthId}', '2026-10-29', '${JSON.stringify(fourthNumbers)}');`);
  statements.push(`INSERT INTO ledger (id, user_id, currency, amount, reason, reference, created_at) VALUES ('fixture-lotto-fourth-cost', 'e2e-min', 'gold', -500, '데일리 로또 구매', 'buy:lotto:e2e-min:fixture-lotto-fourth', '2026-10-29T00:00:00.000Z');`);
  const historicalPhoto = readFileSync('public/claw/dolls/doll-1.webp').toString('hex');
  for (const date of ['2026-10-29', '2026-10-27', '2026-10-24']) {
    statements.push(`INSERT INTO luck_photos (round_date, mime, data, version, updated_at) VALUES ('${date}', 'image/webp', X'${historicalPhoto}', 1, '${date}T00:00:00.000Z');`);
  }
}
if (process.env.E2E_PROFILE === 'attendance-catchmind') {
  // November 3 gallery/attendance fixtures are isolated from baseline and launch tests.
  for (const [username, name] of [['min', '그리는 민'], ['siwon', '시원'], ['yeseo', '예서']]) {
    statements.push(`UPDATE users SET display_name = '${name}' WHERE username = '${username}';`);
  }
  const photo = readFileSync('public/claw/dolls/doll-1.webp').toString('hex');
  statements.push(`UPDATE users SET photo_version = 1 WHERE id = 'e2e-min';`);
  statements.push(`INSERT INTO user_photos (user_id, mime, data, updated_at) VALUES ('e2e-min', 'image/webp', X'${photo}', '2026-11-02T00:00:00Z');`);
  statements.push(`INSERT INTO attendance (user_id, date, streak, created_at) VALUES ('e2e-min', '2026-11-02', 6, '2026-11-02T00:00:00Z');`);
  for (let number = 1; number <= 13; number++) {
    const image = `data:image/webp;base64,${readFileSync(`public/claw/dolls/doll-${number % 11 + 1}.webp`).toString('base64')}`;
    const ended = number < 13;
    const solved = number % 3 === 0;
    const time = new Date(timestamp - (14 - number) * 3600000).toISOString();
    statements.push(`INSERT INTO catchmind_rounds (id, number, drawer_id, word, normalized_word, word_history, status, image, winner_id, end_reason, published_at, ended_at, created_at)
      VALUES ('fixture-gallery-${number}', ${number}, 'e2e-min', '${ended ? '인형' : '비공개제시어'}', '${ended ? '인형' : '비공개제시어'}', '[]', '${ended ? 'ended' : 'open'}', '${image}',
      ${ended && solved ? "'e2e-siwon'" : 'NULL'}, ${ended ? solved ? "'correct'" : "'misses'" : 'NULL'}, '${time}', ${ended ? `'${time}'` : 'NULL'}, '${time}');`);
  }
  statements.push(`UPDATE catchmind_turn SET drawer_id = 'e2e-min', round_id = 'fixture-gallery-13' WHERE id = 1;`);
}
if (['myroom', 'doll-rooms'].includes(process.env.E2E_PROFILE)) {
  // What can be on show in a room: everyone has three of doll 1 and four of doll 5, min and siwon have each
  // finished two drawings, and siwon has left a third one. sleeper no longer plays.
  // With doll-rooms min has eight kinds and one legendary doll, siwon two of that one and
  // yeseo none. min can pay for a glass case, siwon cannot.
  const more = process.env.E2E_PROFILE === 'doll-rooms' && { min: [1, 1, 1, 2, 3, 3, 5, 7, 8, 8, 12, 15], siwon: [1, 1, 5, 14, 15, 15], yeseo: [1, 5] };
  if (more) statements.push(`INSERT INTO ledger (id, user_id, currency, amount, reason, reference, created_at) VALUES ('fixture-room-spent', 'e2e-siwon', 'gold', -10000, '브라우저 테스트 지출', 'fixture:room:siwon', '2026-10-24T00:00:00.000Z');`);
  for (const [username, name] of [['min', '민트'], ['siwon', '달빛'], ['yeseo', '구름']]) {
    statements.push(`UPDATE users SET display_name = '${name}' WHERE username = '${username}';`);
    const prizes = (more ? more[username] : [1, 1, 1, 5, 5, 5, 5]).map(type => ({ type }));
    statements.push(`INSERT INTO claw_plays (id, user_id, request_id, generation, version, claw_x, caught, score, gold, clear_bonus, result_json, created_at)
      VALUES ('fixture-dolls-${username}', 'e2e-${username}', 'fixture-dolls', 1, -1, 0, ${prizes.length}, 7, 70, 0, '${JSON.stringify({ prizes })}', '2026-10-20T00:00:00.000Z');`);
  }
  statements.push(`INSERT INTO users (id, username, display_name, password_hash, role, active) VALUES ('e2e-sleeper', 'sleeper', '쉬는 사람', '${passwordHash}', 'player', 0);`);
  [['drawing-1', 'min', '우산'], ['drawing-2', 'min', '바다'], ['drawing-3', 'siwon', '파도'], ['drawing-4', 'siwon', '가을'], ['drawing-5', 'siwon', '비밀']].forEach(([id, username, word], i) => {
    const image = `data:image/webp;base64,${readFileSync(`public/claw/dolls/doll-${i + 1}.webp`).toString('base64')}`, ended = id !== 'drawing-5';
    const time = `2026-10-2${i}T00:00:00.000Z`;
    statements.push(`INSERT INTO catchmind_rounds (id, number, drawer_id, word, normalized_word, word_history, status, image, end_reason, published_at, ended_at, created_at)
      VALUES ('${id}', ${i + 1}, 'e2e-${username}', '${word}', '${word}', '[]', '${ended ? 'ended' : 'draft'}', '${image}', ${ended ? "'misses'" : 'NULL'}, ${ended ? `'${time}'` : 'NULL'}, ${ended ? `'${time}'` : 'NULL'}, '${time}');`);
  });
}
const seedPath = `${state}/users.sql`;
if (!attach) {
  writeFileSync(seedPath, statements.join('\n'), { mode: 0o600 });
  try { run(['d1', 'execute', 'DB', '--local', '--persist-to', persist, '--file', seedPath, '--yes']); }
  finally { unlinkSync(seedPath); }
}
const child = spawn(process.execPath, [wrangler, 'dev', '--local', '--port', String(port), '--inspector-port', String(port + 10000), '--persist-to', persist, '--config', configPath], { env, stdio: 'inherit' });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
child.on('exit', code => { cleanup(); process.exit(code ?? 0); });
