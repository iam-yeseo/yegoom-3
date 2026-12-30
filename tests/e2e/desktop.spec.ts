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
  // The newest five of every kind, not only what the toast would show.
  await expect(panel.locator('.notification-row')).toHaveCount(5);
  await expect(panel.locator('.notification-row').last()).toContainText('기상시간 맞히기');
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

test('PC 알림창은 종 아래에서 열리고 닫히며 메뉴 위치와 키보드 초점을 유지한다', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/#/preview');
  const bell = page.locator('.pc-bell > button'), panel = page.locator('.pc-alerts');
  await expect(bell).toBeVisible();
  const header = page.locator('.pc-header');
  const position = await header.boundingBox();
  const transitions = await panel.evaluateHandle(node => {
    const finished: string[] = [];
    node.addEventListener('transitionend', event => {
      if (event instanceof TransitionEvent && event.target === node && event.propertyName === 'transform') {
        finished.push(node.hasAttribute('inert') ? 'closed' : 'open');
      }
    });
    return finished;
  });
  await bell.click();
  await expect.poll(() => transitions.jsonValue()).toEqual(['open']);
  await expect(panel).toBeVisible();
  expect(await header.boundingBox()).toEqual(position);
  await button(page, '알림 닫기').focus();
  await page.keyboard.press('Escape');
  await expect.poll(() => transitions.jsonValue()).toEqual(['open', 'closed']);
  await expect(panel).toBeHidden();
  await expect(bell).toBeFocused();
  expect(await header.boundingBox()).toEqual(position);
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

test('PC 게임과 상점은 같은 메뉴 아래 게임판과 도구를 나란히 놓는다', async ({ page }) => {
  for (const [path, current, board, rail] of [
    ['game/wake', '게임', '.prediction-page .page-hero', '.prediction-page .game-panel:nth-child(2)'],
    ['shop/speetto', '상점', '.scratch-area', '.pc-game-actions'],
    ['shop/kuji', '상점', '.kuji-board', '.pc-game-actions'],
    ['shop/tag', '상점', '.tag-shop-hero', '.tag-shop-odds'],
    ['shop/tag/inventory', '상점', '.tag-inventory-preview', 'section[aria-label="모은 태그"]'],
    ['stock/YKHX', '게임', '.chart-card', '.stock-bar'],
  ]) {
    await page.goto('/#/preview/' + path);
    await expect(page.locator('.screen')).toHaveAttribute('data-route', '/preview/' + path);
    await expect(nav(page, current)).toHaveAttribute('aria-current', 'page');
    await expect(page.locator(board)).toBeVisible();
    await expect(page.locator(rail)).toBeVisible();
    for (const [width, height] of [[1440, 900], [1024, 640]]) {
      await page.setViewportSize({ width, height });
      const header = (await page.locator('.pc-header > div').boundingBox())!;
      const body = (await page.locator('.page-body').boundingBox())!;
      const left = (await page.locator(board).boundingBox())!, right = (await page.locator(rail).boundingBox())!;
      expect(body.width, path).toBeGreaterThan(880);
      expect(body.x, path).toBeCloseTo(header.x);
      expect(body.width, path).toBeCloseTo(header.width);
      expect(left.x + left.width, path).toBeLessThan(right.x);
      expect(right.x + right.width, path).toBeLessThanOrEqual(width);
      expect(body.y, path).toBeGreaterThanOrEqual(header.height);
    }
  }
  await nav(page, '홈').click();
  await expect(page.locator('.pc-home')).toBeVisible();
});

test('PC와 터치 화면에서 기본 메뉴를 막고 모바일 입력란은 편집할 수 있다', async ({ browser }) => {
  for (const touch of [false, true]) {
    const page = await browser.newPage({
      isMobile: touch, hasTouch: touch, serviceWorkers: 'block', reducedMotion: 'reduce',
      viewport: touch ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    });
    await page.route('**/api/**', route => route.abort());
    await page.goto('/#/preview/chat');
    const input = page.getByRole('textbox', { name: '메시지' });
    await expect(input).toBeVisible();
    const cancelled = await page.locator('.app-shell').evaluate(node =>
      !node.dispatchEvent(new MouseEvent('contextmenu', { button: 2, bubbles: true, cancelable: true })));
    expect(cancelled).toBe(true);
    if (touch) {
      await expect(page.locator('body')).toHaveCSS('user-select', 'none');
      await expect(input).toHaveCSS('user-select', 'text');
      await input.fill('메시지 작성 중');
      await expect(input).toHaveValue('메시지 작성 중');
    }
    await page.close();
  }
});
