import { workerStartupTimeout } from './fixture-timeouts';
import { spawn, type ChildProcess } from 'node:child_process';
import { createWriteStream, type WriteStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';
import type { AdminState, PredictionRules } from '../../shared/admin';
import type { BootstrapResponse, ClawResponse } from '../../shared/types';
import { SWITCH_SHOP } from '../../shared/game-switches';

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
async function login(page: Page, username: string) {
  await page.goto(`${ORIGIN}/`);
  await page.getByLabel('아이디', { exact: true }).fill(username);
  await page.getByLabel('비밀번호', { exact: true }).fill('e2e-only-password-2026');
  await page.getByRole('button', { name: '예굼방 들어가기', exact: true }).click();
  await expect(page.locator('.home')).toBeVisible();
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
async function saveGame(page: Page, rules: PredictionRules, effectiveFrom: string) {
  const response = await page.request.put(`${ORIGIN}/api/admin/games/offwork`, { headers: { Origin: ORIGIN }, data: { rules, effectiveFrom } });
  expect(response.status(), await response.text()).toBe(200);
}
async function openCard(page: Page, name: string) {
  const card = page.getByRole('region', { name: `${name} 운영 설정`, exact: true });
  const toggle = card.locator('.admin-card-toggle');
  if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
  return card;
}
async function tabLayout(page: Page, count: number) {
  const nav = page.getByRole('navigation', { name: '주요 메뉴' });
  await expect(nav.getByRole('button')).toHaveCount(count);
  expect(await nav.evaluate(nav => {
    const bounds = nav.getBoundingClientRect();
    return [...nav.querySelectorAll('button')].every(button => {
      const rect = button.getBoundingClientRect();
      const text = button.querySelector('span')!;
      const textBounds = text.getBoundingClientRect();
      return rect.left >= bounds.left && rect.right <= bounds.right + 1 && textBounds.left >= rect.left && textBounds.right <= rect.right + 1 && text.scrollWidth <= text.clientWidth + 1;
    });
  })).toBe(true);
}
async function capture(page: Page, mode: 'authenticated' | 'preview', state: string, width: number, info: TestInfo) {
  await page.setViewportSize({ width, height: 900 });
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator('.fx-toast')).toHaveCount(0);
  if (!await page.getByRole('dialog').count()) {
    // A timed announcement can disappear between checking the banner and pressing its close button.
    const close = page.locator('.announcement-close').first();
    for (let i = 0; i < 5 && await close.isVisible(); i++) {
      await close.click({ timeout: 1200 }).catch(async error => { if (await close.isVisible()) throw error; });
    }
  }
  await page.evaluate(() => Promise.all(document.getAnimations().filter(animation => animation.effect?.getTiming().iterations !== Infinity)
    .map(animation => animation.finished.catch(() => {}))));
  await expect.poll(() => page.locator('img').evaluateAll(images => images.filter(image => image.getBoundingClientRect().height > 0)
    .every(image => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0))).toBe(true);
  if (state === 'prediction-settings') {
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.setViewportSize({ width, height });
  }
  if (state === 'off-home') await page.locator('.home-tile').filter({ hasText: '퇴근시간' }).evaluate(row => row.scrollIntoView({ block: 'center' }));
  else if (state === 'claw-settings') await page.getByRole('region', { name: '캐릭터 뽑기 운영 설정' }).scrollIntoViewIfNeeded();
  else await page.evaluate(() => scrollTo(0, 0));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  if (state !== 'play-result') await tabLayout(page, 5);
  else await expect.poll(() => page.locator('.claw-glass canvas').evaluate(canvas => (canvas as HTMLCanvasElement).getContext('2d')!.getImageData(10, 10, 1, 1).data[3])).toBe(255);
  await mkdir('docs/screenshots', { recursive: true });
  const path = `docs/screenshots/admin-pr2-${mode}-${state}-${width}.png`;
  await page.screenshot({ path, fullPage: state === 'prediction-settings' });
  await info.attach(`${mode}-${state}-${width}`, { path, contentType: 'image/png' });
  await page.setViewportSize({ width, height: 900 });
}
async function editOffwork(page: Page, preview: boolean, width: number, info: TestInfo) {
  const card = await openCard(page, '퇴근시간');
  const form = card.getByRole('form', { name: '퇴근시간 설정', exact: true });
  await expect(form.getByRole('radio', { name: /내일부터 적용/ })).toBeChecked();
  const today = form.getByRole('radio', { name: /오늘부터 적용/ });
  await expect(today).toBeEnabled();
  const count = await form.locator('.admin-score-tier').count();
  await form.getByRole('button', { name: /배점 행 추가/ }).click();
  await expect(form.locator('.admin-score-tier')).toHaveCount(count + 1);
  await form.getByRole('button', { name: `퇴근시간 배점표 ${count + 1}행 삭제`, exact: true }).click();
  await expect(form.locator('.admin-score-tier')).toHaveCount(count);
  await form.getByLabel('퇴근시간 배점표 1행 점수', { exact: true }).fill('55');
  await form.getByLabel('퇴근시간 배점표 2행 점수', { exact: true }).fill('60');
  await form.getByRole('button', { name: '퇴근시간 설정 저장', exact: true }).click();
  await expect(form.getByRole('alert')).toContainText('점수는 아래 행으로 갈수록');
  await form.getByLabel('퇴근시간 배점표 2행 점수', { exact: true }).fill('25');
  await form.getByLabel('퇴근시간 배점표 3행 차이 기준 초', { exact: true }).fill('45');
  await expect(form.locator('.admin-tier-preview').nth(2)).toHaveText('45초 이내 → 20점');
  await expect(form.locator('.admin-tier-preview').nth(3)).toHaveText('1분 이내 → 15점');
  await form.getByLabel('퇴근시간 참여 골드', { exact: true }).fill('125');
  await form.getByLabel('퇴근시간 1등 골드', { exact: true }).fill('375');
  for (const [unit, value] of [['시', '16'], ['분', '45'], ['초', '30']]) {
    await form.getByLabel(`퇴근시간 예측 마감 ${unit}`, { exact: true }).fill(value);
    await form.getByLabel(`퇴근시간 예측 마감 ${unit}`, { exact: true }).blur();
  }
  await capture(page, preview ? 'preview' : 'authenticated', 'prediction-settings', width, info);
  await form.getByRole('button', { name: '퇴근시간 설정 저장', exact: true }).click();
  await expect(form.locator('.admin-form-success')).toContainText('00시 00분부터 적용');
  await expect(card).toContainText('내일 변경 예정');
  await expect(page.getByRole('region', { name: '최근 변경 기록', exact: true })).toContainText('참여 100G → 125G');
  return form;
}
async function showOffHome(page: Page, form: Locator, prefix: string, mode: 'authenticated' | 'preview', width: number, info: TestInfo) {
  await form.getByRole('radio', { name: /오늘부터 적용/ }).check();
  await form.getByRole('switch', { name: '퇴근시간 게임 운영', exact: true }).uncheck();
  await form.getByRole('button', { name: '퇴근시간 설정 저장', exact: true }).click();
  await expect(form.locator('.admin-form-success')).toContainText('오늘 판에 적용');
  await page.getByRole('navigation', { name: '주요 메뉴' }).getByRole('button', { name: '홈', exact: true }).click();
  const row = page.locator('.home-tile').filter({ hasText: '퇴근시간' });
  await expect(row).toContainText('쉬는 중');
  await capture(page, mode, 'off-home', width, info);
  await row.click();
  await expect(page.getByRole('heading', { name: '오늘은 이 게임을 쉬어요', exact: true })).toBeVisible();
  await expect(page.locator('.prediction-input, .bottom-bar, .prediction-history')).toHaveCount(0);
  await navigate(page, `${prefix}/games`);
  await expect(page.getByRole('region', { name: '퇴근시간 운영 설정', exact: true })).toContainText('오늘은 쉬어요');
}
async function setRange(page: Page, name: string, value: number) {
  const slider = page.getByRole('slider', { name, exact: true });
  await slider.focus(); await slider.press('Home');
  const min = Number(await slider.getAttribute('min'));
  for (let index = min; index < value; index++) await slider.press('ArrowRight');
  await expect(slider).toHaveValue(String(value));
}
async function editClaw(page: Page, mode: 'authenticated' | 'preview', widths: number[], info: TestInfo) {
  const card = await openCard(page, '캐릭터 뽑기');
  await expect(card).toContainText('플레이어마다 뽑은 횟수를 세어, 정한 횟수째 판에 강집게(100%)가 나와요.');
  await setRange(page, '강집게 주기', 7);
  await setRange(page, '약집게 들어 올리는 힘', 55);
  await setRange(page, '약집게 옮기는 힘', 65);
  await card.getByRole('button', { name: '집게 힘 저장', exact: true }).click();
  await expect(card.locator('.admin-form-success')).toContainText('다음 플레이부터 적용');
  for (const width of widths) await capture(page, mode, 'claw-settings', width, info);
  return card;
}
async function playAdmin(page: Page, mode: 'authenticated' | 'preview', widths: number[], info: TestInfo) {
  await page.getByRole('button', { name: '운영자 기계 플레이', exact: true }).click();
  await expect(page.getByRole('region', { name: '운영자 테스트', exact: true })).toContainText('무제한');
  await expect(page.getByRole('button', { name: /회 사기/ })).toHaveCount(0);
  await page.getByRole('checkbox', { name: '이번 판 강집게로', exact: true }).check();
  await page.getByRole('button', { name: '테스트 시작', exact: true }).click();
  await expect(page.locator('.claw-cabinet')).toHaveAttribute('data-state', 'ready');
  await expect(page.getByRole('checkbox', { name: '이번 판 강집게로', exact: true })).toBeDisabled();
  const response = mode === 'authenticated' ? page.waitForResponse(response => response.url().endsWith('/api/claw/play') && response.request().method() === 'POST') : null;
  await page.getByRole('button', { name: '집게 내리기', exact: true }).click();
  if (response) {
    const result = await response; expect(result.status()).toBe(200);
    const receipt = await result.json() as ClawResponse;
    expect(receipt).toMatchObject({ coins: 0, result: { points: 0, gold: 0, clearBonus: 0, clearGold: 0, grip: { strong: true } } });
    expect(result.request().postDataJSON().forceStrong).toBe(true);
    await info.attach('admin-play-receipt', { body: JSON.stringify(receipt, null, 2), contentType: 'application/json' });
  }
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible({ timeout: 15000 });
  await expect(dialog).toContainText('보상 없음 · 운영자 테스트');
  await expect(dialog.locator('.claw-result-rewards')).toHaveCount(0);
  for (const width of widths) await capture(page, mode, 'play-result', width, info);
}

test('real administrator settings keep today stable, preview readable score tiers and turn an inactive game off', async ({ page }, info) => {
  test.setTimeout(120000);
  await login(page, 'admin');
  const original = await readAdmin(page);
  const originalRules = original.games.find(game => game.id === 'offwork')!.rules;
  for (const width of [390, 560]) {
    await page.setViewportSize({ width, height: 900 });
    // The old 운영 address lands on the 게임 tab, where the tools now live.
    await navigate(page, '/admin');
    await expect(page).toHaveURL(/#\/games$/);
    await expect(page.getByRole('region', { name: '오늘의 게임 운영', exact: true })).toBeVisible();
    await expect(page.getByText('운영자 전용', { exact: true })).toBeVisible();
    await tabLayout(page, 5); await capture(page, 'authenticated', 'tabbar', width, info);
    const form = await editOffwork(page, false, width, info);
    const after = await readAdmin(page);
    expect(after.games.find(game => game.id === 'offwork')!.rules).toEqual(originalRules);
    expect(after.games.find(game => game.id === 'offwork')!.scheduledRules).toMatchObject({ participationGold: 125, firstGold: 375, deadline: '16:45:30' });
    await showOffHome(page, form, '', 'authenticated', width, info);
    expect((await snapshot(page)).games.find(game => game.id === 'offwork')!.rules.enabled).toBe(false);
    await saveGame(page, originalRules, original.today);
    await page.reload();
  }
});

test('real admin claw settings apply to an unlimited zero-reward play and remain secret from players', async ({ page, browser }, info) => {
  test.setTimeout(90000);
  await login(page, 'admin'); await navigate(page, '/games');
  await editClaw(page, 'authenticated', [390, 560], info);
  expect((await readAdmin(page)).claw).toEqual({ payoutEvery: 7, weakPickup: .55, weakCarry: .65 });
  const before = await snapshot(page);
  await playAdmin(page, 'authenticated', [390, 560], info);
  const after = await snapshot(page);
  expect(after.user.gold).toBe(before.user.gold); expect(after.user.weeklyScore).toBe(before.user.weeklyScore);
  expect(after.ledger).toEqual(before.ledger);
  expect(after.players.some(player => player.id === after.user.id)).toBe(false);
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  try {
    const player = await context.newPage(); await login(player, 'min');
    const state = await (await player.request.get(`${ORIGIN}/api/claw`)).json();
    const payload = JSON.stringify([state, await snapshot(player)]);
    for (const secret of ['payoutEvery', 'weakPickup', 'weakCarry', 'power_counter', 'payout_every', 'weak_pickup', 'weak_carry']) expect(payload).not.toContain(secret);
    expect((await player.request.get(`${ORIGIN}/api/admin`)).status()).toBe(403);
  } finally { await context.close(); }
});

test('a delayed admin read cannot replace a saved setting after leaving and returning', async ({ page }) => {
  await login(page, 'admin'); await navigate(page, '/games');
  await openCard(page, '캐릭터 뽑기');
  const original = (await readAdmin(page)).claw;
  const nextPeriod = original.payoutEvery === 6 ? 9 : 6;
  await setRange(page, '강집게 주기', nextPeriod);
  let releasePut!: () => void, putStarted!: () => void, releaseGet!: () => void;
  let receivedOldState!: (state: AdminState) => void;
  const putHeld = new Promise<void>(resolve => { releasePut = resolve; });
  const putWaiting = new Promise<void>(resolve => { putStarted = resolve; });
  const getHeld = new Promise<void>(resolve => { releaseGet = resolve; });
  const oldState = new Promise<AdminState>(resolve => { receivedOldState = resolve; });
  await page.route('**/api/admin/claw', async route => {
    putStarted(); await putHeld; await route.continue();
  });
  try {
    await page.getByRole('button', { name: '집게 힘 저장', exact: true }).click();
    await putWaiting;
    await navigate(page, '/'); await expect(page.locator('.home')).toBeVisible();
    await page.route('**/api/admin', async route => {
      const response = await route.fetch();
      receivedOldState(await response.json() as AdminState);
      await getHeld; await route.fulfill({ response });
    });
    await navigate(page, '/games');
    expect((await oldState).claw).toEqual(original);
    const saved = page.waitForResponse(response => response.url().endsWith('/api/admin/claw') && response.request().method() === 'PUT');
    releasePut(); expect((await saved).status()).toBe(200);
    await openCard(page, '캐릭터 뽑기');
    const slider = page.getByRole('slider', { name: '강집게 주기', exact: true });
    await expect(slider).toHaveValue(String(nextPeriod));
    await expect(slider).toBeEnabled();
    const staleRead = page.waitForResponse(response => new URL(response.url()).pathname === '/api/admin');
    releaseGet(); await (await staleRead).finished();
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    await expect(slider).toHaveValue(String(nextPeriod));
    await expect(slider).toBeEnabled();
    expect((await readAdmin(page)).claw.payoutEvery).toBe(nextPeriod);
  } finally {
    releasePut(); releaseGet();
    await page.unroute('**/api/admin/claw'); await page.unroute('**/api/admin');
    const restored = await page.request.put(`${ORIGIN}/api/admin/claw`, { headers: { Origin: ORIGIN }, data: original });
    expect(restored.status()).toBe(200);
  }
});

test('player admin navigation is hidden and a real prediction disables applying settings today', async ({ page, browser }) => {
  test.setTimeout(60000);
  await login(page, 'min'); await tabLayout(page, 5);
  const adminRequests: string[] = [];
  page.on('request', request => { if (new URL(request.url()).pathname.startsWith('/api/admin')) adminRequests.push(request.url()); });
  await navigate(page, '/admin');
  await expect(page).toHaveURL(/#\/$/); await expect(page.locator('.home')).toBeVisible();
  await expect(page.getByRole('navigation', { name: '주요 메뉴' }).getByRole('button', { name: '운영', exact: true })).toHaveCount(0);
  expect(adminRequests).toEqual([]);
  const bootstrap = await snapshot(page);
  const prediction = await page.request.put(`${ORIGIN}/api/games/offwork/prediction`, { headers: { Origin: ORIGIN }, data: { roundDate: bootstrap.games.find(game => game.id === 'offwork')!.roundDate, value: '18:12:30' } });
  expect(prediction.status()).toBe(200);
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  try {
    const admin = await context.newPage(); await login(admin, 'admin'); await navigate(admin, '/games');
    const card = await openCard(admin, '퇴근시간');
    const form = card.getByRole('form', { name: '퇴근시간 설정', exact: true });
    await expect(form.getByRole('radio', { name: /오늘부터 적용/ })).toBeDisabled();
    await expect(form.getByRole('radio', { name: /내일부터 적용/ })).toBeChecked();
    await expect(form.locator('.admin-effective-date')).toContainText('예측');
    expect((await readAdmin(admin)).games.find(game => game.id === 'offwork')!.canApplyToday).toBe(false);
  } finally { await context.close(); }
});

for (const width of [390, 560]) test(`administrator preview remains serverless through rule changes, OFF cards and claw play at ${width}px`, async ({ page }, info) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width, height: 900 });
  await page.emulateMedia({ reducedMotion: width === 390 ? 'no-preference' : 'reduce' });
  const requests: string[] = [];
  await page.route('**/api/**', route => { requests.push(route.request().url()); return route.abort(); });
  await page.goto(`${ORIGIN}/#/preview/admin`);
  await expect(page).toHaveURL(/#\/preview\/games$/);
  await expect(page.getByText('운영 화면 미리보기', { exact: true })).toBeVisible();
  await tabLayout(page, 5); await capture(page, 'preview', 'tabbar', width, info);
  const wake = await openCard(page, '기상시간');
  await expect(wake.getByRole('radio', { name: /오늘부터 적용/ })).toBeDisabled();
  await wake.locator('.admin-card-toggle').click();
  const form = await editOffwork(page, true, width, info);
  await showOffHome(page, form, '/preview', 'preview', width, info);
  await navigate(page, '/preview/games');
  await editClaw(page, 'preview', [width], info);
  await playAdmin(page, 'preview', [width], info);
  expect(requests).toEqual([]);
});

test('a real administrator switches a game off at once: players see it resting and cannot start a new game', async ({ page, browser }) => {
  test.setTimeout(60000);
  await login(page, 'admin'); await navigate(page, '/games');
  const summary = page.getByLabel('운영 현황', { exact: true });
  await expect(summary).toContainText('운영 중');
  await expect(summary).not.toContainText('쉬는 중');
  // Every game on the list carries its own switch; the prediction games keep their dated one in their rules.
  const card = page.getByRole('region', { name: '빙고 플러스 운영 설정', exact: true });
  const toggle = card.getByRole('switch', { name: '빙고 플러스 운영', exact: true });
  await expect(toggle).toBeChecked();
  await expect(page.getByRole('switch', { name: '예기요 운영', exact: true })).toBeChecked();
  await expect(page.getByRole('switch', { name: '[실험실] 붕어빵 타이쿤 운영', exact: true })).toBeChecked();
  await expect(page.getByRole('region', { name: '퇴근시간 운영 설정', exact: true }).getByRole('switch')).toHaveCount(0);
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await expect(summary).toContainText('쉬는 중 1');
  await expect(page.getByRole('region', { name: '최근 변경 기록', exact: true }).locator('li.card').first()).toContainText('운영 켜짐 → 꺼짐');
  expect((await readAdmin(page)).switches).toMatchObject({ bingo: false, vault: true });
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  try {
    const player = await context.newPage(); await login(player, 'min');
    await navigate(player, '/games');
    const row = player.locator('.game-row').filter({ hasText: '빙고' });
    await expect(row).toContainText('쉬는 중');
    await row.click();
    await expect(player.getByRole('heading', { name: '잠시 쉬어 가는 중이에요', exact: true })).toBeVisible();
    await expect(player.locator('.bingo-page, .bingo')).toHaveCount(0);
    const refused = await player.request.post(`${ORIGIN}/api/bingo/create`, { headers: { Origin: ORIGIN }, data: { topic: '과일' } });
    expect(refused.status()).toBe(409);
    expect((await refused.json() as { error: { code: string } }).error.code).toBe('GAME_PAUSED');
    expect((await snapshot(player)).gamesOff).toEqual(['bingo']);
    // Back on: the row returns to its usual state.
    await toggle.click();
    await expect(toggle).toBeChecked();
    await expect(summary).not.toContainText('쉬는 중');
    await navigate(player, '/games'); await player.reload();
    await expect(player.locator('.game-row').filter({ hasText: '빙고' })).not.toContainText('쉬는 중');
    expect((await snapshot(player)).gamesOff).toEqual([]);
  } finally { await context.close(); }
});

test('a game switched off under an open screen keeps that screen until the next play is refused', async ({ page, browser }) => {
  test.setTimeout(60000);
  await login(page, 'admin'); await navigate(page, '/games');
  const toggle = page.getByRole('switch', { name: '빙고 플러스 운영', exact: true });
  await expect(toggle).toBeChecked();
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  try {
    const player = await context.newPage(); await login(player, 'min');
    await navigate(player, '/play/bingo');
    const opener = player.getByRole('region', { name: '새 빙고 열기', exact: true });
    await expect(opener).toBeVisible();
    await toggle.click();
    await expect(toggle).not.toBeChecked();
    // The player's app learns the game is off, and leaves the open screen alone.
    const closed = player.getByRole('heading', { name: '잠시 쉬어 가는 중이에요', exact: true });
    const reread = player.waitForResponse(response => response.url().endsWith('/api/bootstrap') && response.ok());
    await player.evaluate(() => { window.dispatchEvent(new Event('online')); });
    expect((await (await reread).json() as BootstrapResponse).gamesOff).toEqual(['bingo']);
    await player.waitForTimeout(300);
    await expect(opener).toBeVisible();
    await expect(closed).toHaveCount(0);
    // The next play is refused, and the closed sign takes over.
    await opener.getByRole('textbox').first().fill('분식집 메뉴');
    await player.getByRole('button', { name: /^AI로 단어 \d+개 만들기$/ }).click();
    await expect(closed).toBeVisible();
    await expect(player.locator('.bingo-page')).toHaveCount(0);
    // Leaving and coming back while it is still off shows the sign at once.
    await navigate(player, '/'); await expect(player.locator('.home')).toBeVisible();
    await navigate(player, '/play/bingo');
    await expect(closed).toBeVisible();
    await toggle.click();
    await expect(toggle).toBeChecked();
    await navigate(player, '/'); await player.reload();
    await navigate(player, '/play/bingo');
    await expect(opener).toBeVisible();
  } finally { await context.close(); }
});

test('the shop tab holds its own sales switches: a product switched off is not sold, and a player sees it resting', async ({ page, browser }) => {
  test.setTimeout(60000);
  await login(page, 'admin'); await navigate(page, '/shop');
  const panel = page.getByRole('region', { name: '상점 판매 관리', exact: true });
  await expect(panel.getByRole('switch')).toHaveCount(SWITCH_SHOP.length);
  await expect(panel.getByRole('switch').last()).toHaveAccessibleName('예굼쿠지 판매');
  await expect(panel.getByRole('switch', { name: '예굼쿠지 판매', exact: true })).toBeChecked();
  const toggle = panel.getByRole('switch', { name: '슬롯머신 판매', exact: true });
  await expect(toggle).toBeChecked();
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await expect(page.locator('.shop-item').filter({ hasText: '슬롯머신' })).toContainText('잠시 쉬는 중이에요');
  expect((await readAdmin(page)).switches).toMatchObject({ slot: false, lotto: true });
  await navigate(page, '/games');
  await expect(page.getByRole('region', { name: '최근 변경 기록', exact: true }).locator('li.card').first()).toContainText('판매 켜짐 → 꺼짐');
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  try {
    const player = await context.newPage(); await login(player, 'min');
    await expect(player.getByRole('region', { name: '상점 판매 관리' })).toHaveCount(0);
    expect((await snapshot(player)).gamesOff).toEqual(['slot']);
    await navigate(player, '/shop');
    await expect(player.getByRole('region', { name: '상점 판매 관리' })).toHaveCount(0);
    await expect(player.locator('.shop-item').filter({ hasText: '슬롯머신' })).toContainText('잠시 쉬는 중이에요');
    await expect(player.locator('.shop-item').filter({ hasText: '스피또' })).not.toContainText('쉬는 중');
    const refused = await player.request.post(`${ORIGIN}/api/shop/slot`, { headers: { Origin: ORIGIN, 'X-Expected-User-Id': (await snapshot(player)).user.id }, data: {} });
    expect(refused.status()).toBe(409);
    expect((await refused.json() as { error: { code: string } }).error.code).toBe('GAME_PAUSED');
    await player.locator('.shop-item').filter({ hasText: '슬롯머신' }).click();
    await expect(player.getByText('지금은 판매를 쉬고 있어요. 다시 열리면 만나요.', { exact: true })).toBeVisible();
  } finally {
    await context.close();
    const restored = await page.request.put(`${ORIGIN}/api/admin/game-switches/slot`, { headers: { Origin: ORIGIN }, data: { enabled: true } });
    expect(restored.status()).toBe(200);
  }
});

test('the notice form sits on the notifications screen, for the operator only', async ({ page, browser }) => {
  await login(page, 'admin'); await navigate(page, '/notifications');
  const card = page.getByRole('region', { name: '전체 공지 보내기', exact: true });
  await card.locator('.admin-card-toggle').click();
  await expect(card.getByRole('button', { name: '전체에게 보내기', exact: true })).toBeDisabled();
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  try {
    const player = await context.newPage(); await login(player, 'min'); await navigate(player, '/notifications');
    await expect(player.getByRole('tabpanel', { name: '알림', exact: true })).toBeVisible();
    await expect(player.getByRole('region', { name: '전체 공지 보내기' })).toHaveCount(0);
  } finally { await context.close(); }
});

test('operating controls persist in the game and shop tabs, with scheduling, validation and audit', async ({ page }) => {
  test.setTimeout(90000);
  await login(page, 'admin');
  await navigate(page, '/games');
  const original = await readAdmin(page);
  const save = async (card: Locator, name: string) => {
    const response = page.waitForResponse(r => r.request().method() === 'PUT' && r.url().includes('/api/admin/'));
    await card.getByRole('button', { name, exact: true }).click();
    expect((await response).status()).toBe(200);
    await expect(card.locator('.admin-form-success')).toBeVisible();
  };
  try {
    const vault = await openCard(page, '금고 털기');
    await vault.getByLabel('하루 개방 횟수').selectOption('12');
    await expect(vault.getByRole('alert')).toContainText('최대');
    await expect(vault.getByRole('button', { name: '금고 운영 시간 저장' })).toBeDisabled();
    await vault.getByLabel('하루 개방 횟수').selectOption('3');
    await vault.getByLabel('한 번에 여는 시간').selectOption('30');
    await save(vault, '금고 운영 시간 저장');
    await expect(vault).toContainText('내일 변경 예정');
    const bingo = await openCard(page, '빙고 플러스');
    await setRange(page, '빙고 시작 아이템 개수', 4);
    await save(bingo, '빙고 설정 저장');
    await navigate(page, '/shop');
    const kuji = await openCard(page, '예굼쿠지');
    await kuji.getByLabel('A등급 점수').fill('18');
    await kuji.getByLabel('마지막 한 장 추가 골드').fill('550');
    await save(kuji, '쿠지 보상 저장');
    await navigate(page, '/games');
    for (const name of ['자유투 익스트림', '컬링', '승부차기', '초속 0cm', '붕어빵 타이쿤']) {
      const game = await openCard(page, name);
      await game.getByLabel('첫 도전 시각').selectOption('9');
      await game.getByLabel('도전 간격').selectOption('5');
      await expect(game.locator('.operation-hours span')).toHaveText(['09시', '14시', '19시']);
      await save(game, '도전 시간 저장');
      await expect(game.locator('.admin-card-toggle')).toContainText('09시부터 5시간마다');
    }
    await navigate(page, '/shop');
    const free = page.getByRole('form', { name: '상점 무료 지급량' });
    await free.getByLabel('슬롯머신').fill('0');
    await free.getByLabel('데일리 로또').fill('5');
    await save(free, '무료 지급량 저장');
    await page.reload();
    await expect(free.getByLabel('슬롯머신')).toHaveValue('0');
    await navigate(page, '/games');
    const state = await readAdmin(page);
    expect(state.bingo).toMatchObject({ wordCount: original.bingo.wordCount, itemCount: 4 });
    expect(state.operations.vault.scheduled).toMatchObject({ rounds: 3, durationMinutes: 30 });
    expect(state.operations.kuji.current.grades[0].score).toBe(18);
    expect(state.operations.kuji.current.lastOneGold).toBe(550);
    expect(state.operations.dailyFree.scheduled).toMatchObject({ lotto: 5, slot: 0 });
    for (const key of ['freethrow', 'curling', 'penalty', 'subway', 'bungeo'] as const) {
      expect(state.operations[key].current).toEqual(original.operations[key].current);
      expect(state.operations[key].scheduled).toEqual({ startHour: 9, intervalHours: 5 });
    }
    await expect(page.getByRole('region', { name: '최근 변경 기록' })).toContainText('슬롯머신 3회 → 0회');
    await page.setViewportSize({ width: 320, height: 750 });
    await navigate(page, '/shop');
    await openCard(page, '예굼쿠지');
    await expect(page.locator('.operation-prizes').first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await navigate(page, '/games');
    const rescheduled = await openCard(page, '금고 털기');
    await rescheduled.getByRole('button', { name: '오늘 설정으로 되돌리기' }).click();
    await save(rescheduled, '내일 변경 취소');
    expect((await readAdmin(page)).operations.vault.scheduled).toBeNull();

    // A second tab changes items while this tab is editing only the words.
    const editing = await openCard(page, '빙고 플러스');
    await setRange(page, '빙고 단어 생성 개수', 30);
    const otherTab = await page.request.put(`${ORIGIN}/api/admin/bingo`, {
      headers: { Origin: ORIGIN }, data: { ...state.bingo, itemCount: 6 },
    });
    expect(otherTab.status()).toBe(200);
    await editing.getByRole('button', { name: '빙고 설정 저장' }).click();
    await editing.getByRole('button', { name: '최신 설정 불러오기' }).click();
    await expect(editing.getByRole('slider', { name: '빙고 시작 아이템 개수' })).toHaveValue('6');
    expect((await readAdmin(page)).bingo).toEqual({ ...state.bingo, itemCount: 6 });
  } finally {
    const headers = { Origin: ORIGIN };
    await page.request.put(`${ORIGIN}/api/admin/bingo`, { headers, data: original.bingo });
    for (const [target, entry] of Object.entries(original.operations)) {
      const response = await page.request.put(`${ORIGIN}/api/admin/operations/${target}`, {
        headers, data: { settings: entry.scheduled ?? entry.current },
      });
      expect(response.status()).toBe(200);
    }
  }
});
