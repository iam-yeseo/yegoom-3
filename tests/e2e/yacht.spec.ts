import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { releaseClock, ServerClock, startClockServers } from './clock-servers';

test.use({ serviceWorkers: 'block' });
const cell = (page: Page, label: string) => page.locator('.yacht-cell').filter({ hasText: label });
const confirm = (page: Page) => page.locator('.yacht-confirm .primary-button');
/** The dice and the main button share the screen, and the pinned bar never hides the end of the card. */
async function expectPlayable(page: Page) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(page.locator('.yacht-die').first()).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.yacht-die').last()).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.yacht-roll')).toBeInViewport({ ratio: 1 });
  if (await page.locator('.pc-game').count()) await expect(page.locator('.yacht-grid')).toBeInViewport({ ratio: 1 });
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  if (await page.locator('.pc-game').count()) {
    const action = (await page.locator('.pc-game-actions').boundingBox())!, card = (await page.locator('.yacht-card').boundingBox())!;
    expect(action.x + action.width).toBeLessThan(card.x);
    await expect(page.locator('.yacht-cell').last()).toBeInViewport({ ratio: 1 });
  } else {
    const last = (await page.locator('.page-body > :last-child').boundingBox())!;
    expect(last.y + last.height).toBeLessThanOrEqual((await page.locator('body > .bottom-bar').boundingBox())!.y);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
}
const adminRow = (page: Page) => page.getByRole('region', { name: '야추다이스 운영 설정', exact: true });
const gameRow = (page: Page) => page.locator('.game-row', { hasText: '야추다이스' });

async function capture(page: Page, info: TestInfo, name: string) {
  await page.evaluate(() => document.fonts.ready);
  for (let i = 0; i < 5 && await page.locator('.announcement-banner').count(); i++) await page.locator('.announcement-close').click();
  await expect(page.locator('.announcement-banner')).toHaveCount(0);
  await info.attach(name, { body: await page.screenshot({ animations: 'disabled' }), contentType: 'image/png' });
}

async function setAvailability(page: Page, enabled: boolean) {
  const toggle = adminRow(page).getByRole('switch', { name: '야추다이스 운영', exact: true });
  await expect(toggle).toBeChecked({ checked: !enabled });
  await toggle.click();
  await expect(toggle).toBeChecked({ checked: enabled });
  await expect(toggle).toBeEnabled();
  await expect(toggle).toHaveText(enabled ? '켜짐' : '꺼짐');
  const latest = page.getByRole('region', { name: '최근 변경 기록' }).locator('li.card').first();
  await expect(latest).toContainText('야추다이스');
  await expect(latest).toContainText(enabled ? '운영 꺼짐 → 켜짐' : '운영 켜짐 → 꺼짐');
}

async function expectPaused(page: Page) {
  await expect(page.locator('.yacht-tray h2')).toHaveText('잠시 쉬어요', { timeout: 12_000 });
  await expect(page.locator('.yacht-cell')).toHaveCount(12);
  await expect(page.locator('.yacht-cell:enabled, .yacht-die:enabled, .yacht-confirm, .yacht-roll, .yacht-wait')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /대신 플레이$|게임 시작하기/ })).toHaveCount(0);
}

