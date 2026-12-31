import { expect, test } from '@playwright/test';

test.use({ serviceWorkers: 'block', reducedMotion: 'reduce', hasTouch: true });
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-10-30T00:00:00Z'));
  await page.route('**/api/**', route => route.abort());
});

for (const [width, height] of [[320, 568], [320, 640], [375, 667], [390, 844], [1024, 640], [1440, 900]]) {
  test(`lotto shows all 25 targets in three rows and keeps corrections at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/#/preview/shop/lotto');
    const sheet = page.getByRole('region', { name: '번호 고르기' });
    const numbers = sheet.locator('.balls button');
    await expect(numbers).toHaveCount(25);
    await page.evaluate(() => document.fonts.ready);
    const rects = await numbers.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().toJSON()));
    expect(rects.map(cell => cell.y)).toEqual(rects.map((_, i) => rects[10 * Math.floor(i / 10)].y));
    expect(new Set(rects.map(cell => cell.y)).size).toBe(3);
    expect(rects.every(cell => cell.width >= 24 && cell.height >= 44 && cell.left >= 0 && cell.right <= width)).toBe(true);
    const bar = page.locator('.lotto-actions');
    if (width < 1024) {
      const top = (await bar.boundingBox())!.y;
      expect(rects[24].bottom).toBeLessThan(top);
      expect(await sheet.locator('.lotto-picks').evaluate(el => el.getBoundingClientRect().bottom)).toBeLessThan(top);
    }
    const tap = (n: number) => numbers.nth(n - 1).tap();
    for (const n of [1, 2, 10, 11, 25]) await tap(n);
    await expect(numbers.nth(24)).toHaveAttribute('aria-pressed', 'true');
    await sheet.getByRole('button', { name: '2번 선택 해제', exact: true }).tap();
    await expect(numbers.nth(1)).toHaveAttribute('aria-pressed', 'false');
    await tap(20);
    await bar.getByRole('button', { name: '이용권 1장 쓰기' }).tap();
    const confirm = page.getByRole('dialog', { name: '구매 확인' });
    await expect(confirm).toContainText('1 · 10 · 11 · 20 · 25');
    await confirm.getByRole('button', { name: '취소' }).tap();
    await sheet.getByRole('button', { name: '전체 해제' }).tap();
    await expect(sheet.locator('[aria-pressed="true"]')).toHaveCount(0);
    await tap(25);
    await sheet.getByRole('button', { name: '자동', exact: true }).tap();
    await expect(numbers.nth(24)).toHaveAttribute('aria-pressed', 'true');
    await expect(sheet.locator('[aria-pressed="true"]')).toHaveCount(5);
    expect(await page.locator('html').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  });
}

for (const sport of ['penalty', 'shooting']) {
  test(`desktop Olympic ${sport} clock clears the title and score even at 999.9 seconds`, async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto('/#/preview/olympics/' + sport);
    await page.getByRole('button', { name: sport === 'penalty' ? '연습하기' : '오전 경기 시작하기' }).click();
    const header = page.locator('.play-top');
    await expect(header.locator('.olympic-clock')).toBeVisible({ timeout: 15_000 });
    for (const width of [1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 768 });
      const gaps = await header.evaluate(node => {
        const box = (selector: string) => node.querySelector(selector)!.getBoundingClientRect();
        const timer = node.querySelector('.olympic-clock')!;
        const original = timer.textContent;
        timer.textContent = '999.9초';
        const title = box('.play-panel-title'), clock = timer.getBoundingClientRect();
        const result = [clock.top - title.bottom, clock.left - box('.olympic-stats').right,
          box('.play-icon-button').left - title.right, title.left - box('.play-close').right];
        timer.textContent = original;
        return result;
      });
      expect(Math.min(...gaps), String(width)).toBeGreaterThanOrEqual(8);
    }
  });
}

test('a sold-out claw grade keeps its count dark while only the stars fade', async ({ page }) => {
  await page.addInitScript(() => { crypto.getRandomValues = array => array; });
  await page.goto('/#/preview/play/claw');
  const empty = page.locator('.claw-grades .is-out').first();
  await expect(empty).toContainText('0');
  await expect(empty).toHaveCSS('opacity', '1');
  await expect(empty.locator('.grade-stars')).toHaveCSS('opacity', '0.45');
  const ratio = await empty.evaluate(node => {
    const luminance = (color: string) => color.match(/\d+/g)!.slice(0, 3).map(Number).map(v => v / 255)
      .map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
      .reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i]!, 0);
    return (luminance(getComputedStyle(node.parentElement!).backgroundColor) + .05) /
      (luminance(getComputedStyle(node).color) + .05);
  });
  expect(ratio).toBeGreaterThanOrEqual(4.5);
});
