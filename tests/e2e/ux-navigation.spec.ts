import { expect, test, type Locator, type Page } from '@playwright/test';
import type { BootstrapResponse } from '../../shared/types';
import { logOut } from './profile-steps';

const password = 'e2e-only-password-2026';
test.use({ serviceWorkers: 'block', hasTouch: true, reducedMotion: 'reduce' });
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'CF-Connecting-IP': '192.0.2.234' });
  await page.clock.setFixedTime(new Date('2026-10-30T00:00:00Z'));
});

async function login(page: Page, secret = password) {
  await page.getByLabel('아이디', { exact: true }).fill('min');
  await page.getByLabel('비밀번호', { exact: true }).fill(secret);
  await page.getByRole('button', { name: '예굼방 들어가기' }).tap();
}

test('a game link survives a failed sign-in and opens the game after retry', async ({ page }) => {
  await page.goto('/#/play/yacht');
  await login(page, 'wrong-password');
  await expect(page.locator('.login-page [role="alert"]')).toBeVisible();
  await expect(page).toHaveURL(/#\/play\/yacht$/);
  await login(page);
  await expect(page.locator('.game-toolbar h1')).toHaveText('야추다이스');
  await expect(page).toHaveURL(/#\/play\/yacht$/);
});

test('a link to the notices tab opens that tab after sign-in', async ({ page }) => {
  await page.goto('/#/notifications/notices');
  await login(page);
  await expect(page.locator('.notifications .notice-post').first()).toBeVisible();
  await expect(page).toHaveURL(/#\/notifications\/notices$/);
});

for (const [path, reason] of [['/play/unknown', '유효하지 않은 링크'], ['/admin/photos', '접근 권한']]) {
  test(`a player opening ${path} signs in to home with an explanation`, async ({ page }) => {
    const adminCalls: string[] = [];
    page.on('request', req => { if (new URL(req.url()).pathname.startsWith('/api/admin')) adminCalls.push(req.url()); });
    await page.goto('/#' + path);
    await login(page);
    await expect(page.locator('.home')).toBeVisible();
    await expect(page).toHaveURL(/#\/$/);
    await expect(page.locator('.fx-toast', { hasText: reason })).toBeVisible();
    expect(adminCalls).toEqual([]);
  });
}

test('ordinary sign-in and sign-in after an explicit logout open home', async ({ page }) => {
  await page.goto('/');
  await login(page);
  await expect(page.locator('.home')).toBeVisible();
  await page.goto('/#/profile');
  await logOut(page);
  await expect(page).toHaveURL(/#\/login$/);
  await login(page);
  await expect(page.locator('.home')).toBeVisible();
  await expect(page).toHaveURL(/#\/$/);
});

async function checkHitTarget(button: Locator) {
  await expect(button).toBeVisible();
  expect(await button.evaluate(node => {
    const box = node.getBoundingClientRect();
    return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)?.closest('button') === node;
  })).toBe(true);
}

test('queued banners leave the toolbar tappable and never move the news body', async ({ page, baseURL }) => {
  const session = await page.request.post('/api/auth/login', {
    headers: { Origin: baseURL!, 'CF-Connecting-IP': '192.0.2.235' }, data: { username: 'min', password },
  });
  expect(session.ok()).toBe(true);
  // Force consecutive banners of different lengths, regardless of which
  // achievements the account already unlocked in another test.
  await page.route('**/api/bootstrap', async route => {
    const response = await route.fetch();
    const data: BootstrapResponse = await response.json();
    const common = { actorId: 'e2e-siwon', unread: true, createdAt: data.serverTime };
    data.notifications.recent = [
      { ...common, id: 99002, payload: { kind: 'lotto', rank: 1, prize: 25000 } },
      { ...common, id: 99001, payload: { kind: 'speetto', prize: 1500 } },
    ];
    await route.fulfill({ response, json: data });
  });
  await page.goto('/#/stock/news');
  const banner = page.locator('.announcement-banner');
  const back = page.getByRole('button', { name: '뒤로 가기', exact: true });
  const bodyTop = () => page.locator('.stock-bulletin').evaluate(el => el.getBoundingClientRect().top);
  await expect(banner).toContainText('스피또');
  await checkHitTarget(back);
  const toolbar = page.locator('.game-toolbar');
  expect((await banner.boundingBox())!.y).toBeGreaterThanOrEqual(await toolbar.evaluate(el => el.getBoundingClientRect().bottom));
  const before = await bodyTop();
  await page.locator('.announcement-close').tap();
  await expect(banner).toContainText('로또');
  await checkHitTarget(back);
  expect(await bodyTop()).toBe(before);
  await page.locator('.announcement-close').tap();
  await expect(banner).toHaveCount(0);
  expect(await bodyTop()).toBe(before);

  // Run another queue while navigating back to the tools on the home screen.
  await page.evaluate(() => localStorage.removeItem('yegoom:announcements:seen:e2e-min'));
  await page.reload();
  await expect(banner).toBeVisible();
  await back.tap();
  await expect(page).toHaveURL(/#\/stock$/);
  await back.tap();
  await expect(page.locator('.home')).toBeVisible();
  await expect(banner).toBeVisible();
  await checkHitTarget(page.locator('.room-chat'));
  const bell = page.locator('.room-bell');
  await checkHitTarget(bell);
  await bell.tap();
  await expect(page.locator('.notifications')).toBeVisible();
});
