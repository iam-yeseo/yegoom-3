import { expect, test, type Locator } from '@playwright/test';

test.use({ serviceWorkers: 'block', reducedMotion: 'reduce' });
test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', route => route.abort());
  await page.clock.setFixedTime(new Date('2026-12-24T00:20:00Z'));
});

async function rect(locator: Locator) {
  await expect(locator).toBeVisible();
  return locator.evaluate(async node => {
    await document.fonts.ready;
    const { top, bottom, left, right } = node.getBoundingClientRect();
    return { top, bottom, left, right };
  });
}

test('상점은 모바일에서 가격까지 보이는 상품을 늘리고 PC에서 잔액 대신 무료권을 요약한다', async ({ page }) => {
  await page.goto('/#/preview/shop');
  const items = page.locator('.shop-item');
  await expect(items).toHaveCount(5);
  await expect(items.last()).toContainText('1장 500G');
  for (const [width, height, visible] of [[320, 568, 3], [390, 844, 5]]) {
    await page.setViewportSize({ width, height });
    const menu = await rect(page.locator('.tabbar'));
    expect((await rect(items.nth(visible - 1))).bottom).toBeLessThanOrEqual(menu.top);
    expect(await items.evaluateAll(rows => rows.every(row => row.scrollWidth <= row.clientWidth))).toBe(true);
    await expect(page.locator('.tab-header .gold')).toBeVisible();
  }
  await page.setViewportSize({ width: 1280, height: 640 });
  await expect(page.locator('.pc-header .room-gold')).toBeVisible();
  await expect(page.locator('.pc-shelf .gold')).toHaveCount(0);
  const summary = page.locator('.shop-free');
  await expect(summary).toContainText('오늘 무료 이용권 12장');
  await expect(summary).toContainText('자정');
  expect((await rect(summary)).bottom).toBeLessThanOrEqual((await rect(items.first())).top);
});

for (const [kind, board, lower] of [['slot', '.slot-machine', '.slot-history'], ['tag', '.tag-shop-hero', '.tag-shop-odds']]) {
  test(`${kind} 구매 버튼이 짧은 PC 창의 오른쪽 첫 카드에 있고 모바일에서는 하단에 고정된다`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 640 });
    await page.goto('/#/preview/shop/' + kind);
    const bar = page.locator('.bottom-bar');
    await expect(bar.locator('.primary-button')).toBeEnabled();
    for (const [width, height] of [[1280, 640], [1024, 540]]) {
      await page.setViewportSize({ width, height });
      const bounds = await rect(bar);
      expect(bounds.left).toBeGreaterThan((await rect(page.locator(board))).right);
      expect(bounds.bottom).toBeLessThan(height);
      expect(bounds.bottom).toBeLessThan((await rect(page.locator(lower))).top);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    // The mobile bar is mounted in a portal after the media query changes.
    await expect(bar).not.toHaveClass(/pc-game-actions/);
    await expect(bar).toHaveCSS('position', 'fixed');
    await expect.poll(async () => (await rect(bar)).bottom).toBeCloseTo(844, 0);
  });
}

test('실제 별명을 달기 전후로 예시와 현재 착용 표시가 달라진다', async ({ page }) => {
  await page.goto('/#/preview/shop/tag');
  await expect(page.locator('.tag-shop-hero')).toContainText('착용 예시');
  await page.getByRole('button', { name: /^뽑기 · 뽑기권 1장/ }).click();
  await page.getByRole('dialog', { name: '구매 확인' }).getByRole('button', { name: '뽑기', exact: true }).click();
  const result = page.getByRole('dialog', { name: '새 별명 태그를 뽑았어요' });
  const tag = await result.locator('.nick-tag').innerText();
  await result.getByRole('button', { name: '지금 달기' }).click();
  await result.getByRole('button', { name: '닫기', exact: true }).click();
  await expect(page.locator('.tag-shop-hero')).toContainText('지금 내 이름');
  await expect(page.locator('.tag-shop-hero .nick-tag')).toHaveText(tag);
});

test.describe('작은 휴대전화 쿠지', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 320, height: 568 } });
  test('시작할 때와 두 장 고른 뒤에도 10줄과 단가가 보인다', async ({ page }) => {
    await page.addInitScript(() => { Math.random = () => 0.99999; });
    await page.goto('/#/preview/shop/kuji');
    const cells = page.locator('.kuji-board button');
    await expect(cells).toHaveCount(100);
    await expect(page.locator('.kuji-view')).toContainText('63/100장 남음');
    const last = await rect(cells.last());
    expect(last.bottom).toBeLessThan((await rect(page.locator('.kuji-actions'))).top);
    await cells.nth(98).tap();
    await cells.last().tap();
    await expect(page.locator('.kuji-view strong')).toHaveText('한 장 500G');
    await expect(page.locator('.kuji-view strong')).toBeVisible();
    await expect(page.getByRole('button', { name: '2장 뽑기 · 1,000G' })).toBeEnabled();
    expect(await rect(cells.last())).toEqual(last);
    expect(last.bottom).toBeLessThan((await rect(page.locator('.kuji-actions'))).top);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator('.kuji-page .page-hero-art')).toBeVisible();
    await expect(page.locator('.kuji-board button.selected')).toHaveCount(2);
  });
});
