import { expect, test, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block', hasTouch: true, viewport: { width: 390, height: 844 } });
test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', route => route.abort());
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

async function start(page: Page, sport: RegExp) {
  await page.goto('/#/preview/olympics');
  await page.locator('.olympic-sports').getByRole('button', { name: sport }).tap();
  await page.getByRole('button', { name: '오전 경기 시작하기' }).tap();
  await expect(page.locator('.play-close')).toBeVisible();
}

test('Back and the close button ask before using up a sprint attempt', async ({ page }) => {
  await start(page, /100m/);
  const dialog = page.locator('.olympic-dialog');
  const canvas = await page.locator('.play-frame canvas').elementHandle();
  await page.locator('.play-close').tap();
  await expect(dialog).toContainText('지금 나가면 기록이 없어요');
  await dialog.getByRole('button', { name: '계속하기' }).tap();
  await page.goBack();
  await expect(dialog).toContainText('지금 나가면 기록이 없어요');
  await expect(page).toHaveURL(/#\/preview\/olympics\/sprint$/);
  await dialog.getByRole('button', { name: '계속하기' }).tap();
  await expect(dialog).toHaveCount(0);
  expect(await canvas!.evaluate(node => node.isConnected)).toBe(true);
  await page.goBack();
  await dialog.getByRole('button', { name: '나가기' }).tap();
  await expect(page.locator('.olympic-result-dialog')).toContainText('이번 경기는 기록이 없어요');
  await dialog.getByRole('button', { name: '확인' }).tap();
  await expect(page.locator('.olympic-mine')).toContainText('기록 없음');
  await expect(page.getByText(/100m 달리기 기록을 남겼어요/)).toHaveCount(0);
  await page.goBack();
  await expect(page.locator('.olympic-sports')).toBeVisible();
  await page.goForward();
  await expect(page.locator('.olympic-mine')).toContainText('기록 없음');
  await expect(page.locator('.play-frame')).toHaveCount(0);
});

test('a route change and Forward keep the same game open until a resumable exit is confirmed', async ({ page }) => {
  await start(page, /양궁/);
  const dialog = page.locator('.olympic-dialog');
  const box = (await page.locator('.play-frame canvas').boundingBox())!;
  const middle = box.x + box.width / 2;
  await page.mouse.move(middle, box.y + box.height * 265 / 560);
  await page.mouse.down();
  await page.mouse.move(middle, box.y + box.height * 401 / 560, { steps: 4 });
  await page.mouse.up();
  const arrows = page.locator('.archery-marks i[data-hit]');
  await expect(arrows).toHaveCount(1);
  const score = await arrows.innerText();
  await page.evaluate(() => { location.hash = '/preview/shop'; });
  await expect(dialog).toContainText('여기까지 저장했어요');
  await expect(page).toHaveURL(/#\/preview\/olympics\/archery$/);
  await dialog.getByRole('button', { name: '계속하기' }).tap();
  await page.goForward();
  await expect(dialog).toContainText('여기까지 저장했어요');
  // Back with the prompt open cancels it and never confirms on its own.
  await page.goBack();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.play-close')).toBeVisible();
  await page.goBack();
  await dialog.getByRole('button', { name: '나가기' }).tap();
  await expect(page.locator('.play-frame')).toHaveCount(0);
  await expect(page.locator('.set-lobby-card')).toContainText('오전 경기 진행 중');
  await page.getByRole('button', { name: /이어하기$/ }).tap();
  await expect(page.locator('.play-close')).toBeVisible();
  await expect(arrows).toHaveText([score]);
  await page.goBack();
  await expect(dialog).toContainText('여기까지 저장했어요');
  await dialog.getByRole('button', { name: '나가기' }).tap();
  await expect(page.locator('.play-frame')).toHaveCount(0);
  await page.goBack();
  await expect(page.locator('.olympic-sports')).toBeVisible();
});

test('without navigation indices cancelled swipes do not pile up history entries', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'navigation', { value: undefined }));
  await start(page, /양궁/);
  const dialog = page.locator('.olympic-dialog');
  for (let attempt = 0; attempt < 2; attempt++) {
    // Some phone gestures skip the extra same-URL entry.
    if (attempt) await page.evaluate(() => history.go(-2));
    else await page.goBack();
    await expect(dialog).toContainText('여기까지 저장했어요');
    await expect(page).toHaveURL(/#\/preview\/olympics\/archery$/);
    await dialog.getByRole('button', { name: '계속하기' }).tap();
  }
  await page.locator('.play-close').tap();
  await dialog.getByRole('button', { name: '나가기' }).tap();
  await expect(page.getByRole('button', { name: /이어하기$/ })).toBeVisible();
  await page.goBack();
  await expect(page.locator('.olympic-sports')).toBeVisible();
});
