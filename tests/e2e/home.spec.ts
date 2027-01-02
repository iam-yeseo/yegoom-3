import { expect, test, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block' });
const MORNING = '2026-12-24T00:20:00Z'; // 09:20 KST
const section = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const names = (page: Page) => page.locator('.todo-list .todo-text strong').allTextContents();

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.setFixedTime(new Date(MORNING));
  await page.route('**/api/**', route => route.abort());
  await page.goto('/#/preview');
  await expect(page.locator('.home')).toBeVisible();
});

test('지금 할 일 lists the closest deadline first, opens in place, and drops what is done', async ({ page }) => {
  const todo = section(page, '지금 할 일');
  // A 벼락퀴즈 closes within ten minutes, so it comes before every other game.
  expect(await names(page)).toEqual(['출석체크', '벼락퀴즈대회', '금고 털기']);
  await expect(todo.locator('.todo-vault small')).toHaveText(/^[\d,]+G · 10시 마감$/);
  const more = todo.getByRole('button', { name: '5개 더 펼치기', exact: true });
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  await more.click();
  await expect(todo.getByRole('button', { name: '접기', exact: true })).toHaveAttribute('aria-expanded', 'true');
  expect((await names(page)).slice(3)).toEqual(['기상 시간 맞히기', '행운 점수 맞히기', '출근 시간 맞히기', '예기요', '캐치마인드']);
  await expect(todo.locator('.todo-wake small')).toHaveText('10시 30분 마감');
  await expect(todo.locator('.todo-commute small')).toHaveText('17시 45분 마감');
  await expect(todo.locator('.todo-snack small')).toHaveText('21시 주문 마감');

  // Receiving 출석 pays on the spot and takes the row away.
  const gold = page.locator('.room-gold');
  await expect(gold).toContainText('12,480G');
  await todo.getByRole('button', { name: '받기', exact: true }).click();
  await expect(page.locator('.attendance-card')).toHaveCount(0);
  await expect(gold).not.toContainText('12,480G');
  expect((await names(page))[0]).toBe('벼락퀴즈대회');

  // The whole row leads to the game, and the list is still open on the way back.
  await todo.locator('.todo-wake').click();
  await expect(page).toHaveURL(/#\/preview\/game\/wake$/);
  await page.getByRole('button', { name: '뒤로 가기', exact: true }).click();
  await expect(page).toHaveURL(/#\/preview$/);
  await expect(todo.getByRole('button', { name: '접기', exact: true })).toBeVisible();
});

test('a red line marks the games left for today, and 전체 보기 leads to every solo game', async ({ page }) => {
  const together = section(page, '같이 하기'), alone = section(page, '혼자 하기');
  await expect(together.locator('.home-tile')).toHaveCount(11);
  await expect(alone.locator('.home-tile strong')).toHaveText(['붕어빵', '산타 배달', '초속 0cm', '방탈출', '캐릭터 뽑기']);
  await expect(together).toContainText('빨간 테두리는 지금 할 수 있는 게임');
  const wake = together.locator('.home-tile', { hasText: '기상 시간' }), offwork = together.locator('.home-tile', { hasText: '퇴근 시간' });
  const snack = together.locator('.home-tile', { hasText: '예기요' });
  await expect(snack).toHaveAccessibleName('예기요 지금 할 수 있음');
  await expect(snack.locator('img')).toHaveAttribute('src', '/snack/rider.webp');
  await expect(together.locator('.home-tile', { hasText: '출근 시간' })).toHaveAccessibleName('출근 시간 지금 할 수 있음');
  await expect(wake).toHaveAccessibleName('기상 시간 지금 할 수 있음');
  await expect(offwork).toHaveAccessibleName('퇴근 시간');
  await expect(wake.locator('.home-icon')).toHaveCSS('box-shadow', 'rgb(244, 124, 102) 0px 0px 0px 2.5px');
  await expect(offwork.locator('.home-icon')).toHaveCSS('box-shadow', 'none');
  // Names only, and in the regular weight: what a game waits for is told in the 게임 tab.
  await expect(page.locator('.home .home-tile small')).toHaveCount(0);
  expect(await wake.locator('strong').evaluate(node => getComputedStyle(node).fontWeight)).toBe('400');
  await alone.getByRole('button', { name: '혼자 하기 전체 보기', exact: true }).click();
  await expect(page).toHaveURL(/#\/preview\/games$/);
  await expect(alone.locator('.home-tile')).toHaveCount(10);
  await expect(alone.locator('.home-tile small')).toHaveCount(10);
  await expect(alone.getByRole('heading', { name: '혼자 하기' })).toBeInViewport();
  // The tab itself still opens at its top.
  await page.locator('.tabbar button', { hasText: '홈' }).click();
  await page.locator('.tabbar button', { hasText: '게임' }).click();
  await expect(page.getByRole('heading', { name: '지금 할 수 있어요' })).toBeInViewport();
  await expect(page.locator('html[data-passage]')).toHaveCount(0);
  expect(await page.evaluate(() => scrollY)).toBe(0);
});

test('예기요 stays accessible over the weekend and points to Monday in both tabs', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-27T04:00:00Z')); // Sunday 13:00 KST
  await page.reload();
  const tile = section(page, '같이 하기').locator('.home-tile', { hasText: '예기요' });
  await expect(tile.locator('.home-rest')).toHaveText('휴무');
  await expect(tile).not.toHaveClass(/todo/);
  await tile.click();
  await expect(page).toHaveURL(/#\/preview\/play\/snack$/);
  await expect(page.locator('.snack-rest')).toContainText('월요일 0시에 다시 열어요.');
  await page.getByRole('button', { name: '뒤로 가기', exact: true }).click();
  await page.locator('.tabbar button', { hasText: '게임' }).click();
  const row = section(page, '기다리는 중').locator('.game-row', { hasText: '예기요' });
  await expect(row).toContainText('휴무 · 월요일 0시 오픈');
  await row.click();
  await page.getByRole('button', { name: '다음 영업일 미리보기' }).click();
  await expect(page.locator('.page-note')).toContainText('12월 28일');
  await page.getByRole('button', { name: '뒤로 가기', exact: true }).click();
  await expect(section(page, '지금 할 수 있어요').locator('.game-row', { hasText: '예기요' })).toContainText('주문 가능');
});

test('every title is inside its white card, and the games on home stand five in a line', async ({ page }) => {
  for (const [path, titles] of [
    ['/#/preview', ['지금 할 일', '같이 하기', '혼자 하기', '이번 주 랭킹']],
    ['/#/preview/games', ['지금 할 수 있어요', '기다리는 중', '혼자 하기']],
    ['/#/preview/games/achievements', ['받을 수 있어요', '모아 보기']],
  ] as const) {
    await page.goto(path);
    for (const title of titles) {
      const card = section(page, title);
      await expect(card).toHaveCSS('background-color', 'rgb(255, 255, 255)');
      const [left, top] = await card.evaluate(node => {
        const outer = node.getBoundingClientRect(), inner = node.querySelector('h2')!.getBoundingClientRect();
        return [inner.left - outer.left, inner.top - outer.top];
      });
      expect(left, title).toBeCloseTo(16, 0);
      expect(top, title).toBeCloseTo(17, 0);
      // One card, not cards in a card.
      await expect(card.locator('.card')).toHaveCount(0);
    }
  }
  await page.goto('/#/preview');
  await expect(section(page, '같이 하기').locator('.home-tile')).toHaveCount(11);
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 360, 390, 560]) {
    await page.setViewportSize({ width, height: 844 });
    const lines = await section(page, '같이 하기').locator('.home-tile').evaluateAll(tiles => {
      const rows = new Map<number, DOMRect[]>();
      for (const tile of tiles) {
        const name = tile.querySelector('strong')!.getBoundingClientRect();
        rows.set(Math.round(name.top), [...rows.get(Math.round(name.top)) ?? [], name]);
      }
      return [...rows.values()].map(names => ({ count: names.length, oneLine: names.every(name => name.height < 20), apart: names.every((name, index) => !index || name.left >= names[index - 1]!.right) }));
    });
    expect(lines, `${width}`).toEqual([5, 5, 1].map(count => ({ count, oneLine: true, apart: true })));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${width}`).toBe(true);
  }
});

test('예굼탐정단 is closed: no tile leads to it and its address opens home', async ({ page }) => {
  await page.goto('/#/preview/games');
  await expect(section(page, '혼자 하기').locator('.home-tile', { hasText: '승부차기' })).toBeVisible();
  await expect(page.locator('.home-tile', { hasText: '탐정단' })).toHaveCount(0);
  await page.goto('/#/preview/play/mystery');
  await expect(page.locator('.home')).toBeVisible();
});

test('after 23:50 no game is waiting and the closing notice is up', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-24T14:55:00Z'));
  await page.reload();
  await expect(page.locator('.play-closed-banner')).toBeVisible();
  expect((await names(page)).filter(name => !['출석체크', '데일리 로또'].includes(name))).toEqual([]);
  await expect(page.locator('.home-tile').first()).toBeVisible();
  await expect(page.locator('.home .home-tile.todo')).toHaveCount(0);
});

test('the tab bar floats in line with the cards and nothing ends up under it', async ({ page }) => {
  for (const [width, height] of [[320, 640], [390, 844], [900, 800]]) {
    await page.setViewportSize({ width, height });
    const { bar, shell } = await page.evaluate(() => {
      const box = (selector: string) => { const { left, right, bottom, height } = document.querySelector(selector)!.getBoundingClientRect(); return { left, right, bottom, height }; };
      return { bar: box('.tabbar'), shell: box('.app-shell') };
    });
    expect(bar.left - shell.left, `${width}`).toBeCloseTo(16, 0);
    expect(shell.right - bar.right, `${width}`).toBeCloseTo(16, 0);
    // A wide window ends the column 32px early, and the bar stays inside it.
    expect(height - bar.bottom, `${width}`).toBeCloseTo(width < 600 ? 16 : 48, 0);
    expect(bar.height).toBe(62);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const last = (await page.locator('.ranking-preview').boundingBox())!;
    const top = (await page.locator('.tabbar').boundingBox())!.y;
    const end = (await page.locator('.app-shell').boundingBox())!;
    // The page can end in the middle of a pixel.
    expect(Math.abs(end.y + end.height - (top + bar.height) - 16), `${width}`).toBeLessThan(1);
    expect(last.y + last.height, `${width}`).toBeLessThanOrEqual(top - 12);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  }
});

test('a finger drawn along the tab bar opens the tab it lets go on, and a tab opens from its side', async ({ page }) => {
  const bar = (await page.locator('.tabbar').boundingBox())!;
  const tab = (index: number) => [bar.x + bar.width * (index + .5) / 5, bar.y + bar.height / 2] as const;
  await page.mouse.move(...tab(0));
  await page.mouse.down();
  await page.mouse.move(...tab(3), { steps: 8 });
  // The capsule is under the finger, and nothing has opened yet.
  await expect(page.locator('.tabbar button[data-under]')).toHaveText('상점');
  const pill = (await page.locator('.tabbar-pill').boundingBox())!;
  expect(Math.abs(pill.x + pill.width / 2 - tab(3)[0])).toBeLessThan(3);
  await expect(page).toHaveURL(/#\/preview\/?$/);
  await page.mouse.up();
  await expect(page).toHaveURL(/#\/preview\/shop$/);
  await expect(page.locator('.tabbar button.on')).toHaveText('상점');
  await expect(page.locator('.tabbar button[data-under]')).toHaveCount(0);
  // Drawn away and back again, it stays where it was; the next tap works as ever.
  await page.mouse.move(...tab(3));
  await page.mouse.down();
  await page.mouse.move(...tab(1), { steps: 6 });
  await page.mouse.move(...tab(3), { steps: 6 });
  await page.mouse.up();
  await expect(page).toHaveURL(/#\/preview\/shop$/);
  await page.locator('.tabbar button', { hasText: '랭킹' }).click();
  await expect(page).toHaveURL(/#\/preview\/ranking$/);
});
