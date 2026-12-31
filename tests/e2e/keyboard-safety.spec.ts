import { expect, test, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block', reducedMotion: 'reduce' });
test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', route => route.abort());
});

async function startRace(page: Page, action: string) {
  await page.clock.install();
  await page.goto('/#/preview/olympics/sprint');
  const start = page.getByRole('button', { name: action, exact: true });
  await expect(start).toBeVisible();
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 5_000));
  await start.click();
  await expect(page.locator('.sprint-button')).toBeVisible();
  await page.clock.runFor(600); // Past the guard against accidental taps, before the gun.
}

test('100m 달리기에서 나가기와 소리 버튼은 Enter와 Space로 눌러도 부정 출발이 아니다', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await startRace(page, '오전 경기 시작하기');
  const exit = page.locator('.play-close'), sound = page.locator('.play-icon-button');
  const stage = page.locator('.is-sprint'), run = page.locator('.sprint-button');
  const leave = page.getByRole('dialog', { name: '지금 나가면 기록이 없어요' });
  for (const key of ['Enter', 'Space']) {
    const muted = await sound.getAttribute('aria-pressed') === 'false';
    await sound.press(key);
    await expect(sound).toHaveAttribute('aria-pressed', String(muted));
    await exit.press(key);
    await expect(leave).toBeVisible();
    await leave.getByRole('button', { name: '계속하기' }).press('Enter');
    await expect(leave).toHaveCount(0);
    await page.clock.runFor(600);
    await expect(stage).toHaveAttribute('data-state', 'ready');
    await expect(page.locator('.sprint-timing')).not.toContainText('경고');
  }
  await page.clock.fastForward(4_500);
  await expect(stage).toHaveAttribute('data-state', 'running');
  await sound.press('Enter');
  await page.clock.runFor(200);
  const progress = page.locator('.sprint-track i');
  await expect(progress).toHaveCSS('width', '0px');
  await run.press('Space');
  await page.clock.runFor(200);
  await expect(progress).not.toHaveCSS('width', '0px');
});

test('100m 달리기에서 경기장 단축키는 유지되고 연습 재시작도 키보드로 된다', async ({ page }) => {
  await startRace(page, '연습');
  await page.keyboard.press('Enter');
  const warning = page.getByRole('dialog', { name: '너무 빨리 눌렀어요' });
  await expect(warning).toBeVisible();
  await warning.getByRole('button', { name: '다시 준비하기' }).press('Enter');
  await expect(warning).toHaveCount(0);
  await page.clock.runFor(600);
  await page.locator('.sprint-button').press('Enter');
  await page.clock.runFor(1_000);
  await page.getByRole('button', { name: '한 번 더 연습하기' }).press('Enter');
  await expect(page.locator('.is-sprint')).toHaveAttribute('data-state', 'ready');
  await expect(page.locator('.sprint-timing')).not.toContainText('경고');
});

async function drawOne(page: Page) {
  await page.clock.setFixedTime(new Date('2026-10-30T00:00:00Z'));
  await page.goto('/#/preview/shop/tag');
  await page.getByRole('button', { name: /^뽑기 · 뽑기권 1장/ }).press('Enter');
  await page.getByRole('dialog', { name: '구매 확인' }).getByRole('button', { name: '뽑기', exact: true }).press('Enter');
  const result = page.getByRole('dialog', { name: '새 별명 태그를 뽑았어요' });
  await expect(result.getByRole('button', { name: '보관하기' })).toBeFocused();
  return result;
}

test('별명 태그를 뽑은 뒤 Enter로 보관하고 인벤토리에서 버리기를 취소할 수 있다', async ({ page }) => {
  const result = await drawOne(page);
  const text = await result.locator('.nick-tag').innerText();
  await page.keyboard.press('Enter');
  await expect(result).toHaveCount(0);
  await page.getByRole('tab', { name: '인벤토리 1' }).click();
  await page.locator('.tag-more').click();
  const discard = page.getByRole('button', { name: '버리기', exact: true });
  await discard.press('Enter');
  const confirm = page.getByRole('dialog', { name: '별명 태그 버리기' });
  await expect(confirm).toContainText(text);
  await expect(confirm.getByRole('button', { name: '취소' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(discard).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('.tag-more')).toBeFocused();
  await expect(page.locator('.tag-item')).toContainText(text);
});

test('뽑기 결과를 Escape로 닫아도 태그가 보관된다', async ({ page }) => {
  const result = await drawOne(page);
  const text = await result.locator('.nick-tag').innerText();
  await page.keyboard.press('Escape');
  await expect(result).toHaveCount(0);
  await page.getByRole('tab', { name: '인벤토리 1' }).click();
  await expect(page.locator('.tag-item')).toContainText(text);
});

test('뽑기 결과에서 태그를 버리려면 등급과 이름을 보고 한 번 더 확인한다', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const result = await drawOne(page);
  const text = await result.locator('.nick-tag').innerText();
  const grade = (await result.locator('.tag-draw-grade').innerText()).split(' · ')[0]!;
  const discard = result.getByRole('button', { name: '버리기', exact: true });
  await discard.press('Enter');
  const confirm = page.getByRole('dialog', { name: '별명 태그 버리기' });
  await expect(confirm.getByRole('button', { name: '취소' })).toBeFocused();
  await expect(confirm).toContainText(grade + ' · ' + text);
  await page.keyboard.press('Enter');
  await expect(confirm).toHaveCount(0);
  await expect(discard).toBeFocused();
  await discard.click();
  await confirm.getByRole('button', { name: '태그 버리기' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('tab', { name: '인벤토리 0' })).toBeVisible();
  await expect(page.getByRole('region', { name: '등급별 확률' })).toContainText('오늘 1 /');
});
