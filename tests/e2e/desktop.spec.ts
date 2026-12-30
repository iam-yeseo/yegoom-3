import { expect, test, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const nav = (page: Page, name: string) => page.getByRole('navigation', { name: '주요 메뉴' }).getByRole('button', { name, exact: true });

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-28T18:00:00+09:00'));
  await page.route('**/api/**', route => route.abort());
});

test('PC 홈과 5개 메뉴, 상점 호버, 알림 패널과 작은 화면 복귀', async ({ page }) => {
  const errors: Error[] = [];
  page.on('pageerror', error => errors.push(error));
  await page.goto('/#/preview');
  await expect(page.locator('.pc-home')).toBeVisible();
  await expect(nav(page, '홈')).toHaveAttribute('aria-current', 'page');
  const bell = page.locator('.pc-bell > button'), panel = page.getByRole('region', { name: '알림 미리보기' });
  for (const [width, height] of [[1440, 900], [1280, 850], [1024, 640]]) {
    await page.setViewportSize({ width, height });
    const left = (await page.locator('.pc-hero').boundingBox())!, side = (await page.locator('.pc-rail').boundingBox())!;
    expect(left.x + left.width).toBeLessThan(side.x);
    expect(left.y).toBeCloseTo(side.y);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await bell.click();
    await expect(panel).toBeVisible();
    await expect(page).toHaveURL(/#\/preview$/);
    expect((await panel.boundingBox())!.y).toBeGreaterThan((await bell.boundingBox())!.y);
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(bell).toBeFocused();
  }
  await bell.click();
  await page.locator('.pc-hero h1').click();
  await expect(panel).toBeHidden();
  await bell.click();
  await button(page, '알림 전체 보기').click();
  await expect(page.locator('.notifications')).toBeVisible();
  await nav(page, '랭킹').click();
  await expect(page.locator('.pc-standings')).toBeVisible();
  await nav(page, '상점').click();
  const row = page.locator('.pc-shelf .shop-item');
  await expect(row).toHaveCount(5);
  const bg = (i: number) => row.nth(i).evaluate(n => getComputedStyle(n).backgroundColor);
  const before = await bg(0);
  await row.first().hover();
  await expect.poll(() => bg(0)).not.toBe(before);
  await row.nth(1).hover();
  await expect.poll(() => bg(0)).toBe(before);
  await nav(page, '내 정보').click();
  await expect(page.locator('.profile-summary')).toBeVisible();
  await nav(page, '게임').click();
  await expect(page.locator('.pc-games')).toBeVisible();
  await nav(page, '홈').click();
  await button(page, '수다방').click();
  const message = page.getByRole('textbox', { name: '메시지' });
  await message.fill('같이 할 사람?');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(message).toHaveValue('같이 할 사람?');
  await expect(page.locator('.pc-header')).toHaveCount(0);
  await page.setViewportSize({ width: 1280, height: 850 });
  await expect(message).toHaveValue('같이 할 사람?');
  await nav(page, '홈').click();
  await expect(page.locator('.pc-home')).toBeVisible();
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.locator('.home .room')).toBeVisible();
  await expect(page.locator('.tabbar')).toBeVisible();
  expect(errors).toEqual([]);
});

test('예기요 · PC에서 카드 교환 순서가 주문서와 접수 뒤에도 유지된다', async ({ page }) => {
  await page.goto('/#/preview/games');
  await page.locator('.pc-snack-card button').click();
  const rows = page.locator('.snack-menu-row');
  const hand = page.locator('.snack-hand');
  for (const [i, number] of [5, 4, 3, 2].entries()) {
    await rows.nth(i).click();
    await hand.getByRole('button', { name: new RegExp('^' + number) }).click();
  }
  const numbers = rows.locator('.snack-number > span');
  await expect(numbers).toHaveText(['5','4','3','2','1']);
  await rows.first().click();
  await hand.getByRole('button', { name: /^3/ }).click();
  const swapped = ['3','4','5','2','1'];
  await expect(numbers).toHaveText(swapped);
  await button(page, '주문서 확인하기').click();
  await expect(numbers).toHaveText(swapped);
  await button(page, '주문하기 · 무료').click();
  await expect(button(page, '주문 수정')).toBeVisible();
  await expect(numbers).toHaveText(swapped);
  await button(page, '홈으로 돌아가기').click();
  await expect(page.locator('.pc-home')).toBeVisible();
});

test('PC에서 꾸미다 메뉴를 누르면 변경을 버리기 전에 확인한다', async ({ page }) => {
  await page.goto('/#/preview/myroom');
  await button(page, '꾸미기').click();
  await button(page, '방').click();
  await page.getByRole('region', { name: '방 꾸미기' }).getByRole('button', { name: '별밤' }).click();
  await nav(page, '게임').click();
  await expect(page.getByRole('alertdialog')).toContainText('바꾼 배치를 되돌릴까요?');
  await button(page, '계속 꾸미기').click();
  await expect(page.locator('.myroom[data-edit="true"]')).toBeVisible();
  await nav(page, '상점').click();
  await button(page, '되돌리기').click();
  await expect(page.locator('.pc-shelf')).toBeVisible();
});
