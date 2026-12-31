import { expect, test } from '@playwright/test';

test.use({ hasTouch: true, isMobile: true, serviceWorkers: 'block' });

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', route => route.abort());
  // Keep the preview shuffle in order. Tickets 1–37 are sold, 38–100 are open.
  await page.addInitScript(() => { Math.random = () => 0.99999; });
  await page.clock.setFixedTime(new Date('2026-12-24T09:00:00Z'));
});

for (const [width, height] of [[320, 568], [390, 844], [560, 850]]) {
  test(`kuji touch targets and adjacent taps at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/#/preview/shop/kuji');
    const cells = page.locator('.kuji-board button');
    await expect(cells).toHaveCount(100);
    const checkGrid = async (columns: number, rows: number, minimum: number) => {
      const grid = await cells.evaluateAll(nodes => {
        const boxes = nodes.map(node => node.getBoundingClientRect());
        return {
          columns: new Set(boxes.map(box => box.left)).size,
          rows: new Set(boxes.map(box => box.top)).size,
          minimum: Math.min(...boxes.map(box => Math.min(box.width, box.height))),
        };
      });
      expect(grid.columns).toBe(columns);
      expect(grid.rows).toBe(rows);
      expect(grid.minimum).toBeGreaterThanOrEqual(minimum);
    };
    const left = cells.nth(98), right = cells.nth(99);
    const bar = page.locator('.kuji-actions');
    const checkPair = async () => {
      await expect(bar).toContainText('99·100번 선택');
      await expect(bar.getByRole('button', { name: '2장 뽑기 · 1,000G' })).toBeEnabled();
    };
    const tapPair = async () => {
      await left.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
      const a = (await left.boundingBox())!, b = (await right.boundingBox())!;
      await page.touchscreen.tap(a.x + a.width - 3, a.y + a.height / 2);
      await page.touchscreen.tap(b.x + 3, b.y + b.height / 2);
      await checkPair();
    };
    await checkGrid(10, 10, 24);
    await tapPair();
    await page.getByRole('button', { name: '크게 보기' }).tap();
    await checkGrid(5, 20, 44);
    await checkPair();
    await bar.getByRole('button', { name: '전체 해제' }).tap();
    await tapPair();
    await right.tap();
    await expect(right).toHaveAttribute('aria-pressed', 'false');
    await expect(left).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: '한눈에 보기' }).tap();
    await checkGrid(10, 10, 24);
    await expect(page.getByRole('button', { name: '크게 보기' })).toBeVisible();
    await expect(right).toHaveAttribute('aria-pressed', 'false');
    await expect(left).toHaveAttribute('aria-pressed', 'true');
    await bar.getByRole('button', { name: '1장 뽑기 · 500G' }).tap();
    const receipt = page.getByRole('dialog', { name: '뽑은 쿠지' });
    await expect(receipt).toContainText('1장 · 500G 사용');
    await receipt.getByRole('button', { name: '닫기' }).tap();
    await expect(left).toBeDisabled();
    await expect(right).toBeEnabled();
    await expect(page.locator('.kuji-board button.selected')).toHaveCount(0);
  });
}

test('a kuji selection beyond the balance can be reduced or cleared before purchase', async ({ page }) => {
  await page.goto('/#/preview/shop/kuji');
  const available = page.locator('.kuji-board button:enabled');
  await expect(available).toHaveCount(63);
  await available.evaluateAll(nodes => nodes.slice(0, 25).forEach(node => (node as HTMLButtonElement).click()));
  const bar = page.locator('.kuji-actions');
  await expect(bar.getByRole('button', { name: '25장 뽑기 · 12,500G' })).toBeDisabled();
  await expect(bar).toContainText('20G 부족해요');
  await available.nth(24).tap();
  await expect(bar.getByRole('button', { name: '24장 뽑기 · 12,000G' })).toBeEnabled();
  await bar.getByRole('button', { name: '마지막 선택 취소' }).tap();
  await expect(available.nth(23)).toHaveAttribute('aria-pressed', 'false');
  await expect(bar.getByRole('button', { name: '23장 뽑기 · 11,500G' })).toBeEnabled();
  await bar.getByRole('button', { name: '전체 해제' }).tap();
  await expect(bar.getByRole('button', { name: '쿠지를 골라 주세요' })).toBeDisabled();
  await expect(page.locator('.kuji-board button.selected')).toHaveCount(0);
});
