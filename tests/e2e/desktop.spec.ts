import { expect, test, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const nav = (page: Page, name: string) => page.getByRole('navigation', { name: '주요 메뉴' }).getByRole('button', { name, exact: true });

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-28T18:00:00+09:00'));
  await page.route('**/api/**', route => route.abort());
});

test('첫 로딩부터 PC 홈과 같은 헤더와 두 열을 쓰고 작은 창에서는 모바일 표시를 유지한다', async ({ page }) => {
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/bootstrap', async route => { await pending; await route.abort(); });
  const layout = () => page.locator('.pc-header, .pc-hero, .pc-rail, .pc-stack > .home-section').evaluateAll(nodes =>
    nodes.map(node => { const { x, y, width, height } = node.getBoundingClientRect(); return [x, y, width, height]; }));
  try {
    await page.goto('/');
    await expect(page.getByRole('status', { name: '불러오는 중' })).toBeVisible();
    await expect(page.locator('.pc-loading .home-tile')).toHaveCount(15);
    await expect(page.locator('.desktop-brand, .skeleton-page')).toHaveCount(0);
    const boot = await layout();
    expect(boot).toHaveLength(5);
    for (const [width, height] of [[1024, 540], [1024, 539], [390, 844], [1440, 900]]) {
      await page.setViewportSize({ width, height });
      const desktop = width >= 1024 && height >= 540;
      await expect(page.locator('.pc-loading')).toHaveCount(desktop ? 1 : 0);
      await expect(page.locator('.skeleton-page')).toHaveCount(desktop ? 0 : 1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
    await page.goto('/#/preview');
    await expect(page.locator('.pc-home')).toBeVisible();
    await expect(nav(page, '홈')).toBeVisible();
    expect(await layout()).toEqual(boot);
  } finally { release(); }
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
  await expect(panel.locator('.notification-row').last()).toContainText('기상 시간 맞히기');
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

test('PC와 터치 화면에서 기본 메뉴를 막되 글 쓰는 칸에서는 열리고, 모바일 입력란은 편집할 수 있다', async ({ browser }) => {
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
    // Where the player types, the browser's own menu stays: it holds paste, spelling and the IME's choices.
    expect(await input.evaluate(node => node.dispatchEvent(new MouseEvent('contextmenu', { button: 2, bubbles: true, cancelable: true })))).toBe(true);
    if (touch) {
      await expect(page.locator('body')).toHaveCSS('user-select', 'none');
      await expect(input).toHaveCSS('user-select', 'text');
      await input.fill('메시지 작성 중');
      await expect(input).toHaveValue('메시지 작성 중');
    }
    await page.close();
  }
});

test('PC 화면은 가로 1024px, 세로 540px부터 열리고 그보다 작은 창은 모바일 화면으로 남는다', async ({ page }) => {
  await page.goto('/#/preview');
  for (const [width, height, pc] of [[1280, 552, true], [1366, 600, true], [1024, 540, true], [1280, 539, false], [1023, 700, false]] as const) {
    await page.setViewportSize({ width, height });
    await expect(page.locator('.pc-header'), `${width} × ${height}`).toHaveCount(pc ? 1 : 0);
    await expect(page.locator('.tabbar'), `${width} × ${height}`).toBeVisible({ visible: !pc });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${width} × ${height}`).toBeLessThanOrEqual(0);
  }
  // In a laptop's short window the last card can be scrolled to: with the page, or beside 수다방, which stays put.
  await page.setViewportSize({ width: 1280, height: 552 });
  for (const path of ['', '/chat', '/ranking', '/games/achievements']) {
    await page.goto('/#/preview' + path);
    await expect(page.locator('.pc-shell .screen')).toHaveAttribute('data-route', '/preview' + path);
    // The page before stays for a moment while the next one comes in.
    await expect(async () => {
      const last = page.locator('.pc-shell .card').last();
      await last.evaluate(node => node.scrollIntoView({ block: 'end', behavior: 'instant' }));
      await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
      // A card may be taller than the window (도전과제의 모아 보기): its end is what has to be reached.
      const end = await last.evaluate(node => ({ bottom: node.getBoundingClientRect().bottom, window: innerHeight }));
      expect(end.bottom, path).toBeGreaterThan(end.window / 2);
      expect(end.bottom, path).toBeLessThanOrEqual(end.window + 1);
    }).toPass({ timeout: 5000 });
  }
});

test('출석 체크와 도전과제는 PC 메뉴 아래에서 메뉴와 같은 폭으로 두 단에 선다', async ({ page }) => {
  for (const [path, body, left, right] of [
    ['attendance', '.page-body', '.streak-card', '.calendar'],
    ['games/achievements', '.games-tab', '.achievement-summary', '.achievements > .home-section:last-of-type'],
  ]) {
    await page.goto('/#/preview/' + path);
    await expect(page.locator('.pc-shell ' + left)).toBeVisible();
    for (const [width, height] of [[1440, 900], [1024, 540]]) {
      await page.setViewportSize({ width, height });
      const header = (await page.locator('.pc-header > div').boundingBox())!, box = (await page.locator(body).boundingBox())!;
      const first = (await page.locator(left).boundingBox())!, second = (await page.locator(right).boundingBox())!;
      expect(box.x, path).toBeCloseTo(header.x);
      expect(box.width, path).toBeCloseTo(header.width);
      expect(first.x, path).toBeCloseTo(header.x);
      expect(first.x + first.width, path).toBeLessThan(second.x);
      expect(second.x + second.width, path).toBeCloseTo(header.x + header.width);
    }
  }
  // The mobile switch between 게임 and 도전과제 is kept: the menu has one 게임 for both.
  await button(page, '게임').click();
  await expect(page.locator('.pc-games')).toBeVisible();
  await nav(page, '홈').click();
  await page.locator('.pc-rail .todo-open', { hasText: '출석체크' }).click();
  await expect(page.locator('.screen')).toHaveAttribute('data-route', '/preview/attendance');
  for (const name of ['홈', '게임']) await expect(nav(page, name)).not.toHaveAttribute('aria-current');
  const claim = page.locator('.pc-game-actions .primary-button');
  await expect(claim).toBeInViewport({ ratio: 1 });
  expect((await claim.boundingBox())!.height).toBe(56);
  await button(page, '뒤로 가기').click();
  await expect(page.locator('.pc-home')).toBeVisible();
});

test('PC 메뉴는 가리킨 탭과 열린 탭을 다르게 보이고, 종은 펼침 상태만 알린다', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/#/preview');
  const colour = (name: string) => nav(page, name).evaluate(node => getComputedStyle(node).backgroundColor);
  const current = await colour('홈'), idle = await colour('랭킹');
  await nav(page, '랭킹').hover();
  await expect.poll(() => colour('랭킹')).not.toBe(idle);
  expect(await colour('랭킹')).not.toBe(current);
  expect(await nav(page, '랭킹').evaluate(node => getComputedStyle(node).color)).not.toBe(await nav(page, '홈').evaluate(node => getComputedStyle(node).color));

  const bell = page.locator('.pc-bell > button'), shade = () => bell.evaluate(node => getComputedStyle(node).backgroundColor);
  await expect(bell).toHaveAttribute('aria-expanded', 'false');
  await expect(bell).toHaveAttribute('aria-controls', 'pc-alerts');
  await expect(bell).not.toHaveAttribute('aria-pressed');
  await page.locator('.pc-hero h1').hover();
  const closed = await shade();
  await bell.click();
  await expect(bell).toHaveAttribute('aria-expanded', 'true');
  await expect(bell).not.toHaveAttribute('aria-pressed');
  await page.locator('.pc-alerts h2').hover();
  await expect.poll(shade).toBe(current);
  expect(closed).not.toBe(current);
});

test('PC의 작은 버튼도 44px 안에서 눌리고, 큰 버튼은 56px이다', async ({ page }) => {
  /** How tall the strip is in which a pointer over the middle of the control reaches it. */
  const reach = (selector: string) => page.locator(selector).first().evaluate(node => {
    node.scrollIntoView({ block: 'center', behavior: 'instant' });
    const { left, width, top, bottom } = node.getBoundingClientRect(), x = left + width / 2;
    const hit = (y: number) => document.elementFromPoint(x, y)?.closest('button') === node;
    let from = top, to = bottom;
    while (to - from < 44 && hit(from - 1)) from--;
    while (to - from < 44 && hit(to)) to++;
    return Math.round(to - from);
  });
  const height = async (selector: string) => Math.round((await page.locator(selector).first().boundingBox())!.height);
  await page.setViewportSize({ width: 1024, height: 640 });
  await page.goto('/#/preview');
  await expect(page.locator('.pc-home')).toBeVisible();
  for (const selector of ['.pc-more', '.pc-score button', '.pc-rail .todo-card .home-expand'])
    expect(await reach(selector), selector).toBeGreaterThanOrEqual(44);
  expect(await height('.pc-doors .primary-button')).toBe(56);
  await page.locator('.pc-bell > button').click();
  expect(await reach('.pc-line button')).toBeGreaterThanOrEqual(44);
  await page.keyboard.press('Escape');

  await nav(page, '랭킹').click();
  await expect(page.locator('.pc-standings')).toBeVisible();
  expect(await reach('.pc-period .segmented button')).toBeGreaterThanOrEqual(44);
  expect(await height('.pc-my-standing .primary-button')).toBe(56);

  await page.goto('/#/preview/chat');
  await page.locator('.chat-line').last().hover();
  for (const name of ['반응 남기기', '답장하기']) {
    const tool = page.locator('.chat-line').last().getByRole('button', { name, exact: true });
    await expect(tool).toBeVisible();
    const box = (await tool.boundingBox())!, middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    expect(box.width, name).toBeGreaterThanOrEqual(44);
    for (const y of [middle.y - 21, middle.y + 21])
      expect(await tool.evaluate((node, [x, y]) => document.elementFromPoint(x, y)?.closest('button') === node, [middle.x, y]), name).toBe(true);
  }

  await page.goto('/#/preview/myroom');
  await expect(page.locator('.mr-desk .mr-chat')).toBeVisible();
  expect(await reach('.mr-desk .mr-chat')).toBeGreaterThanOrEqual(44);

  // A ticket and half of the gap on each side of it.
  await page.goto('/#/preview/shop/kuji');
  const ticket = page.locator('.kuji-board button:enabled').first();
  await ticket.scrollIntoViewIfNeeded();
  const box = (await ticket.boundingBox())!;
  for (const [dx, dy] of [[0, -21.5], [0, 21.5], [-21.5, 0], [21.5, 0]])
    expect(await ticket.evaluate((node, [x, y]) => document.elementFromPoint(x, y) === node, [box.x + box.width / 2 + dx, box.y + box.height / 2 + dy])).toBe(true);
});

test('PC 홈의 수다방 미리보기는 이름을 자르지 않고, 점수 막대는 폭을 바꾸지 않고 채운다', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 640 });
  await page.goto('/#/preview');
  const row = page.locator('.pc-messages > span').first(), name = row.locator('strong'), text = row.locator('span').last();
  await expect(name).toBeVisible();
  await name.evaluate(node => { node.textContent = '이름이아주아주길어도끝까지보이는친구'; });
  await text.evaluate(node => { node.textContent = '오늘 저녁에 다 같이 야추 한 판 하고 붕어빵 먹으러 갈 사람 있으면 손 들어 주세요'; });
  expect(await name.evaluate(node => node.scrollWidth <= node.clientWidth + 1 && getComputedStyle(node).textOverflow !== 'ellipsis')).toBe(true);
  expect((await name.boundingBox())!.height).toBeGreaterThan(30);
  expect(await text.evaluate(node => node.scrollWidth > node.clientWidth && getComputedStyle(node).textOverflow === 'ellipsis')).toBe(true);
  const side = (await page.locator('.pc-rail').boundingBox())!, line = (await row.boundingBox())!;
  expect(line.x + line.width).toBeLessThanOrEqual(side.x + side.width);

  const meter = page.locator('.pc-meter'), fill = meter.locator('i');
  expect((await fill.boundingBox())!.width).toBeLessThan((await meter.boundingBox())!.width);
  expect(await fill.evaluate(node => [(node as HTMLElement).offsetWidth === node.parentElement!.clientWidth, getComputedStyle(node).scale !== 'none'])).toEqual([true, true]);
});

test('수다방의 줄바꿈 안내는 Enter로 보내는 마우스 화면에만 보인다', async ({ browser }) => {
  for (const touch of [false, true]) {
    const page = await browser.newPage({ isMobile: touch, hasTouch: touch, serviceWorkers: 'block', reducedMotion: 'reduce', viewport: { width: 1180, height: 820 } });
    await page.route('**/api/**', route => route.abort());
    await page.goto('/#/preview/chat');
    await expect(page.locator('.pc-chat')).toBeVisible();
    const input = page.getByRole('textbox', { name: '메시지' });
    await input.fill('같이 할 사람?');
    await input.press('Enter');
    // Enter sends with a mouse and a keyboard, and breaks the line on a touch screen.
    await expect(input).toHaveValue(touch ? '같이 할 사람?\n' : '');
    await expect(page.locator('.pc-chat-tip')).toBeVisible({ visible: !touch });
    await page.close();
  }
});
