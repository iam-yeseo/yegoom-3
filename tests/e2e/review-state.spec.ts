import { expect, test, type Page } from '@playwright/test';
import { NOTICES } from '../../shared/notices';
import { releaseClock, startClockServers, type ClockServers } from './clock-servers';
import { workerStartupTimeout } from './fixture-timeouts';
import { logOut } from './profile-steps';

const origin = 'http://localhost:8872';
const headers = { Origin: origin, 'CF-Connecting-IP': '192.0.2.241' };
let servers: ClockServers;
test.use({ baseURL: origin, serviceWorkers: 'block', reducedMotion: 'reduce' });
test.beforeAll(async ({}, info) => {
  info.setTimeout(workerStartupTimeout + 30_000);
  servers = await startClockServers('review-state', 8872, ['2026-10-30T00:00:00Z']);
});
test.afterEach(async ({ page }) => { await releaseClock(page); });
test.afterAll(async () => { await servers?.stop(); });

async function login(page: Page, username: string) {
  const response = await page.request.post('/api/auth/login', {
    headers, data: { username, password: 'e2e-only-password-2026' },
  });
  expect(response.status()).toBe(200);
}

test('an older receipt cannot unmark the second notice', async ({ page }) => {
  await login(page, 'yeseo');
  await page.goto('/#/notifications/notices');
  await page.getByRole('button', { name: /^공지 \d+개 더 펼치기$/ }).click();
  const posts = page.locator('.notice-head');
  await expect(posts).toHaveCount(NOTICES.length);
  let release!: () => void;
  const delayed = new Promise<void>(resolve => { release = resolve; });
  let saved = 0;
  await page.route('**/api/notices/read', async route => {
    const response = await route.fetch();
    if (++saved === 1) await delayed;
    await route.fulfill({ response });
  });
  const receipt = (index: number) => page.waitForResponse(response =>
    response.url().endsWith('/api/notices/read') && response.request().postDataJSON().ids[0] === NOTICES[index]!.id);
  const older = receipt(0), newer = receipt(1);
  try {
    await posts.nth(0).click();
    await expect.poll(() => saved).toBe(1);
    await posts.nth(1).click();
    expect((await (await newer).json()).noticesRead).toHaveLength(2);
    await posts.nth(1).click();
    await expect(page.locator('.notice-post.unread')).toHaveCount(NOTICES.length - 2);
  } finally { release(); }
  expect((await (await older).json()).noticesRead).toHaveLength(1);
  await page.getByRole('button', { name: '뒤로 가기', exact: true }).click();
  await page.evaluate(() => { location.hash = '/notifications/notices'; });
  await expect(page.locator('.notice-post.unread')).toHaveCount(NOTICES.length - 2);
  expect(saved).toBe(2);
});

test('a new alarm received after opening the centre survives a delayed read response', async ({ page }) => {
  await login(page, 'min');
  let release!: () => void;
  const delayed = new Promise<void>(resolve => { release = resolve; });
  let fetched = false;
  await page.route('**/api/notifications', async route => {
    const response = await route.fetch();
    fetched = true;
    await delayed;
    await route.fulfill({ response });
  });
  const older = page.waitForResponse('**/api/notifications');
  await page.goto('/#/notifications');
  try {
    await expect.poll(() => fetched).toBe(true);
    await page.route('**/api/bootstrap', async route => {
      const response = await route.fetch();
      const json = await response.json();
      json.notifications.unread = 1;
      json.serverTime = '2026-10-30T00:00:10.000Z';
      await route.fulfill({ response, json });
    });
    const refresh = page.waitForResponse('**/api/bootstrap');
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    expect((await (await refresh).json()).notifications.unread).toBe(1);
  } finally { release(); }
  expect((await (await older).json()).unread).toBe(0);
  const list = page.locator('.notification-list');
  await expect(list).toBeVisible();
  await expect(list).not.toContainText('알림을 불러오는 중');
  await page.getByRole('button', { name: '뒤로 가기', exact: true }).click();
  await expect(page.locator('.room-bell')).toHaveAttribute('aria-label', new RegExp(`알림 ${NOTICES.length + 1}개 안 읽음`));
});

async function personalScores(page: Page) {
  let reads = 0;
  await page.route('**/api/ranking?period=week', async route => {
    const response = await route.fetch();
    const json = await response.json();
    json.buckets[0].score = ++reads === 1 ? 72 : 13;
    await route.fulfill({ response, json });
  });
  await page.goto('/#/ranking');
  const first = page.locator('.daily-bars > div span').first();
  await expect(first).toHaveText('72');
  return first;
}

test('a user change invalidates cached personal ranking buckets', async ({ page }) => {
  await login(page, 'min');
  const first = await personalScores(page);
  await page.evaluate(() => { location.hash = '/profile'; });
  await logOut(page);
  await page.getByLabel('아이디', { exact: true }).fill('siwon');
  await page.getByLabel('비밀번호', { exact: true }).fill('e2e-only-password-2026');
  await page.getByRole('button', { name: '예굼방 들어가기', exact: true }).click();
  await expect(page.locator('.home')).toBeVisible();
  await page.evaluate(() => { location.hash = '/ranking'; });
  await expect(page.locator('.daily-card .tab-card-head')).toContainText('siwon');
  await expect(first).toHaveText('13');
});

test('the weekly chart refreshes at Monday midnight in Korea inside the cache TTL', async ({ page }) => {
  await login(page, 'siwon');
  const sunday = '2026-11-01T14:59:50.000Z';
  await page.clock.install({ time: new Date(sunday) });
  await page.route('**/api/bootstrap', async route => {
    const response = await route.fetch();
    const json = await response.json();
    await route.fulfill({ response, json: { ...json, serverTime: sunday } });
  });
  const first = await personalScores(page);
  await page.clock.fastForward(11_000);
  await expect(first).toHaveText('13');
});

test('the ranking projection follows the account after renaming', async ({ page }) => {
  await login(page, 'yeseo');
  await page.route('**/api/bootstrap', async route => {
    const response = await route.fetch();
    const json = await response.json();
    json.user.displayName = '새이름';
    json.players.find((player: { id: string }) => player.id === json.user.id).displayName = '새이름';
    await route.fulfill({ response, json });
  });
  await page.goto('/#/ranking');
  await expect(page.locator('.daily-card .tab-card-head')).toContainText('새이름');
  await page.locator('details.ranking-rules summary').click();
  await expect(page.locator('.ranking-rules-projection')).toBeVisible();
});

test('a negative score keeps its minus sign and renders an empty bar', async ({ page }) => {
  await login(page, 'siwon');
  await page.route('**/api/bootstrap', async route => {
    const response = await route.fetch();
    const json = await response.json();
    json.user.weeklyScore = -10;
    for (const user of json.players) user.weeklyScore = user.id === json.user.id ? -10 : 5;
    await route.fulfill({ response, json });
  });
  await page.goto('/');
  const bar = page.locator('.ranking-preview-row').filter({ hasText: '-10' }).locator('.bar');
  await expect(bar).toBeVisible();
  await expect(bar.locator('i')).toHaveCSS('width', '0px');
});
