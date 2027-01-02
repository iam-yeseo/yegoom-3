import { workerStartupTimeout } from './fixture-timeouts';
import { spawn, type ChildProcess } from 'node:child_process';
import { createWriteStream, type WriteStream } from 'node:fs';
import { expect, test, type Browser, type Page } from '@playwright/test';
import type { AdminState } from '../../shared/admin';
import type { ConsoleHistory } from '../../shared/console';
import type { BootstrapResponse, ClawResponse } from '../../shared/types';

const NOW = '2026-11-03T00:00:00Z'; // 09:00 KST, independent of every other suite.
const ORIGIN = 'http://localhost:8793';
let server: ChildProcess | undefined;
let log: WriteStream | undefined;
async function stopServer() {
  const child = server; server = undefined;
  if (child?.pid && child.exitCode === null && child.signalCode === null) {
    const closed = new Promise<void>(resolve => child.once('close', () => resolve()));
    try { process.kill(-child.pid, 'SIGTERM'); } catch { /* Already stopped. */ }
    const force = setTimeout(() => { try { process.kill(-child.pid!, 'SIGKILL'); } catch { /* Already stopped. */ } }, 5000);
    await closed; clearTimeout(force);
  }
  log?.end();
}
test.beforeAll(async ({}, info) => {
  info.setTimeout(workerStartupTimeout + 30_000);
  log = createWriteStream(`/tmp/yegoom-admin-console-worker-${process.pid}.log`);
  server = spawn(process.execPath, ['scripts/e2e-server.mjs'], {
    detached: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, E2E_PORT: '8793', E2E_NOW: NOW, E2E_PROFILE: 'admin-console' },
  });
  server.stdout!.pipe(log, { end: false }); server.stderr!.pipe(log, { end: false });
  try {
    await expect.poll(async () => {
      if (server!.exitCode !== null) throw new Error(`Admin fixture exited: ${server!.exitCode}`);
      try { return (await fetch(`${ORIGIN}/api/health`)).ok; } catch { return false; }
    }, { timeout: workerStartupTimeout, intervals: [200, 500] }).toBe(true);
  } catch (error) { await stopServer(); throw error; }
});
test.afterAll(stopServer);
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(NOW));
  await page.setExtraHTTPHeaders({ 'CF-Connecting-IP': '192.0.2.18' });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 900 });
});
const PASSWORD = 'e2e-only-password-2026';
/** The operator signs in to the console, everybody else to their room. */
async function login(page: Page, username: string, password = PASSWORD) {
  await page.goto(`${ORIGIN}/`);
  await page.getByLabel('아이디', { exact: true }).fill(username);
  await page.getByLabel('비밀번호', { exact: true }).fill(password);
  await page.getByRole('button', { name: '예굼방 들어가기', exact: true }).click();
}
async function operator(page: Page, path = '') {
  await login(page, 'admin');
  await expect(page.locator('.ops-shell')).toBeVisible();
  if (path) await navigate(page, `/admin/${path}`);
}
async function player(browser: Browser, username: string) {
  const context = await browser.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block', viewport: { width: 390, height: 844 }, extraHTTPHeaders: { 'CF-Connecting-IP': '192.0.2.19' } });
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date(NOW));
  await login(page, username);
  await expect(page.locator('.home')).toBeVisible();
  return page;
}
async function navigate(page: Page, path: string) { await page.evaluate(value => { location.hash = value; }, path); }
async function readAdmin(page: Page): Promise<AdminState> {
  const response = await page.request.get(`${ORIGIN}/api/admin`);
  expect(response.status()).toBe(200); return response.json();
}
async function snapshot(page: Page): Promise<BootstrapResponse> {
  const response = await page.request.get(`${ORIGIN}/api/bootstrap`);
  expect(response.status()).toBe(200); return response.json();
}
const latest = async (page: Page) => (await (await page.request.get(`${ORIGIN}/api/admin/history`)).json() as ConsoleHistory).changes[0]!;
const card = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const tab = (page: Page, name: string) => page.getByRole('radiogroup', { name: '설정 종류', exact: true }).getByRole('radio', { name, exact: true }).click();
/** The bar at the bottom, then the window that says what changes and when. */
async function save(page: Page, note = '') {
  await page.getByRole('region', { name: '바꾼 값', exact: true }).getByRole('button', { name: '저장', exact: true }).click();
  const sure = page.getByRole('dialog', { name: '이렇게 바꿀까요?', exact: true });
  if (note) await sure.getByLabel(/^바꾸는 이유/).fill(note);
  await sure.getByRole('button', { name: '저장하기', exact: true }).click();
  await expect(sure).toHaveCount(0);
  await expect(page.getByRole('region', { name: '바꾼 값', exact: true })).toHaveCount(0);
}
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.ops-body, .ops-card')].every(box => box.scrollWidth <= box.clientWidth + 1));

