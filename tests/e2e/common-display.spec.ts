import { mkdir } from 'node:fs/promises';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import type { BootstrapResponse } from '../../shared/types';
import { openEditor, openRecords } from './profile-steps';

const NOW = '2026-10-30T00:00:00Z';
// UTC is still October 29 here; displayed dates and clocks must remain KST.
test.use({ timezoneId: 'America/Los_Angeles' });
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(NOW));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setExtraHTTPHeaders({ 'CF-Connecting-IP': '192.0.2.22' });
});

async function navigate(page: Page, path: string) {
  await page.evaluate(value => { location.hash = value; }, path);
}

async function captureWidths(page: Page, name: string, info: TestInfo, modal = false) {
  await mkdir('docs/screenshots', { recursive: true });
  for (let i = 0; i < 5 && await page.locator('.announcement-banner').count(); i++) {
    await page.locator('.announcement-close').click();
  }
  await expect(page.locator('.announcement-banner')).toHaveCount(0);
  for (const width of [390, 560]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(() => document.fonts.ready);
    await expect.poll(() => page.locator('img').evaluateAll(images => images
      .filter(image => image.getBoundingClientRect().height > 0)
      .every(image => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0))).toBe(true);
    await page.evaluate(() => Promise.all(document.getAnimations()
      .filter(animation => animation.effect?.getTiming().iterations !== Infinity)
      .map(animation => animation.finished.catch(() => {}))));
    await expect(page.locator('.fx-toast')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), `${name} at ${width}px`).toBe(false);
    if (!modal) await page.evaluate(() => scrollTo(0, 0));
    const path = `docs/screenshots/update-pr1-${name}-${width}.png`;
    await page.screenshot({ path, fullPage: !modal, animations: 'disabled' });
    await info.attach(`${name}-${width}px`, { path, contentType: 'image/png' });
  }
}

test('preview names, dates and second-precision results share the display rules without an API', async ({ page }, info) => {
  const requests: string[] = [];
  await page.route('**/api/**', route => {
    requests.push(route.request().url());
    return route.abort();
  });
  await page.goto('/#/preview');
  await expect(page.locator('.room-name').filter({ hasText: 'yeseo님' })).toBeVisible();
  await captureWidths(page, 'preview-home', info);
  // Only the three things that end first are unfolded.
  await page.getByRole('region', { name: '지금 할 일' }).getByRole('button', { name: /더 펼치기/ }).click();
  await expect(page.locator('.todo-wake')).toContainText('10시 30분 마감');

  await navigate(page, '/preview/game/offwork');
  await expect(page.locator('.answer-number')).toHaveText('18:12:30');
  await expect(page.locator('.result-list .person-text strong')).toHaveText(['yeseo', 'min']);
  await expect(page.locator('.result-list .person-row').first()).toHaveClass(/is-me/);
  await expect(page.locator('.result-list .prediction-value')).toHaveText(['18:12:45', '18:13:31']);
  await expect(page.locator('.prediction-history .tab-card-head span')).toHaveText('10월 29일 · 정답 18:02:30');
  await captureWidths(page, 'preview-prediction-result', info);

  await navigate(page, '/preview/play/kuji');
  await page.getByRole('button', { name: /^A상 보상 보기/ }).click();
  const dialog = page.getByRole('dialog', { name: 'A상 보상', exact: true });
  await expect(dialog).toBeVisible();
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');
  await captureWidths(page, 'preview-kuji-modal', info, true);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('');
  expect(requests).toEqual([]);
});

test('nickname values remain raw while sentences retain the honorific and ranking labels omit it', async ({ page }) => {
  await page.goto('/#/preview/profile');
  await openEditor(page);
  const nickname = page.getByLabel('닉네임', { exact: true });
  await expect(nickname).toHaveValue('yeseo');
  await expect(page.locator('.profile-summary h1')).toHaveText('yeseo님');
  // A literal nickname ending in 님 is still a raw name, not preformatted text.
  await nickname.fill('별님');
  await page.getByRole('button', { name: '닉네임 저장', exact: true }).click();
  await expect(page.locator('.fx-toast').filter({ hasText: '닉네임을 저장했어요.' })).toBeVisible();
  // Saving closes the sheet; the row and the sheet both keep the raw name.
  await expect(nickname).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^프로필 사진과 닉네임/ })).toContainText('별님');
  await openEditor(page);
  await expect(nickname).toHaveValue('별님');
  await page.keyboard.press('Escape');
  await expect(page.locator('.profile-summary h1')).toHaveText('별님님');
  await navigate(page, '/preview');
  await expect(page.locator('.room-name').filter({ hasText: '별님님' })).toBeVisible();
  await expect(page.locator('.ranking-preview-main strong')).toContainText(['siwon', '별님', 'min', 'soeun']);
  await navigate(page, '/preview/ranking');
  await expect(page.locator('.podium-name')).toHaveText(['별님', 'siwon', 'min']);
  await expect(page.locator('.daily-card .tab-card-head span')).toHaveText('별님');
  await navigate(page, '/preview/game/offwork');
  await expect(page.locator('.result-list .person-text strong').first()).toHaveText('별님');
  await expect(page.locator('.page-hero')).toContainText('siwon님이 퇴근했어요');
});

test('authenticated names and ISO ledger timestamps use the same KST display rules', async ({ page }, info) => {
  await page.goto('/');
  const username = page.getByLabel('아이디', { exact: true });
  await username.fill('min');
  await expect(username).toHaveValue('min');
  await page.getByLabel('비밀번호', { exact: true }).fill('e2e-only-password-2026');
  await page.getByRole('button', { name: '예굼방 들어가기', exact: true }).click();
  await expect(page.locator('.home')).toBeVisible();
  const response = await page.request.get('/api/bootstrap');
  expect(response.ok()).toBe(true);
  const data = await response.json() as BootstrapResponse;
  await navigate(page, '/profile');
  await expect(page.locator('.profile-summary h1')).toHaveText(`${data.user.displayName}님`);
  await openEditor(page);
  await expect(page.getByLabel('닉네임', { exact: true })).toHaveValue(data.user.displayName);
  await page.keyboard.press('Escape');
  await openRecords(page);
  const gold = data.ledger.filter(entry => entry.currency === 'gold');
  expect(gold.length).toBeGreaterThan(0);
  const times = gold.map(entry => {
    const kst = new Date(Date.parse(entry.createdAt) + 9 * 60 * 60 * 1000).toISOString();
    const day = kst.slice(0, 10) === '2026-10-30' ? '오늘' : kst.slice(0, 10) === '2026-10-29' ? '어제' : `${Number(kst.slice(5, 7))}월 ${Number(kst.slice(8, 10))}일`;
    return `${day} ${kst.slice(11, 13)}시 ${kst.slice(14, 16)}분`;
  });
  await expect(page.locator('.ledger-card .history-text small')).toHaveText(times);
  // The fixture has midnight-UTC activity; it must show 09시 rather than the browser's 17시.
  expect(times.some(time => time.endsWith('09시 00분'))).toBe(true);
  await captureWidths(page, 'authenticated-profile', info);
});
