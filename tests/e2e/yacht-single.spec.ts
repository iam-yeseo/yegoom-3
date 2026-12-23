import { expect, test, type Page } from '@playwright/test';
import type { BootstrapResponse } from '../../shared/types';
import type { YachtResponse } from '../../shared/yacht';
import { startClockServers } from './clock-servers';

test.use({ serviceWorkers: 'block', reducedMotion: 'reduce' });
const now = '2026-10-30T09:00:00+09:00';
const best = (page: Page) => page.getByRole('button', { name: /^내 최고 기록과 순위표/ });
const reward = (page: Page) => page.locator('.yacht-tray .tab-chip');
const gold = (page: Page) => page.locator('.game-toolbar .gold');
const roll = (page: Page) => page.locator('.yacht-roll');
const leaders = (page: Page) => page.getByRole('dialog', { name: '싱글 순위표' });
async function openLeaders(page: Page) {
  await best(page).click();
  await expect(leaders(page)).toBeVisible();
}
async function closeLeaders(page: Page) {
  await leaders(page).getByRole('button', { name: '닫기' }).click();
  await expect(leaders(page)).not.toBeVisible();
}

async function begin(page: Page, balance: number) {
  await expect(page.locator('.game-toolbar h1')).toHaveText('야추다이스 싱글');
  await expect(reward(page)).toHaveText('오늘 첫 굴림 +100G');
  await expect(best(page)).toContainText('아직 없어요');
  await expect(gold(page)).toContainText(balance.toLocaleString('ko-KR'));
  await page.getByRole('button', { name: '게임 시작하기' }).click();
  await expect(page.locator('.yacht-die:enabled')).toHaveCount(5);
  await expect(roll(page)).toContainText('다시 굴리기');
  await expect(roll(page)).toContainText('2번 남음');
  await expect(reward(page)).toHaveCount(0);
  await expect(gold(page)).toContainText((balance + 100).toLocaleString('ko-KR'));
  await expect(page.locator('.yacht-players, .yacht-wait')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /대신 플레이|족보 보기/ })).toHaveCount(0);
}

async function finishAndReplay(page: Page, paidBalance: number, screenshot?: string) {
  for (let round = 1; round <= 12; round++) {
    if (round > 1) {
      await expect(roll(page)).toContainText('주사위 굴리기');
      await roll(page).click();
    }
    await page.locator('.yacht-cell:enabled').first().click();
    await page.locator('.yacht-confirm .primary-button').click();
    await expect(page.locator('.yacht-cell.is-filled')).toHaveCount(round);
  }
  await expect(page.locator('.yacht-tray h2')).toHaveText('최종 점수');
  await expect(page.locator('.yacht-results, .yacht-players')).toHaveCount(0);
  const total = await page.locator('.yacht-single-result strong').innerText();
  await expect(page.locator('.yacht-card .tab-chip').first()).toHaveText(`모두 ${total}`);
  await expect(best(page)).toContainText(total);
  await expect(reward(page)).toHaveText('오늘 100G 받았어요');
  await expect(page.locator('.yacht-single-result .yacht-hint')).toContainText(/현재 \d+위/);
  await openLeaders(page);
  const mine = leaders(page).locator('li.is-me');
  await expect(mine).toHaveCount(1);
  await expect(mine.locator('.score')).toHaveText(total);
  if (screenshot) await page.screenshot({ path: screenshot, animations: 'disabled' });
  await closeLeaders(page);
  await page.getByRole('button', { name: '새 판 시작하기' }).click();
  await expect(page.locator('.yacht-cell:enabled')).toHaveCount(12);
  await expect(best(page)).toContainText(total);
  await expect(reward(page)).toHaveCount(0);
  await expect(gold(page)).toContainText(paidBalance.toLocaleString('ko-KR'));
}

