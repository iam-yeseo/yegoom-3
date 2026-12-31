import { expect, test } from '@playwright/test';

test.use({ serviceWorkers: 'block', hasTouch: true });

test('golf separates aiming from swinging, cycles power and restores a saved shot', async ({ page }) => {
  test.setTimeout(60_000);
  await page.route('**/api/**', route => route.abort());
  await page.goto('/#/preview/olympics/golf');
  await page.getByRole('button', { name: '오전 경기 시작하기' }).click();
  const ready = page.locator('.is-golf[data-state="ready"]');
  await expect(ready).toBeVisible({ timeout: 20_000 });
  const stats = page.locator('.olympic-stats'), pin = page.locator('.golf-pin');
  await expect(page.locator('.golf-info')).toContainText('PAR 3');
  for (const name of ['드라이버', '우드', '아이언', '퍼터']) {
    const club = page.locator('.golf-clubs button').filter({ hasText: name });
    await club.tap();
    await expect(club).toHaveAttribute('aria-pressed', 'true');
  }
  const canvas = page.locator('.is-golf canvas');
  const box = (await canvas.boundingBox())!;
  const centre = box.x + box.width / 2;
  const heading = () => page.locator('.golf-map line').evaluate(line =>
    Math.atan2(Number(line.getAttribute('x2')) - Number(line.getAttribute('x1')), Number(line.getAttribute('y1')) - Number(line.getAttribute('y2'))));
  const original = await heading();
  await page.touchscreen.tap(box.x + box.width * .88, box.y + box.height * .54);
  await expect.poll(async () => Math.abs(await heading() - original)).toBeGreaterThan(.1);
  await pin.tap();
  await expect.poll(heading).toBeCloseTo(original, 2);
  await page.getByRole('button', { name: '가까이' }).tap();
  await expect(page.locator('.golf-map')).toBeVisible();
  const pinX = () => pin.evaluate(el => { const rect = el.getBoundingClientRect(); return rect.x + rect.width / 2; });
  await page.mouse.move(centre, box.y + box.height * .62);
  await page.mouse.down();
  await page.mouse.move(centre + box.width * .23, box.y + box.height * .62, { steps: 4 });
  await page.mouse.up();
  await expect.poll(pinX).toBeLessThan(centre - 10);
  await expect(stats).toContainText('합계 0타');
  await pin.tap();
  await expect.poll(pinX).toBeCloseTo(centre, 0);

  const gauge = page.locator('.golf-gauge b').first();
  await expect(gauge).toHaveText(/^(?:[89]\d|100)%$/, { timeout: 8_000 });
  await expect(gauge).toHaveText(/^\d{1,2}%$/);
  await expect(gauge).toHaveText(/^(?:[1-3]?\d)%$/, { timeout: 8_000 });
  const swing = page.getByRole('button', { name: '스윙' });
  await swing.tap();
  await expect(swing).toBeDisabled();
  await expect(ready).toBeVisible({ timeout: 10_000 });
  await expect(stats).toContainText('합계 1타');
  const next = await pin.innerText();
  await page.locator('.play-close').tap();
  await expect(page.locator('.olympic-dialog')).toContainText('여기까지 저장했어요');
  await page.locator('.olympic-dialog').getByRole('button', { name: '나가기' }).click();
  await page.getByRole('button', { name: /이어하기$/ }).click();
  await expect(ready).toBeVisible({ timeout: 15_000 });
  await expect(stats).toContainText('합계 1타');
  await expect(pin).toHaveText(next);
});

test('golf shows the downhill grade after a bouncing approach, then switches back to wind for an iron', async ({ page }) => {
  test.setTimeout(45_000);
  const now = new Date('2027-01-06T01:24:00Z');
  await page.clock.install({ time: now });
  await page.route('**/api/**', route => route.abort());
  await page.goto('/#/preview/olympics/golf');
  const play = page.getByRole('button', { name: '오전 경기 시작하기' });
  await expect(play).toBeVisible();
  await page.clock.pauseAt(new Date(+now + 30_000));
  await play.dispatchEvent('click');
  const ready = page.locator('.is-golf[data-state="ready"]');
  await expect(ready).toBeVisible({ timeout: 15_000 });
  // The preview starts on 구름섬. Advance the live gauge to a 76% wood shot.
  await page.clock.fastForward(40);
  for (let i = 0; i < 11; i++) await page.clock.fastForward(96);
  await expect(page.locator('.golf-gauge b').first()).toHaveText('76%');
  await page.locator('.golf-swing').dispatchEvent('click');
  await page.clock.resume();
  await expect(page.locator('.golf-pin[data-putting]')).toBeVisible({ timeout: 12_000 });
  await expect(page.locator('.golf-grade')).toContainText('2.0%');
  await expect(page.locator('.golf-hint')).toContainText('내리막');
  await expect(page.locator('.golf-gauge')).toContainText('평지 기준');
  await page.getByRole('button', { name: /아이언/ }).tap();
  await expect(page.locator('.golf-wind')).toContainText('m/s');
  await expect(page.locator('.golf-grade')).toHaveCount(0);
  await page.getByRole('button', { name: /퍼터/ }).tap();
  await expect(page.locator('.golf-grade')).toContainText('2.0%');
});