test('the administrator preview can pause Yacht locally and inspect it from the games list', async ({ page }) => {
  const requests: string[] = [];
  await page.route('**/api/**', route => { requests.push(route.request().url()); return route.abort(); });
  await page.goto('/#/preview/admin');
  await expect(page).toHaveURL(/#\/preview\/games$/);
  await setAvailability(page, false);
  await expect(adminRow(page)).toContainText('잠시 쉬는 중이에요');
  await page.getByRole('navigation', { name: '주요 메뉴' }).getByRole('button', { name: '홈', exact: true }).click();
  await expect(page.locator('.home-tile', { hasText: '야추다이스' })).toContainText('쉬는 중');
  await page.goto('/#/preview/games');
  await adminRow(page).locator('.admin-row-open').click();
  await expectPaused(page);
  await page.goto('/#/preview/games');
  await setAvailability(page, true);
  await expect(adminRow(page)).not.toContainText('잠시 쉬는 중이에요');
  expect(requests).toEqual([]);
});

test('the games tab switch freezes a held roll, keeps the table readable and restarts the ten-minute clock', async ({ browser }, info) => {
  test.setTimeout(260_000);
  const times = ['2026-10-30T00:00:00Z', '2026-10-30T00:03:00Z', '2026-10-30T00:18:00Z'];
  const servers = await startClockServers('yacht-switch', 8823, times);
  const origin = servers.origins[0]!;
  const options = { viewport: { width: 390, height: 844 }, serviceWorkers: 'block', reducedMotion: 'reduce' } as const;
  const player = await browser.newPage(options);
  const admin = await browser.newPage(options);
  const friend = await browser.newPage(options);
  const pages = [player, admin, friend];
  async function login(page: Page, username: string) {
    const headers = { Origin: origin, 'CF-Connecting-IP': '192.0.2.85' };
    const response = await page.request.post(origin + '/api/auth/login', { headers, data: { username, password: 'e2e-only-password-2026' } });
    expect(response.status()).toBe(200);
    return ServerClock.attach(page, servers, times);
  }
  try {
    const ownerClock = await login(player, 'min');
    const adminClock = await login(admin, 'admin');
    const friendClock = await login(friend, 'yeseo');
    await player.goto(origin + '/#/play/yacht');
    await player.getByText('게임 시작하기').click();
    const roll = player.locator('.yacht-roll');
    await roll.click();
    const die = player.locator('.yacht-die').first();
    await die.click();
    await expect(roll).toBeEnabled();
    const held = await die.getAttribute('aria-label');
    await cell(player, '초이스').click();
    await expect(confirm(player)).toBeEnabled();
    await capture(player, info, 'yacht-playing');

    // Three minutes of the current turn have elapsed before the operator pauses it.
    const clocks = [ownerClock, adminClock, friendClock];
    await Promise.all(clocks.map(clock => clock.moveTo(1)));
    await admin.goto(origin + '/#/games');
    await setAvailability(admin, false);
    await expect(adminRow(admin)).toContainText('잠시 쉬는 중이에요');
    await adminRow(admin).evaluate(row => row.scrollIntoView({ block: 'center' }));
    await capture(admin, info, 'yacht-admin-off');
    await expectPaused(player);
    await expect(player.locator('.yacht-note')).toContainText('다시 열리면 이 차례부터 이어가고');
    await expect(player.locator('.yacht-tray')).toBeInViewport({ ratio: 1 });
    await capture(player, info, 'yacht-paused');

    // A new visitor also gets the frozen scorecard, not a generic closed screen.
    await Promise.all(clocks.map(clock => clock.moveTo(2)));
    await friend.goto(origin + '/#/games');
    await expect(gameRow(friend)).toContainText('쉬는 중');
    await expect(friend.getByRole('switch', { name: '야추다이스 운영' })).toHaveCount(0);
    await gameRow(friend).click();
    await expectPaused(friend);
    await friend.reload();
    await expectPaused(friend);
    await expect(friend.locator('.yacht-die').first()).toHaveAttribute('aria-pressed', 'true');
    await friend.getByRole('button', { name: /yeseo .*족보 보기/ }).click();
    await expect(friend.locator('.yacht-card h2')).toHaveText('내 족보');
    await expectPaused(friend);

    await admin.reload();
    await setAvailability(admin, true);
    await adminRow(admin).evaluate(row => row.scrollIntoView({ block: 'center' }));
    await capture(admin, info, 'yacht-admin');
    // The 15 minutes paused cannot give another player an immediate takeover.
    await expect(friend.locator('.yacht-wait')).toContainText('10:00', { timeout: 12_000 });
    await expect(roll).toContainText('2번 남음', { timeout: 12_000 });
    await expect(die).toHaveAttribute('aria-label', held!);
    await expect(die).toHaveAttribute('aria-pressed', 'true');
    await expect(cell(player, '초이스')).toBeEnabled();
  } finally {
    await Promise.all(pages.map(releaseClock));
    await Promise.all(pages.map(page => page.close()));
    await servers.stop();
  }
});

test('preview keeps the dice and the main button on screen through holds, a proxy turn and the final standings', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.install();
  await page.goto('/#/preview/games');
  await page.locator('.game-row', { hasText: '야추다이스' }).click();
  await page.getByText('게임 시작하기').click();
  const roll = page.locator('.yacht-roll');
  const dice = page.locator('.yacht-die');
  await roll.click();
  await dice.first().click();
  const held = await dice.first().getAttribute('aria-label');
  await roll.click();
  await expect(dice.first()).toHaveAttribute('aria-label', held!);
  await expect(roll).toContainText('1번 남음');
  await expect(page.locator('.yacht-cell')).toHaveCount(12);
  await page.evaluate(() => document.fonts.ready);
  for (const [width, height] of [[320, 568], [360, 740], [375, 667], [390, 844], [560, 900], [1024, 640], [1280, 720]]) {
    await page.setViewportSize({ width, height });
    await expectPlayable(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await roll.click();
  await expect(roll).toBeDisabled();
  await cell(page, '초이스').click();
  await page.getByText('취소', { exact: true }).click();
  await expect(confirm(page)).toHaveCount(0);
  await cell(page, '초이스').click();
  await confirm(page).click();
  await page.getByRole('button', { name: 'min님 대신 플레이' }).click();
  await expect(page.locator('.yacht-card h2')).toHaveText('min님의 족보');
  await roll.click();
  await page.locator('.yacht-cell.is-open').filter({ hasText: '+0' }).first().click();
  await expect(confirm(page)).toContainText(' 0점 기록');
  await confirm(page).click();
  await page.clock.fastForward(5000);
  await expect(roll).toBeEnabled();
  await page.getByRole('button', { name: /min .*족보 보기/ }).click();
  await expect(page.locator('.yacht-cell.is-filled b')).toHaveText('0');
  await page.getByText('내 족보로 돌아가기').click();
  await expect(cell(page, '초이스')).toBeDisabled();
  for (let round = 2; round <= 12; round++) {
    await roll.click();
    await page.locator('.yacht-cell:enabled').first().click();
    await confirm(page).click();
    await page.clock.fastForward(5000);
  }
  await expect(page.locator('.yacht-results li')).toHaveCount(3);
  await expect(page.locator('.yacht-cell.is-filled')).toHaveCount(12);
  await page.getByText('새 판 시작하기').click();
  await expect(page.locator('.yacht-cell.is-filled')).toHaveCount(0);
});

test('a written 0 and a 0 still to take are told apart, and the picked cell stays marked and in view', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 320, height: 640 });
  await page.clock.install();
  await page.route('**/api/**', route => route.abort());
  await page.goto('/#/preview/play/yacht');
  await page.getByText('게임 시작하기').click();
  const roll = page.locator('.yacht-roll'), zeros = page.locator('.yacht-cell.is-open').filter({ hasText: '+0' });
  const named = (name: string) => page.locator('.yacht-cell').filter({ has: page.locator('strong', { hasText: new RegExp(`^${name}$`) }) });
  await roll.click();
  const written = named(await zeros.first().locator('strong').innerText());
  await written.click();
  await confirm(page).click();
  // The first friend is away in the first round.
  await page.getByRole('button', { name: 'min님 대신 플레이' }).click();
  await roll.click();
  await page.locator('.yacht-cell:enabled').first().click();
  await confirm(page).click();
  await page.clock.fastForward(5000);

  await roll.click();
  const taken = named(await zeros.last().locator('strong').innerText());
  await expect(written).toHaveClass(/is-filled/);
  await expect(written).toBeDisabled();
  await expect(written.locator('.yacht-points')).toHaveText('0');
  await expect(written).toHaveAccessibleName(/기록 0점$/);
  await expect(taken).toHaveAccessibleName(/예상 0점$/);
  await taken.click();
  await expect(page.locator('.yacht-cell[aria-pressed="true"]')).toHaveCount(1);
  await expect(taken).toHaveAttribute('aria-pressed', 'true');
  await expect(taken.locator('.yacht-points')).toHaveText('+0');
  // The bar has grown over the lowest cells: the page has moved them 8px clear of it.
  await expect.poll(async () => {
    const [cell, bar] = [(await taken.boundingBox())!, (await page.locator('body > .bottom-bar').boundingBox())!];
    return bar.y - (cell.y + cell.height);
  }).toBeGreaterThanOrEqual(8);
  // Neither the mouse nor the keyboard's own line takes the mark away.
  const mark = 'rgb(181, 67, 47) 0px 0px 0px 2.5px inset';
  await expect(taken).toHaveCSS('box-shadow', mark);
  await page.mouse.move(2, 2);
  await expect(taken).toHaveCSS('box-shadow', mark);
  await page.getByRole('button', { name: '취소', exact: true }).press('Enter');
  await expect(confirm(page)).toHaveCount(0);
  await expect(taken).toBeFocused();
  // Browsers put the parts of the shorthand in different orders.
  await expect(taken).toHaveCSS('outline-width', '3px');
  await expect(taken).toHaveCSS('outline-style', 'solid');
  await expect(taken).toHaveCSS('outline-color', 'rgb(117, 86, 196)');
  await expect(taken).not.toHaveCSS('box-shadow', mark);
  await taken.press('Enter');
  await expect(taken).toHaveCSS('box-shadow', mark);
  await expect(confirm(page)).toContainText(' 0점 기록');
  await confirm(page).click();
  await page.clock.fastForward(5000);
  await expect(taken).toHaveAccessibleName(/기록 0점$/);
  await expect(page.locator('.yacht-cell.is-filled')).toHaveCount(2);
});

