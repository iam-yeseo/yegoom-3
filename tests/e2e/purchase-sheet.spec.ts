import { expect, test } from '@playwright/test';

// The "정말 살까요?" sheet is a <dialog class="kuji-modal">. Its frame used to be
// styled only in preview.css, which the shop never loads, so opening the shop
// first (with no kuji, claw or catchmind visit before it) showed the browser's
// bare dialog: a white box with a black border around the card.
test.use({ serviceWorkers: 'block' });

test('the lotto purchase sheet keeps its bottom-sheet frame when the shop is the first screen opened', async ({ page }) => {
  // A morning clock: after the 17:30 draw the shop first opens the day's
  // winning numbers over the number pad.
  await page.clock.setFixedTime(new Date('2026-12-14T01:00:00Z'));
  await page.goto('/#/preview/shop/lotto');
  await expect(page.getByRole('heading', { name: '데일리 로또', exact: true })).toBeVisible();
  for (const number of [2, 10, 12, 17, 23]) await page.getByRole('button', { name: `번호 ${number}`, exact: true }).click();
  await page.locator('.shop-buy-bar .shop-purchase-actions button').first().click();
  const sheet = page.getByRole('dialog', { name: '구매 확인', exact: true });
  await expect(sheet).toBeVisible();
  // The sheet slides up as it opens; measure once it has come to rest at the bottom.
  await expect.poll(() => sheet.evaluate(node => Math.round(innerHeight - node.getBoundingClientRect().bottom))).toBe(0);
  const frame = await sheet.evaluate(node => {
    const style = getComputedStyle(node), box = node.getBoundingClientRect();
    return { border: style.borderTopWidth, background: style.backgroundColor, padding: style.paddingTop, bottomGap: Math.round(innerHeight - box.bottom), width: Math.round(box.width) };
  });
  expect(frame).toMatchObject({ border: '0px', background: 'rgba(0, 0, 0, 0)', padding: '0px', bottomGap: 0 });
  // The sheet spans the screen (less a desktop scrollbar gutter), not a box sized to its content.
  expect(frame.width).toBeGreaterThan(await page.evaluate(() => innerWidth * 0.9));
});
