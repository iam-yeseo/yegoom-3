import { expect, test, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block' });
async function market(page: Page, at: string, path = '/#/preview/stock') {
  await page.clock.setFixedTime(new Date(at));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/api/**', route => route.abort());
  await page.goto(path);
}

test('my shares keep their name, state and return on narrow phones', async ({ page }) => {
  await market(page, '2026-12-24T00:20:00Z');
  const rows = page.locator('.holding-row');
  await page.getByText('내 주식 1', { exact: true }).click();
  await expect(rows.first()).toBeVisible();
  await expect(rows.filter({ hasText: '거래 정지' })).toHaveCount(1);
  for (const width of [320, 340, 351, 360, 390, 1280]) {
    await page.setViewportSize({ width, height: 740 });
    const looks = await page.locator('.stock-row').evaluateAll(list => list.map(row => {
      const inside = row.getBoundingClientRect(), text = [...row.querySelectorAll<HTMLElement>('.stock-name strong, .stock-name em, .stock-name small, .stock-price strong, .stock-price small')];
      return { row: row.textContent, cut: text.filter(node => node.scrollWidth > node.clientWidth && getComputedStyle(node).display !== 'inline').map(node => node.textContent),
        out: text.filter(node => { const box = node.getBoundingClientRect(); return !box.width || box.left < inside.left - .5 || box.right > inside.right + .5; }).map(node => node.textContent),
        meet: row.querySelector('.stock-name')!.getBoundingClientRect().right > row.querySelector('.stock-price')!.getBoundingClientRect().left };
    }));
    for (const look of looks) expect(look, `${width}: ${look.row}`).toMatchObject({ cut: [], out: [], meet: false });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  }
});

/** The dates under the line and how many days it has. */
const chart = (page: Page) => page.locator('.chart-card').evaluate(card => ({
  dates: [...card.querySelectorAll('.chart-axis span')].map(node => node.textContent),
  days: card.querySelector('.chart-line')!.getAttribute('d')!.split(/[ML]/).length - 1,
  end: Math.round(Number(card.querySelector('.chart-end')!.getAttribute('cx'))),
}));
for (const [name, at, last] of [
  ['while the market is open', '2026-12-24T00:20:00Z', '12월 24일'], // 09:20 on a Thursday
  ['after the close', '2026-12-24T09:30:00Z', '12월 24일'],
  ['before it opens', '2026-12-23T23:30:00Z', '12월 23일'],
  ['on a holiday', '2026-12-25T03:00:00Z', '12월 24일'],
  ['on a weekend', '2026-12-20T03:00:00Z', '12월 18일'],
] as const) {
  test(`the longer charts end on the day of their last price ${name}`, async ({ page }) => {
    await market(page, at);
    await page.locator('.stock-row', { hasText: 'YK하이커스' }).first().click();
    const card = page.locator('.chart-card');
    await expect(card).toBeVisible();
    for (const range of ['1주', '1개월']) {
      await card.getByText(range, { exact: true }).click();
      await expect.poll(async () => (await chart(page)).dates.length).toBe(2);
      const look = await chart(page);
      expect(look.dates[1], range).toBe(last);
      expect(look.end).toBe(330);
      expect(look.days).toBe((range === '1주' ? 5 : 22) + (name === 'while the market is open' ? 1 : 0));
    }
  });
}