test('the solo tile opens a full preview game with one daily reward and a personal best', async ({ page }, info) => {
  await page.clock.setFixedTime(new Date(now));
  await page.setViewportSize({ width: 320, height: 568 });
  const requests: string[] = [];
  await page.route('**/api/**', route => { requests.push(route.request().url()); return route.abort(); });
  await page.goto('/#/preview/games');
  const tile = page.locator('.home-tile', { hasText: '야추 싱글' });
  await expect(tile).toContainText('100G');
  await tile.click();
  await expect(page).toHaveURL(/#\/preview\/play\/yacht-single$/);
  const balance = Number((await gold(page).innerText()).replace(/\D/g, ''));
  await begin(page, balance);
  const die = page.locator('.yacht-die').first();
  await die.click();
  await expect(die).toHaveAttribute('aria-pressed', 'true');
  const held = await die.getAttribute('aria-label');
  await roll(page).click();
  await expect(roll(page)).toContainText('1번 남음');
  await expect(die).toHaveAttribute('aria-label', held!);
  await page.evaluate(() => document.fonts.ready);
  await expect(die).toBeInViewport({ ratio: 1 });
  await expect(roll(page)).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.screenshot({ path: info.outputPath('single.png'), animations: 'disabled' });
  await openLeaders(page);
  await expect(leaders(page).locator('li')).toHaveCount(2);
  await expect(leaders(page).locator('li.is-me')).toHaveCount(0);
  await closeLeaders(page);
  await expect(die).toHaveAttribute('aria-label', held!);
  await finishAndReplay(page, balance + 100, info.outputPath('leaders.png'));
  expect(requests).toEqual([]);
});

test('signed-in solo play restores held dice and credits 100G once without changing multiplayer', async ({ page }) => {
  test.setTimeout(160_000);
  const servers = await startClockServers('yacht-single', 8826, [now]);
  const origin = servers.origins[0]!;
  const get = async <T>(path: string): Promise<T> => {
    const response = await page.request.get(origin + path);
    expect(response.status()).toBe(200);
    return response.json();
  };
  try {
    const headers = { Origin: origin, 'CF-Connecting-IP': '192.0.2.86' };
    const login = await page.request.post(origin + '/api/auth/login', { headers, data: { username: 'min', password: 'e2e-only-password-2026' } });
    expect(login.status()).toBe(200);
    await page.clock.setFixedTime(new Date(now));
    const shared = await get<YachtResponse>('/api/yacht');
    const before = (await get<BootstrapResponse>('/api/bootstrap')).user;
    await page.goto(origin + '/#/play/yacht-single');
    await expect(best(page)).toBeVisible();
    expect((await get<BootstrapResponse>('/api/bootstrap')).user.gold).toBe(before.gold);
    await openLeaders(page);
    await expect(leaders(page)).toContainText('첫 기록에 도전해 보세요!');
    await closeLeaders(page);
    await begin(page, before.gold);
    const die = page.locator('.yacht-die').first();
    await die.click();
    await expect(roll(page)).toBeEnabled();
    await expect(die).toHaveAttribute('aria-pressed', 'true');
    const held = await die.getAttribute('aria-label');
    await page.reload();
    await expect(die).toHaveAttribute('aria-label', held!);
    await expect(die).toHaveAttribute('aria-pressed', 'true');
    await expect(reward(page)).toHaveCount(0);
    await finishAndReplay(page, before.gold + 100);
    await page.reload();
    await openLeaders(page);
    await expect(leaders(page).locator('li.is-me').getByLabel('1위')).toBeVisible();
    await closeLeaders(page);
    expect((await get<BootstrapResponse>('/api/bootstrap')).user).toMatchObject({ gold: before.gold + 100, weeklyScore: before.weeklyScore });
    expect((await get<YachtResponse>('/api/yacht')).yacht).toEqual(shared.yacht);
  } finally {
    await servers.stop();
  }
});

test('the solo player can start an unfinished card over after confirming, keeping the day’s reward and best', async ({ page }, info) => {
  await page.clock.setFixedTime(new Date(now));
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/#/preview/play/yacht-single');
  const restart = page.getByRole('button', { name: '처음부터 다시 하기' });
  const sheet = page.getByRole('dialog', { name: '처음부터 다시 할까요?' });
  await expect(page.getByRole('button', { name: '게임 시작하기' })).toBeVisible();
  await expect(restart).toHaveCount(0);
  const balance = Number((await gold(page).innerText()).replace(/\D/g, ''));
  await begin(page, balance);
  await page.locator('.yacht-cell:enabled').first().click();
  await page.locator('.yacht-confirm .primary-button').click();
  await expect(page.locator('.yacht-cell.is-filled')).toHaveCount(1);
  await restart.click();
  await expect(sheet).toContainText('이번 판에 적은 1칸이 모두 지워지고');
  await page.screenshot({ path: info.outputPath('restart.png'), animations: 'disabled' });
  await sheet.getByRole('button', { name: '계속하기' }).click();
  await expect(sheet).not.toBeVisible();
  await expect(page.locator('.yacht-cell.is-filled')).toHaveCount(1);
  await restart.click();
  await sheet.getByRole('button', { name: '다시 하기', exact: true }).click();
  await expect(page.locator('.yacht-cell.is-filled')).toHaveCount(0);
  await expect(page.locator('.yacht-round')).toContainText('1 / 12');
  await expect(roll(page)).toContainText('2번 남음');
  await expect(best(page)).toContainText('아직 없어요');
  await expect(reward(page)).toHaveCount(0);
  await expect(gold(page)).toContainText((balance + 100).toLocaleString('ko-KR'));
});