test('every screen of the console opens and fits, on a phone and on a PC', async ({ page }) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(String(error)));
  await operator(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('11월 3일 화요일');
  const screens = ['', 'games', 'games/wake', 'games/quiz', 'games/claw', 'games/olympics', 'ranking', 'rest', 'market', 'shop', 'shop/kuji', 'shop/slot', 'events', 'accounts', 'notices', 'history'];
  for (const [width, height] of [[320, 700], [390, 844], [1280, 900]] as const) {
    await page.setViewportSize({ width, height });
    for (const screen of screens) {
      await navigate(page, screen ? `/admin/${screen}` : '/admin');
      await expect(page.locator('.ops-main')).toBeVisible();
      await expect(page.locator('.ops-failed')).toHaveCount(0);
      await expect.poll(() => fits(page), { message: `${screen || '오늘'} at ${width}px` }).toBe(true);
    }
    await expect(page.getByRole('navigation', { name: '운영 메뉴', exact: true }).getByRole('button')).toHaveCount(width < 1000 ? 5 : 13);
  }
  // The player's own addresses lead the operator to the matching part of the console.
  await navigate(page, '/shop');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('상점 운영');
  expect(errors).toEqual([]);
});

test('a player never sees the console and never asks for it', async ({ browser }) => {
  const page = await player(browser, 'min');
  const asked: string[] = [];
  page.on('request', request => { if (new URL(request.url()).pathname.startsWith('/api/admin')) asked.push(request.url()); });
  await navigate(page, '/admin/games/wake');
  await expect(page).toHaveURL(/#\/$/);
  await expect(page.locator('.home')).toBeVisible();
  await expect(page.locator('.ops')).toHaveCount(0);
  expect(asked).toEqual([]);
  expect((await page.request.get(`${ORIGIN}/api/admin`)).status()).toBe(403);
  await page.context().close();
});

test('a reward starts tomorrow, today stays as it was, and a planned change can be taken back', async ({ page }) => {
  await operator(page, 'games/offwork');
  const before = (await readAdmin(page)).values;
  await page.getByRole('button', { name: '참여 보상 늘리기', exact: true }).click();
  const bar = page.getByRole('region', { name: '바꾼 값', exact: true });
  await expect(bar).toContainText('바꾼 값 1개');
  // What has been typed stays while the operator looks at another game.
  await navigate(page, '/admin/games/wake');
  await expect(bar).toContainText('참여 보상');
  await navigate(page, '/admin/games/offwork');
  await save(page, '참여가 줄어서');
  const after = await readAdmin(page), change = after.planned[0]!;
  expect(change.at).toBe('2026-11-03T15:00:00.000Z');
  expect(Number(change.values['offwork.participationGold'])).toBeGreaterThan(Number(before['offwork.participationGold']));
  expect((await snapshot(page)).games.find(game => game.id === 'offwork')!.rules.participationGold).toBe(before['offwork.participationGold']);
  expect(await latest(page)).toMatchObject({ target: 'console:offwork', note: '참여가 줄어서' });
  await navigate(page, '/admin/history');
  await expect(page.locator('.ops-body')).toContainText('참여가 줄어서');
  await card(page, '예약한 변경').getByRole('button', { name: '취소하기', exact: true }).click();
  await expect.poll(async () => (await readAdmin(page)).planned).toEqual([]);
  expect((await readAdmin(page)).values['offwork.participationGold']).toBe(before['offwork.participationGold']);
});

test('two operators: the second save on an old value is refused, and the newest value is shown', async ({ page }) => {
  await operator(page, 'games/bingo');
  const words = page.getByRole('textbox', { name: '낱말 수', exact: true });
  await expect(words).toBeVisible();
  const seen = Number((await readAdmin(page)).values['bingo.words']);
  await page.getByRole('button', { name: '낱말 수 줄이기', exact: true }).click();
  const other = await page.request.put(`${ORIGIN}/api/admin/settings`, { headers: { Origin: ORIGIN }, data: { changes: { 'bingo.words': { from: seen, to: seen - 20 } } } });
  expect(other.status(), await other.text()).toBe(200);
  await page.getByRole('region', { name: '바꾼 값', exact: true }).getByRole('button', { name: '저장', exact: true }).click();
  const sure = page.getByRole('dialog', { name: '이렇게 바꿀까요?', exact: true });
  await sure.getByRole('button', { name: '저장하기', exact: true }).click();
  await expect(sure.getByRole('alert')).toBeVisible();
  await sure.getByRole('button', { name: '더 고치기', exact: true }).click();
  await page.getByRole('region', { name: '바꾼 값', exact: true }).getByRole('button', { name: '되돌리기', exact: true }).click();
  await expect(words).toHaveValue(String(seen - 20));
  expect((await readAdmin(page)).values['bingo.words']).toBe(seen - 20);
  const back = await page.request.put(`${ORIGIN}/api/admin/settings`, { headers: { Origin: ORIGIN }, data: { changes: { 'bingo.words': { from: seen - 20, to: seen } } } });
  expect(back.status()).toBe(200);
});

test('a game switched off rests for players at once, and an open screen closes at the next play', async ({ page, browser }) => {
  test.setTimeout(60_000);
  await operator(page, 'games/bingo');
  const toggle = page.getByRole('switch', { name: '빙고 플러스 운영', exact: true });
  await expect(toggle).toBeChecked();
  const min = await player(browser, 'min');
  await navigate(min, '/play/bingo');
  const opener = min.getByRole('region', { name: '새 빙고 열기', exact: true });
  await expect(opener).toBeVisible();
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  expect(await latest(page)).toMatchObject({ target: 'switch:bingo', after: { enabled: false } });
  // The player's app learns the game is off, and leaves the open screen alone.
  const closed = min.getByRole('heading', { name: '잠시 쉬어 가는 중이에요', exact: true });
  const reread = min.waitForResponse(response => response.url().endsWith('/api/bootstrap') && response.ok());
  await min.evaluate(() => { window.dispatchEvent(new Event('online')); });
  expect((await (await reread).json() as BootstrapResponse).gamesOff).toEqual(['bingo']);
  await min.waitForTimeout(300);
  await expect(opener).toBeVisible();
  // The next play is refused, and the closed sign takes over.
  await opener.getByRole('textbox').first().fill('분식집 메뉴');
  await min.getByRole('button', { name: /^AI로 단어 \d+개 만들기$/ }).click();
  await expect(closed).toBeVisible();
  await navigate(min, '/games');
  await expect(min.locator('.game-row').filter({ hasText: '빙고' })).toContainText('쉬는 중');
  await toggle.click();
  await expect(toggle).toBeChecked();
  await min.reload();
  await expect(min.locator('.game-row').filter({ hasText: '빙고' })).not.toContainText('쉬는 중');
  await min.context().close();
});

test('a product gets a new price and a product off sale says so in the operator\'s words', async ({ page, browser }) => {
  test.setTimeout(60_000);
  await operator(page, 'shop/slot');
  await tab(page, '설명 글');
  await page.getByRole('radiogroup', { name: '글 종류', exact: true }).getByRole('radio', { name: '꺼졌을 때', exact: true }).click();
  await page.getByLabel('제목', { exact: true }).fill('릴에 기름칠하는 중');
  await page.getByLabel('내용', { exact: true }).fill('반짝반짝해지면 만나요.');
  await save(page);
  const toggle = page.getByRole('switch', { name: '슬롯머신 판매', exact: true });
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await navigate(page, '/admin/shop/speetto');
  const before = Number((await readAdmin(page)).values['speetto.price']);
  await page.getByRole('button', { name: '1장 가격 줄이기', exact: true }).click();
  await save(page);
  const price = Number((await readAdmin(page)).values['speetto.price']);
  expect(price).toBeLessThan(before);
  const min = await player(browser, 'min');
  try {
    await navigate(min, '/shop');
    await expect(min.locator('.shop-item').filter({ hasText: '슬롯머신' })).toContainText('쉬는 중');
    await expect(min.locator('.shop-item').filter({ hasText: '스피또' })).toContainText(`${price}G`);
    const refused = await min.request.post(`${ORIGIN}/api/shop/slot`, { headers: { Origin: ORIGIN, 'X-Expected-User-Id': (await snapshot(min)).user.id }, data: {} });
    expect(refused.status()).toBe(409);
    expect((await refused.json() as { error: { code: string; message: string } }).error).toMatchObject({ code: 'GAME_PAUSED', message: '릴에 기름칠하는 중. 반짝반짝해지면 만나요.' });
    await min.locator('.shop-item').filter({ hasText: '슬롯머신' }).click();
    await expect(min.getByText(/반짝반짝해지면 만나요\./)).toBeVisible();
  } finally {
    await min.context().close();
    await page.request.put(`${ORIGIN}/api/admin/game-switches/slot`, { headers: { Origin: ORIGIN }, data: { enabled: true } });
    await page.request.put(`${ORIGIN}/api/admin/settings`, { headers: { Origin: ORIGIN }, data: { changes: { 'speetto.price': { from: price, to: before }, 'text.off.slot': { from: '릴에 기름칠하는 중\n반짝반짝해지면 만나요.', to: null } } } });
  }
  expect((await readAdmin(page)).values).toMatchObject({ 'speetto.price': before, 'text.off.slot': null });
});

test('a rewritten guide is what the player reads, with the numbers of the settings in it', async ({ page, browser }) => {
  await operator(page, 'games/catchmind');
  await tab(page, '설명 글');
  const first = page.getByRole('textbox', { name: '1번째 줄', exact: true });
  await first.fill('맞히면 이나 받아요!');
  await first.evaluate((field: HTMLTextAreaElement) => field.setSelectionRange(4, 4));
  await page.getByRole('button', { name: /^숫자 넣기/ }).click();
  await page.getByRole('option', { name: /3점/ }).first().click();
  await expect(first).toHaveValue(/^맞히면 \{.+\}이나 받아요!$/);
  await page.getByRole('radio', { name: '미리 보기', exact: true }).click();
  await expect(page.locator('.ops-player')).toContainText(/맞히면 3점/);
  await save(page);
  const min = await player(browser, 'min');
  await navigate(min, '/play/catchmind');
  await min.getByRole('button', { name: /게임 방법/ }).first().click();
  await expect(min.getByRole('dialog')).toContainText(/맞히면 3점/);
  await min.context().close();
  await page.getByRole('radio', { name: '고치기', exact: true }).click();
  await page.getByRole('button', { name: '원래 글로 되돌리기', exact: true }).click();
  await save(page);
  expect((await readAdmin(page)).values['text.guide.catchmind']).toBeNull();
});

test('the claw settings stay secret from players, and the operator plays without limit or reward', async ({ page, browser }) => {
  test.setTimeout(60_000);
  await operator(page, 'games/claw');
  const before = await readAdmin(page);
  await page.getByRole('button', { name: '센 집게가 오는 주기 늘리기', exact: true }).click();
  await save(page);
  expect((await readAdmin(page)).values['grip.payoutEvery']).not.toBe(before.values['grip.payoutEvery']);
  const min = await player(browser, 'min');
  const payload = JSON.stringify([await (await min.request.get(`${ORIGIN}/api/claw`)).json(), await snapshot(min)]);
  for (const secret of ['payoutEvery', 'weakPickup', 'weakCarry', 'power_counter', 'payout_every', 'weak_pickup', 'weak_carry', 'grip.']) expect(payload).not.toContain(secret);
  await min.context().close();

  const gold = (await snapshot(page)).user.gold;
  await page.getByRole('button', { name: '게임 열어 보기' }).click();
  await expect(page.getByRole('region', { name: '운영자 테스트', exact: true })).toContainText('무제한');
  await page.getByRole('checkbox', { name: '이번 판 강집게로', exact: true }).check();
  await page.getByRole('button', { name: '테스트 시작', exact: true }).click();
  await expect(page.locator('.claw-cabinet')).toHaveAttribute('data-state', 'ready');
  const answer = page.waitForResponse(response => response.url().endsWith('/api/claw/play') && response.request().method() === 'POST');
  await page.getByRole('button', { name: '집게 내리기', exact: true }).click();
  expect(await (await answer).json() as ClawResponse).toMatchObject({ coins: 0, result: { points: 0, gold: 0, clearBonus: 0, clearGold: 0, grip: { strong: true } } });
  await expect(page.getByRole('dialog')).toContainText('보상 없음 · 운영자 테스트', { timeout: 15_000 });
  expect((await snapshot(page)).user.gold).toBe(gold);
});

test('a correction adds one record with its reason, and a reset password works once and asks for a new one', async ({ page, browser }) => {
  test.setTimeout(60_000);
  await operator(page, 'accounts');
  await page.getByRole('navigation', { name: '계정 목록', exact: true }).getByRole('button', { name: /siwon/ }).click();
  const person = page.locator('.ops-person');
  await expect(person).toContainText('아이디 siwon');
  const correct = card(page, '점수와 골드 정정');
  await correct.getByLabel('이유', { exact: true }).fill('이벤트 보상 누락');
  await correct.getByRole('button', { name: /더하기$/ }).last().click();
  await expect(card(page, '최근 기록')).toContainText('이벤트 보상 누락');
  const siwon = await player(browser, 'siwon');
  await navigate(siwon, '/profile');
  await expect(siwon.getByText(/이벤트 보상 누락/).first()).toBeVisible();

  await card(page, '비밀번호').getByRole('button', { name: '비밀번호 초기화', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '초기화하기' }).click();
  const temporary = (await page.locator('.ops-once b').innerText()).trim();
  expect(temporary.length).toBeGreaterThanOrEqual(8);
  // Every signed-in device is out, and the temporary password leads to choosing a new one.
  expect((await siwon.request.get(`${ORIGIN}/api/bootstrap`)).status()).toBe(401);
  await siwon.evaluate(() => sessionStorage.clear());
  await login(siwon, 'siwon', temporary);
  await siwon.getByLabel('새 비밀번호', { exact: true }).fill('brand-new-password-2026');
  await siwon.getByLabel('새 비밀번호 확인', { exact: true }).fill('brand-new-password-2026');
  await siwon.getByRole('button', { name: /들어가기|정하기|바꾸기/ }).last().click();
  await expect(siwon.locator('.home')).toBeVisible();
  await siwon.context().close();
});

test('a notice from the operator and an event are on the player\'s screens', async ({ page, browser }) => {
  test.setTimeout(60_000);
  await operator(page, 'notices');
  await page.getByLabel('제목', { exact: true }).fill('오늘은 붕어빵 먹는 날');
  await page.getByLabel('한 줄 요약', { exact: true }).fill('따뜻할 때 드세요');
  await page.getByLabel('바뀐 점 1', { exact: true }).fill('꼬리부터 먹어도 괜찮아요.');
  // The game's own notices are dated after this server's clock, so the post is kept on top.
  await page.getByRole('switch', { name: '맨 위에 고정', exact: true }).click();
  await page.getByRole('button', { name: '공지 올리기', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '올리기', exact: true }).click();
  await expect(card(page, '지난 공지와 예약')).toContainText('오늘은 붕어빵 먹는 날');
  await navigate(page, '/admin/events');
  await page.getByRole('button', { name: '새 이벤트', exact: true }).click();
  await page.getByLabel('이름', { exact: true }).fill('붕어빵 골드 잔치');
  // A new event starts tomorrow until another day is picked.
  await expect(page.getByRole('button', { name: '예약하기', exact: true })).toBeVisible();
  await page.getByRole('button', { name: /^시작하는 날/ }).click();
  await page.getByRole('dialog', { name: '시작하는 날 고르기', exact: true }).getByRole('button', { name: /(^|\D)3일/ }).first().click();
  await page.getByRole('button', { name: '지금 시작하기', exact: true }).click();
  const event = ((await readAdmin(page)).values['event.list'] as { name: string }[]).map(entry => entry.name);
  expect(event).toContain('붕어빵 골드 잔치');
  const min = await player(browser, 'min');
  await navigate(min, '/notifications/notices');
  const post = min.locator('.notice-post').filter({ hasText: '오늘은 붕어빵 먹는 날' });
  await expect(post).toBeVisible();
  await min.context().close();
});

test('a message told to the operators with a mouse is hidden for everybody, and the one who wrote it can be left to read only', async ({ page, browser }) => {
  test.setTimeout(60_000);
  const min = await player(browser, 'min'), yeseo = await player(browser, 'yeseo');
  await navigate(yeseo, '/chat');
  await yeseo.getByRole('textbox').fill('우리 집 주소는 비밀이에요');
  await yeseo.getByRole('button', { name: '보내기', exact: true }).click();
  const own = yeseo.locator('.chat-line').filter({ hasText: '우리 집 주소는 비밀이에요' });
  await own.hover();
  await expect(own.getByRole('button', { name: '답장하기', exact: true })).toBeVisible();
  await expect(own.getByRole('button', { name: '운영자에게 알리기', exact: true })).toHaveCount(0);
  await navigate(min, '/chat');
  const message = min.locator('.chat-line').filter({ hasText: '우리 집 주소는 비밀이에요' });
  await message.hover();
  await message.getByRole('button', { name: '운영자에게 알리기', exact: true }).click();
  const why = min.getByRole('dialog', { name: '이 메시지를 알릴까요?', exact: true });
  // The room is still seen behind the window.
  await expect(why).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await why.getByRole('button', { name: '알리기', exact: true }).click();
  await expect(why).toHaveCount(0);

  await operator(page, 'notices');
  const report = page.getByRole('listitem').filter({ hasText: '우리 집 주소는 비밀이에요' });
  await expect(report).toContainText('개인정보');
  await expect(report).not.toContainText('min');
  await report.getByRole('button', { name: '가리기', exact: true }).click();
  await expect(report.getByRole('button', { name: '다시 보이기', exact: true })).toBeVisible();
  expect(await latest(page)).toMatchObject({ target: 'report:chat', after: { hidden: true } });
  await min.reload();
  await expect(min.locator('.chat-line').filter({ hasText: '운영자가 가린 메시지예요' })).toBeVisible();
  await expect(min.getByText('우리 집 주소는 비밀이에요')).toHaveCount(0);

  const { accounts } = await (await page.request.get(`${ORIGIN}/api/admin/accounts`)).json() as { accounts: { id: string; username: string }[] };
  await navigate(page, `/admin/accounts/${accounts.find(account => account.username === 'yeseo')!.id}`);
  await page.getByRole('switch', { name: '수다방 쓰기', exact: true }).click();
  await expect(page.getByRole('switch', { name: '수다방 쓰기', exact: true })).not.toBeChecked();
  await yeseo.reload();
  await expect(yeseo.locator('.chat-read-only')).toBeVisible();
  await expect(yeseo.getByRole('textbox')).toHaveCount(0);
  await min.context().close(); await yeseo.context().close();
});

test('the practice console works without a server, from a change to its record', async ({ page }) => {
  const requests: string[] = [];
  await page.route('**/api/**', route => { requests.push(route.request().url()); return route.abort(); });
  await page.goto(`${ORIGIN}/#/preview/admin/games/wake`);
  await expect(page.getByRole('note')).toContainText('연습용 화면이에요');
  await page.getByRole('button', { name: '참여 보상 늘리기', exact: true }).click();
  await save(page);
  await navigate(page, '/preview/admin/history');
  await expect(page.locator('.ops-body')).toContainText('기상 시간 맞히기');
  expect(requests).toEqual([]);
  // The console lies over the app's own banner, so it says this itself.
  await page.context().setOffline(true);
  await expect(page.locator('.ops-main')).toContainText('오프라인이에요. 연결되면 저장할 수 있어요.');
  await page.context().setOffline(false);
  await expect(page.locator('.ops-main')).not.toContainText('오프라인이에요');
});
