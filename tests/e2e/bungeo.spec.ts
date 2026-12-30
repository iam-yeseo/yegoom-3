import { expect, test } from '@playwright/test';

test.use({ serviceWorkers: 'block', reducedMotion: 'reduce' });

test('prepare, flip once, reopen an interrupted counter and record a simulated sale', async ({page}) => {
  await page.clock.install({ time:new Date('2026-12-14T03:17:00Z') });
  await page.goto('/#/preview/play/bungeo');
  const find = (name: string) => page.getByRole('button', {name, exact:true});
  await find('이름 짓기').click();
  await page.getByRole('textbox').fill('따끈한붕어빵');
  await find('이름 저장').click();
  await expect(page.locator('.cover-head h2')).toHaveText('따끈한붕어빵');
  await page.locator('.bgl-shift .primary-button').click();
  const orders = page.locator('.bun-order');
  await expect(orders).toHaveCount(6);
  await expect(page.locator('.bun-cell')).toHaveCount(6);
  await expect(page.locator('.bun-tastes button')).toHaveCount(10);
  await orders.first().click();
  await expect(page.locator('.bun-phase')).toHaveText('앞면');
  await page.clock.fastForward(15_500);
  await expect(page.locator('.bun-phase')).toHaveText('뒤집기');
  await page.locator('.bun-cell').first().click();
  await find('나가기').click();
  await expect(find('영업 이어하기')).toBeEnabled();
  await page.clock.fastForward('02:00');
  await page.reload();
  await expect(find('이름 짓기')).toHaveCount(0);
  await find('영업 이어하기').click();
  await expect(page.locator('.bun-phase')).toHaveText('뒷면');
  await page.clock.fastForward(15_500);
  await expect(orders.first()).toContainText('전달!');
  await page.locator('.bun-cell').first().click();
  await page.locator('.bun-shelf button').first().click();
  await expect(page.locator('.bun-hud')).toContainText('판매 1개');
  await find('슈크림 소').click();
  await page.locator('.bun-cell').first().click();
  await page.clock.fastForward(19_000);
  await expect(page.locator('.bun-phase')).toContainText('타요!');
  await page.clock.fastForward('05:00');
  const report = page.getByRole('dialog', { name:'영업 정산서' });
  await expect(report).toContainText('붕어빵 1마리 판매');
  await expect(report).toContainText('실제 골드·점수 보상 없음');
  await report.getByRole('button', { name:'확인' }).click();
  await expect(page.getByRole('region', { name: '내 붕어빵 가게' })).toContainText('1마리 판매');
  await expect(page.locator('.bgl-shift .primary-button')).toBeDisabled();
  await expect(page.locator('.bgl-shift .primary-button')).toContainText('다음 손님');
});

for (const [width, height] of [[320, 640], [390, 844], [1024, 640], [1280, 850], [1440, 900]] as const) {
  test(`a pan pressed without a filling says so in the play view at ${width}x${height}, and nothing is left for the lobby`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.clock.install({ time: new Date('2026-12-14T03:17:00Z') });
    await page.goto('/#/preview/play/bungeo');
    if (width >= 1024) {
      const shop = (await page.locator('.bgl-body .cover-card').boundingBox())!;
      const start = page.locator('.bgl-shift .primary-button');
      await expect(start).toBeInViewport({ ratio: 1 });
      expect((await start.boundingBox())!.x).toBeGreaterThan(shop.x + shop.width);
    }
    await page.locator('.bgl-shift .primary-button').click();
    const guidance = page.locator('.bun-guidance'), tastes = page.locator('.bun-tastes');
    await expect(tastes.locator('button')).toHaveCount(10);
    if (width >= 1024) {
      const pans = (await page.locator('.bun-iron').boundingBox())!;
      await expect(tastes).toBeInViewport({ ratio: 1 });
      expect((await tastes.boundingBox())!.x).toBeGreaterThan(pans.x + pans.width);
    }
    await page.locator('.bun-cell').first().click();
    await expect(page.getByRole('status').filter({ hasText: '아래에서 소를 골라 주세요.' })).toHaveCount(1);
    await expect(guidance).toBeInViewport({ ratio: 1 });
    expect(await guidance.evaluate(node => { const { left, top, width, height } = node.getBoundingClientRect(); return node.contains(document.elementFromPoint(left + width / 2, top + height / 2 + 2)); })).toBe(true);
    await expect(tastes).toHaveAttribute('data-call', 'true');
    await expect(page.locator('.fx-toast')).toHaveCount(0);
    // It passes on its own, or as soon as a filling is chosen.
    await page.clock.fastForward(2_500);
    await expect(guidance).not.toContainText('소를 골라 주세요');
    await page.locator('.bun-cell').first().click();
    await tastes.locator('button').first().click();
    await expect(tastes).toHaveAttribute('data-call', 'false');
    await tastes.locator('button').first().click();
    await page.locator('.bun-cell').first().click();
    await expect(guidance).toContainText('소를 골라 주세요');
    await page.getByRole('button', { name: '나가기', exact: true }).click();
    await expect(page.locator('.bgl-shift')).toBeVisible();
    await page.clock.fastForward(1_000);
    await expect(page.getByText('소를 골라 주세요')).toHaveCount(0);
  });
}
