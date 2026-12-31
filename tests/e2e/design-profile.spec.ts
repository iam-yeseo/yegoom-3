import { expect, test } from '@playwright/test';
import { NOTICES } from '../../shared/notices';
import { openEditor } from './profile-steps';

test.use({ serviceWorkers: 'block', reducedMotion: 'reduce' });
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-31T00:20:00Z'));
  await page.route('**/api/**', route => route.fulfill({
    status: 401, json: { error: { code: 'UNAUTHORIZED', message: '로그인이 필요해요.' } },
  }));
});

test('PC 전환 후에도 닉네임 입력란과 저장 버튼이 같은 행에 온전히 보인다', async ({ page }) => {
  await page.setViewportSize({ width: 1023, height: 540 });
  await page.goto('/#/preview/profile');
  const editor = await openEditor(page);
  const input = editor.getByLabel('닉네임', { exact: true });
  await input.fill('가나다라마바사아자차');
  for (const [width, height] of [[1023, 540], [1024, 540], [1366, 768]]) {
    await page.setViewportSize({ width, height });
    await expect(page.locator('.pc-header')).toHaveCount(width < 1024 ? 0 : 1);
    await expect(input).toHaveValue('가나다라마바사아자차');
    await page.evaluate(() => document.fonts.ready);
    expect((await input.boundingBox())!.width).toBeGreaterThanOrEqual(240);
    expect(await input.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
    expect(await editor.locator('.profile-nickname-row').evaluate(row => row.scrollWidth <= row.clientWidth)).toBe(true);
  }
});

test('PC와 휴대폰에서 활동 통계가 프로필 안에 한 번만 나온다', async ({ page }) => {
  await page.goto('/#/preview/profile');
  for (const [width, height] of [[1440, 900], [1024, 540], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await expect(page.locator('.profile .stats')).toHaveCount(1);
    const summary = page.locator('.profile-summary');
    await expect(summary.locator('.stats button')).toHaveCount(3);
    await expect(summary.locator('.stats')).toBeInViewport({ ratio: 1 });
    await expect(summary.locator('.gold')).toHaveCount(0);
    expect(await summary.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
  }
});

test('캐릭터 칸 설명을 한 줄씩 확보하고 선택한 캐릭터의 기존 소유자 이름도 유지한다', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/preview/profile');
  const grid = page.locator('.character-grid');
  const selected = grid.locator('button[aria-pressed="true"]');
  await expect(selected).toContainText('사용 중');
  await page.evaluate(() => document.fonts.ready);
  const [first, second, third] = await grid.locator('.face').evaluateAll(nodes =>
    [0, 4, 8].map(index => nodes[index]!.getBoundingClientRect().top));
  expect(Math.abs(second - first - (third - second))).toBeLessThan(1);
  const owned = grid.locator('button:has(.owner)').first();
  const name = await owned.locator('.owner').innerText();
  await owned.click();
  await expect(selected.locator('.owner')).toHaveText(name);
  await expect(selected).toContainText('사용 중');
  await expect(grid.getByText('사용 중')).toHaveCount(1);
});

test('로그인 로고는 한 번만 나오고 짧은 창에서는 소개 문구를 접는다', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/#/login');
  await expect(page.locator('.login-hero .wordmark')).toBeVisible();
  await expect(page.locator('.wordmark:visible')).toHaveCount(1);
  await expect(page.locator('.login-intro')).toBeVisible();
  await page.setViewportSize({ width: 1366, height: 520 });
  await expect(page.locator('.login-intro')).toBeHidden();
  await page.goto('/#/preview/shop');
  await expect(page.locator('.desktop-brand')).toBeVisible();
});

test('맨 위 공지의 세로 그림만 본문 옆에 전체가 표시된다', async ({ page }) => {
  await page.goto('/#/preview/notifications/notices');
  const head = page.locator('.notice-post.top .notice-head');
  const picture = head.locator('.notice-picture');
  const portrait = NOTICES[0]!.imageLayout === 'portrait';
  for (const [width, height] of [[1366, 768], [390, 844], [320, 568]]) {
    await page.setViewportSize({ width, height });
    await expect(picture).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const image = (await picture.boundingBox())!;
    const copy = (await head.locator('.notice-line').boundingBox())!;
    if (portrait) {
      await expect(picture).toHaveCSS('object-fit', 'contain');
      expect(image.x + image.width).toBeLessThanOrEqual(copy.x);
      if (width >= 1024) expect(image).toMatchObject({ width: 116, height: 144 });
    } else {
      expect(image.y + image.height).toBeLessThanOrEqual(copy.y + 1);
    }
    expect(await head.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
  }
});
