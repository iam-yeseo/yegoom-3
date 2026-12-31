import { expect, test } from '@playwright/test';

const morning = new Date('2026-12-24T00:20:00Z'); // 09:20 KST
test.use({ serviceWorkers: 'block' });
test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', route => route.abort());
});

for (const width of [320, 1024, 1440]) {
  test(`home can show only playable games and restore its order and position at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 720 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.clock.setFixedTime(morning);
    await page.goto('/#/preview');
    const together = page.getByRole('region', { name: '같이 하기' });
    const toggle = together.getByRole('button', { name: /지금 참여 가능/ });
    const names = together.locator('.home-tile strong');
    await expect(toggle).toBeEnabled();
    await page.evaluate(() => document.fonts.ready);
    await toggle.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const top = await page.evaluate(() => scrollY);
    const all = await names.allTextContents(), ready = await together.locator('.home-tile.todo strong').allTextContents();
    expect(ready.length).toBeLessThan(all.length);
    await expect(toggle).toHaveAccessibleName(`지금 참여 가능 ${ready.length}개`);
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await expect(names).toHaveText(ready);
    await expect(together.locator('.home-tile:not(.todo)')).toHaveCount(0);
    await toggle.press('Enter');
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await expect(names).toHaveText(all);
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(top);
  });
}

for (const width of [390, 1280]) {
  test(`ranking tabs have a single stop and name their visible panel at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.clock.setFixedTime(morning);
    await page.goto('/#/preview/ranking');
    const tabs = page.getByRole('tablist', { name: '랭킹 기간' });
    await tabs.getByRole('tab', { name: '주간' }).focus();
    for (const [key, name] of [['ArrowRight', '월간'], ['ArrowRight', '일간'], ['ArrowLeft', '월간'], ['Home', '일간'], ['End', '월간']]) {
      await page.keyboard.press(key);
      const current = tabs.getByRole('tab', { selected: true, name });
      await expect(current).toBeFocused();
      await expect(tabs.locator('[tabindex="0"]')).toHaveCount(1);
      const panel = page.getByRole('tabpanel', { name });
      await expect(panel).toBeVisible();
      await expect(current).toHaveAttribute('aria-controls', (await panel.getAttribute('id'))!);
    }
    await page.keyboard.press('Tab');
    await expect(page.getByRole('tabpanel', { name: '월간' })).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(tabs.getByRole('tab', { name: '월간' })).toBeFocused();
  });
}

test('Tab moves directly into the first control of a long interactive panel', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.setFixedTime(morning);
  for (const [path, name] of [['/stock', '전체 종목'], ['/games', '게임']]) {
    await page.goto(`/#/preview${path}`);
    const selected = page.getByRole('tab', { name, selected: true, exact: true });
    const panel = page.getByRole('tabpanel', { name, exact: true });
    await selected.press('Tab');
    await expect(panel.getByRole('button').first()).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(selected).toBeFocused();
  }
});

test('loading the first achievements panel keeps keyboard focus on its tab', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.setFixedTime(morning);
  await page.goto('/#/preview/games');
  const achievements = page.getByRole('tab', { name: '도전과제' });
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/assets/Achievements-*.js', async route => {
    await held;
    await route.continue();
  });
  try {
    await page.getByRole('tab', { name: '게임', exact: true }).press('ArrowRight');
    await expect(achievements).toHaveAttribute('aria-selected', 'true');
    await expect(achievements).toBeFocused();
  } finally { release(); }
  await expect(page.locator('.achievement-summary')).toBeVisible();
  await expect(achievements).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('tab', { name: '게임', selected: true, exact: true })).toBeFocused();
});

test('records are tabs while font size is a single radio choice', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/#/preview/profile');
  await page.getByRole('tab', { name: '골드', exact: true }).press('ArrowRight');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('tabpanel', { name: '점수' })).toBeFocused();
  await page.getByRole('button', { name: /^글자 크기/ }).click();
  const options = page.getByRole('radiogroup', { name: '글자 크기' });
  await page.getByRole('heading', { name: '글자 크기' }).press('Tab');
  await expect(options.getByRole('radio', { name: '크게', checked: true })).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(options.getByRole('radio', { name: '보통', checked: true })).toBeFocused();
  await expect(options.locator('[tabindex="0"]')).toHaveCount(1);
  await page.keyboard.press('Home');
  await expect(options.getByRole('radio', { name: '작게', checked: true })).toBeFocused();
  await expect(page.locator('html')).toHaveAttribute('data-font-size', 'small');
});

test('a stalled morning jump leaves the character visible and releases the claim', async ({ page }) => {
  await page.clock.setFixedTime(morning);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const strips = new Set<string>();
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/characters/sprites/*.webp', async route => {
    const state = route.request().url().split('-').at(-1)!.split('.')[0];
    strips.add(state);
    if (state === 'jump') await held;
    await route.continue();
  });
  await page.goto('/#/preview');
  const actor = page.locator('.room-character');
  try {
    await expect.poll(() => strips.has('greet') && strips.has('jump')).toBe(true);
    await page.locator('.attendance-card').getByRole('button', { name: '받기', exact: true }).click();
    await expect(actor).toHaveAttribute('data-state', 'jump');
    await expect(actor).toBeVisible();
    await expect(page.locator('.room-gold')).not.toContainText('12,480G');
    await expect(page.locator('.attendance-card')).toHaveCount(0);
    await expect(actor).toHaveAttribute('data-state', 'idle');
  } finally { release(); }
  expect(strips.has('sleepy')).toBe(false);
});

test('after closing time no empty filter can be opened and reduced motion skips animation strips', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.setFixedTime(new Date('2026-12-24T14:55:00Z'));
  const requests: string[] = [];
  page.on('request', req => { if (req.url().includes('/characters/sprites/')) requests.push(req.url()); });
  await page.goto('/#/preview');
  await expect(page.getByRole('button', { name: '지금 참여 가능 0개' })).toBeDisabled();
  await expect(page.locator('.room-character')).toBeVisible();
  await expect(page.locator('#home-together .home-tile')).toHaveCount(11);
  expect(requests).toEqual([]);
});

test('sleepy loads just before dusk and is ready when the room changes', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.clock.install({ time: new Date('2026-12-24T08:58:30Z') });
  const sleepy: string[] = [];
  page.on('request', req => { if (req.url().endsWith('-sleepy.webp')) sleepy.push(req.url()); });
  await page.goto('/#/preview');
  const actor = page.locator('.room-character');
  await expect(actor).toBeVisible();
  expect(sleepy).toHaveLength(0);
  const downloaded = page.waitForResponse('**/characters/sprites/*-sleepy.webp');
  await page.clock.fastForward(65_000);
  expect((await downloaded).ok()).toBe(true);
  await expect(page.locator('.room')).not.toHaveClass(/evening/);
  await page.clock.fastForward(65_000);
  await expect(actor).toHaveAttribute('data-state', 'sleepy');
  await expect(actor).toHaveAttribute('data-ready', 'true');
  await expect(actor).toBeVisible();
});
