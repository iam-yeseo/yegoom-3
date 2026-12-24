import { expect, test } from '@playwright/test';
import type { BootstrapResponse } from '../../shared/types';
import type { VaultResponse } from '../../shared/vault';
import { releaseClock, ServerClock, startClockServers, type ClockServers } from './clock-servers';

// Two real Workers over one local D1. The second vault runs from 15:00 to 16:00 KST.
const INSTANTS = ['2026-10-30T06:40:00Z', '2026-10-30T07:00:05Z'] as const;
let servers: ClockServers;
test.use({ serviceWorkers: 'block' });
test.beforeAll(async ({}, info) => {
  info.setTimeout(240_000);
  servers = await startClockServers('vault', 8811, INSTANTS, 'vault');
});
test.afterEach(async ({ page }) => { await releaseClock(page); });
test.afterAll(async () => { await servers?.stop(); });

test('a report opened from a notification leaves nothing over the button once it is closed', async ({ page }) => {
  const clock = await ServerClock.attach(page, servers, INSTANTS);
  const login = await page.request.post(clock.origin + '/api/auth/login', {
    headers: { Origin: clock.origin }, data: { username: 'yeseo', password: 'e2e-only-password-2026' },
  });
  expect(login.status()).toBe(200);
  await page.goto(clock.origin + '/#/play/vault/2026-10-30:1');
  const report = page.getByRole('dialog', { name: '금고 털기 사건 보고서' }), sure = page.getByRole('dialog', { name: '금액 확정' });
  await report.getByRole('button', { name: '확인' }).click();
  await expect(report).toHaveCount(0);
  // The address is still the report's, but this is no tab: only the page's own bar is at the bottom.
  await expect(page.locator('.tabbar')).toBeHidden();
  const amount = page.getByLabel('얼마를 챙길까요?');
  await amount.fill('3000');
  const button = (await page.getByRole('button', { name: '3,000G 챙기기' }).boundingBox())!;
  for (const y of [2, button.height / 2, button.height - 2]) {
    await page.mouse.click(button.x + button.width / 2, button.y + y);
    await expect(sure).toContainText('3,000G');
    await sure.getByRole('button', { name: '다시 고르기' }).click();
    await expect(sure).toHaveCount(0);
    await expect(amount).toHaveValue('3,000');
  }
  await expect(page.locator('.vault-page')).toBeVisible();
});

test('금고 털기 keeps a real entry secret until close and pays once on a shared server clock', async ({ page, request }) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', err => errors.push(err.message));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const clock = await ServerClock.attach(page, servers, INSTANTS, true);
  await page.goto(clock.origin + '/');
  await page.getByLabel('아이디', { exact: true }).fill('min');
  await page.getByLabel('비밀번호', { exact: true }).fill('e2e-only-password-2026');
  await page.getByRole('button', { name: '예굼방 들어가기' }).click();
  await expect(page.locator('.room-name')).toContainText('min님');
  const tile = page.locator('.todo-vault');
  await expect(tile).toContainText('17,500G');
  await expect(tile).toContainText('16시 마감');
  await tile.click();
  await expect(page).toHaveURL(/#\/play\/vault$/);
  await expect(page.locator('.vault-breakdown')).toContainText('1번째 이월 10,000G');
  await expect(page.locator('.vault-demo')).toHaveCount(0);

  // The separate request fixture has an independent cookie jar. This player
  // never enters and must see exactly the same response until the hour ends.
  const login = await request.post(clock.origin + '/api/auth/login', {
    headers: { Origin: clock.origin }, data: { username: 'siwon', password: 'e2e-only-password-2026' },
  });
  expect(login.status()).toBe(200);
  const observe = async () => {
    const response = await request.get(clock.origin + '/api/vault');
    expect(response.status()).toBe(200);
    return response.json() as Promise<VaultResponse>;
  };
  const before = await observe();
  expect(before.viewerId).toBe('e2e-siwon');
  expect(before.summary.mine).toBeNull();
  const gold = (await clock.get<BootstrapResponse>('/api/bootstrap')).user.gold;
  await page.getByLabel('얼마를 챙길까요?').fill('12345');
  await page.getByRole('button', { name: '12,345G 챙기기' }).click();
  await page.getByRole('dialog', { name: '금액 확정' }).getByRole('button', { name: '확정하기' }).click();
  await expect(page.locator('.vault-sealed')).toContainText('12,345G');
  await expect(page.locator('.vault-form')).toHaveCount(0);
  expect(await observe()).toEqual(before);
  await page.reload();
  await expect(page.locator('.vault-sealed')).toContainText('12,345G');
  expect((await clock.get<BootstrapResponse>('/api/bootstrap')).user.gold).toBe(gold);

  // Keep the tab open across the deadline. Its own timer must show the report.
  await clock.advanceTo(1);
  const report = page.getByRole('dialog', { name: '금고 털기 사건 보고서' });
  await expect(report).toBeVisible({ timeout: 15_000 });
  await expect(report.locator('.is-mine')).toContainText('획득 12,345G');
  await expect(report.locator('.vault-carry')).toContainText('5,155G');
  await report.getByRole('button', { name: '확인' }).click();
  await expect(page.locator('.vault-stage')).toContainText('오늘 영업은 끝났어요');
  await expect(page.locator('.vault-page .game-toolbar .gold')).toContainText((gold + 12_345).toLocaleString('ko-KR'));
  expect((await observe()).history[0]).toMatchObject({ id: '2026-10-30:2', paid: 12_345, carryOut: 5_155,
    entries: [{ userId: 'e2e-min', displayName: 'min', amount: 12_345, payout: 12_345 }] });
  await page.getByRole('button', { name: '최근 사건 보고서 보기' }).click();
  await expect(report).toBeVisible();
  const after = await clock.get<BootstrapResponse>('/api/bootstrap');
  expect(after.user.gold).toBe(gold + 12_345);
  expect(after.ledger.filter(row => row.reason === '금고 털기 성공')).toHaveLength(1);
  await report.getByRole('button', { name: '확인' }).click();
  // An older notification opens the matching incident, not the latest one.
  await page.evaluate(() => { location.hash = '/play/vault/2026-10-30:1'; });
  await expect(report).toContainText('아무도 털지 않았습니다');
  await expect(report.locator('.vault-carry')).toContainText('10,000G');
  expect(errors).toEqual([]);
});
