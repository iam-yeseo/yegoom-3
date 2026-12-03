import { expect, test, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } });

const scene = (page: Page) => page.locator('.prediction-page .game-motion');
async function expectScene(page: Page, name: string) {
  const [action] = name.split('-');
  const background = new URL(`/art/predictions/${action}.svg`, page.url()).href;
  await expect(page.locator('.prediction-backdrop')).toHaveCSS('background-image', `url("${background}")`);
  const poster = scene(page).locator('img');
  await expect(poster).toHaveAttribute('src', `/motions/stills/daily-${name}.svg`);
  await expect.poll(() => poster.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
}

async function chooseViewerMascot(page: Page) {
  await page.goto('/#/preview/profile');
  const picker = page.getByRole('region', { name: '대표 캐릭터', exact: true });
  const puppy = picker.getByRole('button', { name: '졸린 강아지', exact: true });
  await puppy.click();
  await expect(puppy).toHaveAttribute('aria-pressed', 'true');
  await expect(picker).toHaveAttribute('aria-busy', 'false');
}

test('each prediction shows its author, including after the viewer selects a different mascot', async ({ page }) => {
  // Thursday at 09:12 KST. Yeseo views Min's wake and Siwon's off-work rounds, and authors luck.
  await page.clock.setFixedTime(new Date('2026-12-03T00:12:00Z'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await chooseViewerMascot(page);
  await page.goto('/#/preview/game/wake');
  await expectScene(page, 'sleep-bear');
  await page.goto('/#/preview/game/offwork');
  await expectScene(page, 'commute-cat');
  await page.goto('/#/preview/game/luck');
  await expectScene(page, 'sleep-puppy');

  const evidence = await page.screenshot({ clip: { x: 0, y: 0, width: 128, height: 128 } });
  await page.getByRole('spinbutton', { name: /^정답 점수/ }).fill('77');
  await page.getByLabel('함께 볼 힌트').fill('오늘의 커피');
  await page.locator('.luck-photo-picker input[type="file"]').setInputFiles({
    name: 'today.png', mimeType: 'image/png', buffer: evidence,
  });
  await page.getByRole('button', { name: '정답 저장', exact: true }).click();
  await expectScene(page, 'coffee-puppy');
  await expect(scene(page).locator('svg')).toHaveCount(0);

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await scene(page).scrollIntoViewIfNeeded();
  await expect(scene(page).locator('svg path').first()).toBeAttached();
  await page.getByRole('button', { name: '지금 공개', exact: true }).click();
  await expect(page.locator('.answer-number')).toHaveText('77점');
  await expectScene(page, 'clover-puppy');
  await scene(page).scrollIntoViewIfNeeded();
  await expect(scene(page).locator('svg path').first()).toBeAttached();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(scene(page).locator('svg')).toHaveCount(0);
  await expect(scene(page).locator('img')).toHaveCSS('opacity', '1');
});

test('on a rest day all three hosts sleep and reduced motion uses the matching still', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-05T00:12:00Z'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await chooseViewerMascot(page);
  for (const [id, mascot] of [['wake', 'bear'], ['offwork', 'cat'], ['luck', 'puppy']]) {
    await page.goto(`/#/preview/game/${id}`);
    await expectScene(page, `sleep-${mascot}`);
    await expect(scene(page).locator('svg')).toHaveCount(0);
  }
});
