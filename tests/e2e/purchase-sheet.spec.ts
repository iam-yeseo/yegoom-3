import { expect, test } from '@playwright/test';

// The "정말 살까요?" window is a <dialog class="kuji-modal">. Its frame used to be
// styled only in a stylesheet the shop never loaded, so opening the shop
// first (with no kuji, claw or catchmind visit before it) showed the browser's
// bare dialog: a white box with a black border around the card.
test.use({ serviceWorkers: 'block' });

test('the lotto purchase window keeps its frame when the shop is the first screen opened', async ({ page }) => {
  // A morning clock: after the 17:30 draw the shop first opens the day's
  // winning numbers over the number pad.
  await page.clock.setFixedTime(new Date('2026-12-14T01:00:00Z'));
  await page.goto('/#/preview/shop/lotto');
  await expect(page.getByRole('heading', { name: '데일리 로또', exact: true })).toBeVisible();
  for (const number of [2, 10, 12, 17, 23]) await page.getByRole('button', { name: `번호 ${number}`, exact: true }).click();
  await page.locator('.bottom-bar .bottom-bar-actions button').first().click();
  const sheet = page.getByRole('dialog', { name: '구매 확인', exact: true });
  await expect(sheet).toBeVisible();
  // It pops up in the middle of the screen; measure once it has come to rest.
  await sheet.evaluate(node => Promise.all(node.getAnimations().map(animation => animation.finished)));
  const frame = await sheet.evaluate(node => {
    const style = getComputedStyle(node), box = node.getBoundingClientRect();
    return { border: style.borderTopWidth, background: style.backgroundColor, padding: style.paddingTop, radius: style.borderTopLeftRadius, offCentre: Math.round(Math.abs(innerHeight - box.bottom - box.top)), width: Math.round(box.width) };
  });
  expect(frame).toMatchObject({ border: '0px', background: 'rgb(255, 249, 238)', padding: '0px', radius: '26px' });
  expect(frame.offCentre).toBeLessThanOrEqual(1);
  // As wide as every other window of the app, not a box sized to its content.
  expect(frame.width).toBe(Math.min(400, (await page.locator('.app-shell').boundingBox())!.width - 32));
});
