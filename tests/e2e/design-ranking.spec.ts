import { expect, test } from '@playwright/test';

test.use({ serviceWorkers: 'block', reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });
test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', route => route.abort());
  await page.clock.setFixedTime(new Date('2026-12-24T00:20:00Z'));
});

test('PC 시상대는 아랫면이 평평하고 네 번째 참가자부터 목록에 보인다', async ({ page }) => {
  await page.goto('/#/preview/ranking');
  const panel = page.locator('.pc-standings');
  await expect(panel.locator('.podium-name')).toHaveText(['yeseo', 'siwon', 'min']);
  await expect(panel.locator('.podium-place[aria-current] .podium-name')).toHaveText('yeseo');
  await expect(panel.locator('.podium .pc-rank-label')).toHaveText('나');
  await expect(panel.locator('.place-row b')).toHaveText(['4']);
  await expect(panel.locator('.place-row strong')).toHaveText(['soeun']);
  await expect(page.locator('.daily-bars')).toBeInViewport({ ratio: 1 });
  for (const [width, height] of [[1440, 900], [1024, 540]]) {
    await page.setViewportSize({ width, height });
    const blocks = panel.locator('.podium-block');
    await expect(blocks).toHaveCount(3);
    expect(await blocks.evaluateAll(nodes => nodes.every(node => {
      const css = getComputedStyle(node);
      return css.borderBottomLeftRadius === '0px' && css.borderBottomRightRadius === '0px'
        && css.borderTopLeftRadius === '20px' && css.borderTopRightRadius === '20px';
    }))).toBe(true);
  }
  for (const period of ['일간', '월간', '주간']) {
    await panel.getByRole('tab', { name: period }).click();
    await expect(panel.locator('.podium-name')).toHaveCount(3);
    await expect(panel.locator('.place-row')).toHaveCount(1);
    await expect(panel.locator('[aria-current] .pc-rank-label')).toHaveText('나');
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.podium-block .podium-name')).toHaveCount(3);
  await expect(page.locator('.ranking-table .place-row strong')).toHaveText(['soeun']);
});

test('넓은 PC 게임 목록만 6열로 정렬하고 좁은 창과 홈의 5열을 유지한다', async ({ page }) => {
  await page.goto('/#/preview/games');
  const grid = page.locator('.pc-games .home-grid').first();
  await expect(grid).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const rows = () => grid.locator('.home-tile').evaluateAll(tiles => {
    const counts = new Map<number, number>();
    for (const tile of tiles) {
      const y = Math.round(tile.getBoundingClientRect().top);
      counts.set(y, (counts.get(y) ?? 0) + 1);
    }
    return [...counts.values()];
  });
  await expect.poll(rows).toEqual([6, 5]);
  const titles = grid.locator('strong');
  const order = await titles.allTextContents();
  await page.setViewportSize({ width: 1024, height: 540 });
  await expect.poll(rows).toEqual([5, 5, 1]);
  expect(await titles.allTextContents()).toEqual(order);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/#/preview');
  await expect(page.locator('.pc-home .home-grid').first()).toHaveCSS('grid-template-columns', /^(\S+ ){4}\S+$/);
});
