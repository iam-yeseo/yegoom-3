import { mkdir } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block' });
const shell = (page: Page) => page.getByRole('region', { name: '산타 선물 배달' });

test('santa runs full screen: the sky and the throw button fit without scrolling on any screen', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-01T09:30:00+09:00'));
  await page.route('**/api/**', route => route.abort());
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/preview/games');
  const tile = page.locator('.home-tile', { hasText: '산타 배달' });
  await expect(tile).toContainText('출발 가능');
  await tile.click();
  await expect(page).toHaveURL(/#\/preview\/play\/santa$/);
  await mkdir('docs/screenshots', { recursive: true });
  await page.screenshot({ path: 'docs/screenshots/santa-lobby-390.png', fullPage: true });
  await page.getByRole('button', { name: /산타 출발/ }).click();
  await expect(shell(page)).toBeVisible();
  await expect(page.locator('.santa-banner')).toContainText('산타 출발!');
  await expect(page.locator('.play-progress')).toContainText('0/10');
  const button = page.getByRole('button', { name: /선물 던지기/ });
  // The first house is on its way: the button turns on once the countdown ends.
  await expect(button).toBeEnabled({ timeout: 4000 });
  for (const [width, height] of [[390, 844], [390, 600], [1024, 640], [1280, 720], [1440, 900]] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(150);
    const sky = (await page.locator('.santa-canvas').boundingBox())!;
    expect(sky.width / sky.height).toBeCloseTo(360 / 560, 2);
    expect(sky.y + sky.height).toBeLessThanOrEqual(height);
    const box = (await button.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(height);
    if (width >= 1024) expect(box.x).toBeGreaterThan(sky.x + sky.width);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: 'docs/screenshots/santa-play-390.png' });
});

test('leaving a santa run midway asks first, ends it unfinished and does not offer a second start', async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'CF-Connecting-IP': '192.0.2.73' });
  await page.setViewportSize({ width: 390, height: 844 });
  const login = await page.request.post('/api/auth/login', {
    headers: { Origin: 'http://localhost:8788', 'CF-Connecting-IP': '192.0.2.73' },
    data: { username: 'yeseo', password: 'e2e-only-password-2026' },
  });
  expect(login.status()).toBe(200);
  const finishes: string[] = [];
  page.on('request', request => { if (request.url().includes('/api/santa/finish')) finishes.push(request.url()); });
  await page.goto('/#/play/santa');
  await page.getByRole('button', { name: /산타 출발/ }).click();
  await expect(page.getByRole('button', { name: /선물 던지기/ })).toBeEnabled({ timeout: 4000 });
  await page.getByRole('button', { name: /선물 던지기/ }).dispatchEvent('pointerdown', { button: 0, isPrimary: true });
  await page.getByRole('button', { name: '나가기' }).click();
  await expect(page.locator('.play-quit-dialog')).toContainText('미완료로 끝나요');
  await page.getByRole('button', { name: '계속 배달하기' }).click();
  await expect(page.locator('.santa-banner')).toBeVisible();
  await page.getByRole('button', { name: '나가기' }).click();
  await page.getByRole('button', { name: '그만두기' }).click();
  await expect(shell(page)).toHaveCount(0);
  await expect(page.locator('.set-lobby-card')).toContainText('미완료로 끝났어요');
  // The page behind scrolls again: nothing of the play view's lock is left.
  expect(await page.evaluate(() => [document.body.style.overflow, document.body.style.position, document.documentElement.style.overflowY, document.documentElement.dataset.playOpen ?? ''])).toEqual(['', '', '', '']);
  await expect(page.getByRole('button', { name: /산타 출발/ })).toHaveCount(0);
  // Nothing was sent for the abandoned run, and the server keeps it unrecorded.
  expect(finishes).toEqual([]);
  const state = await (await page.request.get('/api/santa')).json();
  expect(state).toMatchObject({ available: false, played: true, completed: false });
  expect(state.current.drops).toEqual([]);
  await page.reload();
  await expect(page.locator('.set-lobby-card')).toContainText('미완료로 끝났어요');
});

test('the Santa tile waits for the last run and opens a three-day recap, including an empty season', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-26T00:09:30+09:00') });
  await page.goto('/#/preview/games');
  const tile = page.locator('.home-tile', { has: page.locator('img[src^="/santa/"]') });
  await expect(tile).toContainText('결산 준비 중');
  await page.clock.fastForward(31_000);
  await expect(tile).toContainText('내 결산');
  await tile.click();
  await expect(page.getByRole('article')).toContainText('저장된 배달 기록이 없어요');
  await expect(page.getByRole('button', { name: /산타 출발/ })).toHaveCount(0);
  await page.clock.fastForward(72 * 3_600_000);
  await expect(page.getByText(/결산 공개가 끝났어요/)).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(0);
  await page.getByRole('button', { name: '뒤로 가기' }).click();
  await expect(page).toHaveURL(/#\/preview\/games$/);
  await expect(tile).toHaveCount(0);
});

test('the personal delivery card follows server time, even on a device with a different date', async ({ page }, testInfo) => {
  await page.clock.setFixedTime(new Date('2027-01-01T10:00:00+09:00'));
  const login = await page.request.post('/api/auth/login', {
    headers: { Origin: 'http://localhost:8788', 'CF-Connecting-IP': '192.0.2.75' },
    data: { username: 'min', password: 'e2e-only-password-2026' },
  });
  expect(login.status()).toBe(200);
  const serverNow = Date.parse('2026-12-27T12:00:00+09:00');
  await page.route('**/api/santa', async route => {
    expect(route.request().headers()['x-expected-user-id']).toBe('e2e-min');
    const state = await (await route.fetch()).json();
    await route.fulfill({ json: {
      ...state, open: false, available: false, serverNow, today: [], current: null,
      recap: {
        completedRuns: 42, visits: 420, hits: 347, perfectRuns: 8, longestStreak: 24,
        morning: { visits: 220, hits: 171 }, afternoon: { visits: 200, hits: 176 },
        misses: { early: 12, late: 11, rim: 44, pass: 6 }, bestDay: { date: '2026-12-24', hits: 20 },
        points: 371, gold: 4200, totalHits: 1388,
      },
    } });
  });
  await page.goto('/#/play/santa');
  const card = page.getByRole('article', { name: '2026 산타 활동 보고서' });
  for (const text of ['347개', '82.6%', '25%', '4,200G', '371점', '24곳', '12월 24일', '77.7%', '88%', '44곳', '성실한 산타'])
    await expect(card).toContainText(text);
  await expect(page.locator('.set-lobby-card, .set-lobby-today, .bottom-bar')).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
  const dismiss = page.getByRole('button', { name: '알림 닫기', exact: true });
  while (await dismiss.isVisible()) await dismiss.click();
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await card.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`santa-recap-${width}.png`), fullPage: true });
  }
});
