import { expect, test, type Page } from '@playwright/test';
import { startClockServers, type ClockServers } from './clock-servers';
import { workerStartupTimeout } from './fixture-timeouts';
import type { GameResponse } from '../../shared/types';

const now = '2026-11-03T08:30:12+09:00';
let servers: ClockServers;
test.beforeAll(async ({}, info) => {
  info.setTimeout(workerStartupTimeout + 30_000);
  servers = await startClockServers('commute', 8963, [now], 'commute');
});
test.afterAll(async () => { await servers?.stop(); });

async function enter(page: Page, username: string) {
  const origin = servers.origins[0]!;
  await page.clock.setFixedTime(new Date(now));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const login = await page.request.post(origin + '/api/auth/login', {
    headers: { Origin: origin }, data: { username, password: 'e2e-only-password-2026' },
  });
  expect(login.ok()).toBeTruthy();
  await page.goto(origin + '/#/game/commute');
}

async function capture(page: Page, file: string) {
  await page.evaluate(() => document.fonts.ready);
  const close = page.locator('.announcement-close');
  for (let count = 0; count < 6 && await close.isVisible(); count++) await close.click();
  await expect(close).toBeHidden();
  await page.screenshot({ path: file, animations: 'disabled' });
}

test('a GPS arrival remains private while a player predicts, then both see the early result', async ({ browser, page }, info) => {
  test.setTimeout(60_000);
  const player = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const action = (label: string) => page.getByRole('button', { name: label, exact: true });
  const snapshot = async () => (await (await player.request.get(servers.origins[0] + '/api/games/commute')).json() as GameResponse).game;
  try {
    await enter(player, 'min');
    await expect(player.getByRole('spinbutton', { name: '분', exact: true })).toHaveValue('30');
    const before = await snapshot();
    await capture(player, info.outputPath('prediction.png'));
    await page.context().grantPermissions(['geolocation']);
    await page.context().setGeolocation({ latitude: 0, longitude: 0.01 });
    await enter(page, 'soeun');
    await expect(action('위치 다시 확인')).toBeVisible();
    await expect(action('출근했어요')).toBeDisabled();
    await expect(action('수동 출근')).toHaveCount(0);
    await page.context().setGeolocation({ latitude: 0.0001, longitude: 0 });
    await action('위치 다시 확인').click();
    await expect(action('출근했어요')).toBeEnabled();
    await capture(page, info.outputPath('arrival.png'));
    await action('출근했어요').click();
    await action('출근 확정하기').click();
    await expect(action('지금 정답 공개하기')).toBeVisible();
    expect(await snapshot()).toEqual(before);
    await player.reload();
    await expect(player.getByText('GPS 확인', { exact: true })).toHaveCount(0);
    await player.locator('.bottom-bar button[type="submit"]').click();
    await expect(player.locator('.bottom-bar button[type="submit"]')).toHaveText('예측을 냈어요');
    expect((await snapshot()).prediction).toBe('08:30:00');
    await action('지금 정답 공개하기').click();
    await action('지금 공개하기').click();
    await expect(page.getByText('결과 공개', { exact: true }).first()).toBeVisible();
    await player.reload();
    await expect(player.getByText('GPS 확인', { exact: true }).first()).toBeVisible();
    await expect(player.getByText('결과 공개', { exact: true }).first()).toBeVisible();
    expect(await snapshot()).toMatchObject({ answer: '08:30:12', arrivalMethod: 'gps', results: [{ score: 25, gold: 200 }] });
    await expect(player.locator('.my-result')).toContainText('25점');
    await expect(player.locator('.prediction-row')).toContainText('12초');
    await capture(player, info.outputPath('result.png'));
    await player.setViewportSize({ width: 1440, height: 900 });
    await expect(player.getByText(/소니항공/).first()).toBeVisible();
    await capture(player, info.outputPath('desktop.png'));
  } finally { await player.close(); }
});
