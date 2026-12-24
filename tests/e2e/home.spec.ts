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
  const more = todo.getByRole('button', { name: /더 보기/ });
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  await more.click();
  await expect(todo.getByRole('button', { name: '접기', exact: true })).toHaveAttribute('aria-expanded', 'true');
  expect((await names(page)).slice(3)).toEqual(['기상시간 맞히기', '행운 점수 맞히기', '캐치마인드']);
  await expect(todo.locator('.todo-wake small')).toHaveText('10시 30분 마감');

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

test('a red dot marks the games left for today, also behind a closed section', async ({ page }) => {
  const together = section(page, '같이 하기'), alone = section(page, '혼자 하기');
  await expect(together.locator('.home-tile')).toHaveCount(4);
  await expect(alone.locator('.home-tile')).toHaveCount(4);
  await expect(alone.getByRole('button', { name: /더 보기/ })).toContainText('할 일 있음');
  await expect(together.locator('.home-tile', { hasText: '기상시간' })).toContainText('할 일 있음');
  await expect(together.locator('.home-tile', { hasText: '퇴근시간' })).not.toContainText('할 일 있음');
  await alone.getByRole('button', { name: /더 보기/ }).click();
  await expect(alone.locator('.home-tile')).toHaveCount(11);
  await expect(alone.getByRole('button', { name: '접기', exact: true })).not.toContainText('할 일 있음');
  await alone.getByRole('button', { name: '접기', exact: true }).click();
  await expect(alone.locator('.home-tile')).toHaveCount(4);
});

test('after 23:50 no game is waiting and the closing notice is up', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-24T14:55:00Z'));
  await page.reload();
  await expect(page.locator('.play-closed-banner')).toBeVisible();
  expect((await names(page)).filter(name => !['출석체크', '데일리 로또'].includes(name))).toEqual([]);
  await expect(page.locator('.home .home-dot')).toHaveCount(0);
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
    expect(height - bar.bottom, `${width}`).toBeCloseTo(width < 600 ? 14 : 46, 0);
    expect(bar.height).toBe(58);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const last = (await page.locator('.ranking-preview').boundingBox())!;
    const top = (await page.locator('.tabbar').boundingBox())!.y;
    const end = (await page.locator('.app-shell').boundingBox())!;
    expect(end.y + end.height - (top + bar.height), `${width}`).toBeCloseTo(14, 0);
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