test('two signed-in players share a held roll, transfer control at ten minutes and record on the original card', async ({ browser }) => {
  test.setTimeout(160_000);
  const times = ['2026-10-30T00:00:00Z', '2026-10-30T00:10:00Z'];
  const servers = await startClockServers('yacht', 8821, times);
  const owner = await browser.newPage({ serviceWorkers: 'block' });
  const friend = await browser.newPage({ serviceWorkers: 'block' });
  async function enter(page: Page, username: string, instant: number) {
    const origin = servers.origins[instant]!;
    const headers = { Origin: origin, 'CF-Connecting-IP': '192.0.2.84' };
    const login = await page.request.post(`${origin}/api/auth/login`, { headers, data: { username, password: 'e2e-only-password-2026' } });
    expect(login.status()).toBe(200);
    await page.clock.setFixedTime(new Date(times[instant]!));
    await page.goto(`${origin}/#/play/yacht`);
    await expect(page.locator('.yacht-card')).toBeVisible();
  }
  try {
    await enter(owner, 'min', 0);
    await owner.getByText('게임 시작하기').click();
    await owner.locator('.yacht-roll').click();
    const held = owner.locator('.yacht-die').first();
    // The second tap lands before the first hold response.
    await owner.route('**/api/yacht/hold', async route => {
      await new Promise(resolve => setTimeout(resolve, 300));
      await route.continue();
    }, { times: 1 });
    await held.click();
    await owner.locator('.yacht-die').nth(2).click();
    await expect(owner.locator('.yacht-roll')).toBeEnabled();
    await expect(held).toHaveAttribute('aria-pressed', 'true');
    await enter(friend, 'yeseo', 0);
    await expect(friend.locator('.yacht-wait')).toContainText('10:00');
    await expect(friend.locator('.yacht-cell:enabled')).toHaveCount(0);
    await friend.clock.setFixedTime(new Date(times[1]!));
    await friend.goto(`${servers.origins[1]}/#/play/yacht`);
    await friend.getByRole('button', { name: 'min님 대신 플레이' }).click();
    await expect(friend.locator('.yacht-roll')).toContainText('2번 남음');
    await expect(friend.locator('.yacht-die[aria-pressed="true"]')).toHaveCount(2);
    await friend.locator('.yacht-roll').click();
    await expect(friend.locator('.yacht-die').first()).toHaveAttribute('aria-label', (await held.getAttribute('aria-label'))!);
    await cell(friend, '초이스').click();
    // The cell offers the score as "+21". Once it is written down it is 21.
    const offered = cell(friend, '초이스').locator('b');
    await expect(offered).toHaveText(/^\+\d+$/);
    const points = (await offered.innerText()).slice(1);
    await confirm(friend).click();
    await expect(friend.locator('.yacht-last')).toContainText(`min님 대신 · 초이스 ${points}점`);
    await owner.reload();
    await owner.getByRole('button', { name: /min .*족보 보기/ }).click();
    await expect(cell(owner, '초이스')).toContainText('yeseo님이 기록');
    await expect(cell(owner, '초이스')).toHaveAttribute('aria-label', new RegExp(`기록 ${points}점$`));
    await expect(cell(owner, '초이스').locator('b')).toHaveText(points);
    // The total beside the title and the one over the player's name have it too.
    await expect(owner.locator('.yacht-card .tab-card-head')).toContainText(`모두 ${points}점`);
    await expect(owner.getByRole('button', { name: new RegExp(`min .*${points}점 .*족보 보기`) })).toBeVisible();
    await owner.getByRole('button', { name: /yeseo .*족보 보기/ }).click();
    await expect(cell(owner, '초이스')).toHaveAttribute('aria-label', /빈칸/);
  } finally {
    await Promise.all([friend.close(), owner.close()]);
    await servers.stop();
  }
});
