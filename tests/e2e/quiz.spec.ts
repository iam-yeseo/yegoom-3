import { expect, test, type Page } from '@playwright/test';

// 벼락퀴즈대회 in the serverless preview, page by page.
test.use({ serviceWorkers: 'block' });
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const option = (page: Page, text: string) => page.locator('.quiz-option', { hasText: text });

test.beforeEach(async ({ page }) => {
  // The sample round opened at 14:10 and closes at 14:20.
  await page.clock.install({ time: new Date('2026-12-14T05:11:20Z') });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => localStorage.setItem('yegoom3:launch-gift-seen', '1'));
  await page.route('**/api/**', route => route.abort());
});

test('from home: the lobby hides the question, one answer is sealed, and the result opens when the round closes', async ({ page }) => {
  await page.goto('/#/preview');
  const todo = page.locator('.todo-quiz');
  await expect(todo).toContainText('720G · 14시 20분 마감');
  await todo.click();
  await expect(page).toHaveURL(/#\/preview\/play\/quiz$/);
  const lobby = page.getByRole('region', { name: '열린 문제' });
  await expect(lobby).toContainText('지난 문제의 480G가 넘어와 더 커졌어요');
  await expect(lobby.locator('.fact-row')).toContainText('12점');
  await expect(lobby).toContainText('두 명이 도전했어요');
  await expect(page.locator('.quiz-page')).not.toContainText('햇빛이');
  await button(page, '게임 방법과 보상').click();
  await expect(page.getByRole('dialog')).toContainText('점수 6·12·18점');
  await page.keyboard.press('Escape');

  await button(page, '문제 풀기').click();
  await expect(page).toHaveURL(/\/play\/quiz\/solve$/);
  await expect(page.locator('.quiz-question')).toContainText('햇빛이 태양을 떠나');
  await expect(button(page, '보기를 골라 주세요')).toBeDisabled();
  // Leaving does not stop the clock.
  await button(page, '뒤로 가기').click();
  await page.clock.runFor(6_000);
  await expect(page.locator('.quiz-strip')).toContainText(/1[1-4]초 남았어요/);
  await button(page, '이어서 풀기').click();
  await expect(page.locator('.quiz-clock')).toContainText(/(1[0-4]|9)초 남았어요/);
  await option(page, '약 1분').click();
  await expect(button(page, '2번으로 정답 내기')).toBeEnabled();
  await page.keyboard.press('ArrowDown');
  await button(page, '3번으로 정답 내기').click();

  await expect(page).toHaveURL(/\/play\/quiz$/);
  const mine = page.getByRole('region', { name: '내 도전' });
  await expect(mine).toContainText('답을 냈어요');
  await expect(page.locator('.quiz-page')).toContainText('맞았는지는 14시 20분에 알려드려요');
  await expect(option(page, '약 8분 20초')).toContainText('내 답');
  await expect(page.locator('.quiz-page')).not.toContainText('해설');
  await expect(button(page, /문제 풀기|이어서 풀기/)).toHaveCount(0);

  await page.clock.fastForward('10:00');
  const result = page.getByRole('dialog', { name: '정답이에요!' });
  await expect(result).toContainText('두 명이 720G를 나눠 360G와 6점을 받았어요.');
  await result.getByRole('button', { name: '해설 보기' }).click();
  await expect(page).toHaveURL(/\/play\/quiz\/2026-12-14:0900$/);
  await expect(page.locator('.page-hero')).toContainText('내가 받은 상금');
  await expect(option(page, '약 8분 20초')).toContainText('내 답 · 정답');
  await expect(page.locator('.quiz-why')).toContainText('500초');
  await expect(page.getByRole('region', { name: '참가자' }).getByRole('listitem')).toHaveCount(3);
  await expect(page.locator('.quiz-page .gold')).toContainText('12,840');
  await button(page, '뒤로 가기').click();
  await expect(page.getByRole('region', { name: '직전 문제' })).toContainText('햇빛이');
});

test('20 seconds without an answer count as not solved, and an unclaimed prize rolls over', async ({ page }) => {
  await page.goto('/#/preview/play/quiz');
  await button(page, /지금 마감하기/).click();
  // I did not try, so nothing opens over the page.
  await expect(page.getByRole('region', { name: '직전 문제' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await button(page, /다음 문제 열기/).click();
  await button(page, '문제 풀기').click();
  await option(page, '절규').click();
  await expect(page.locator('.quiz-clock')).toContainText(/(20|1\d)초 남았어요/);
  await page.clock.runFor(21_000);
  await expect(page).toHaveURL(/\/play\/quiz$/);
  await expect(page.getByRole('region', { name: '내 도전' })).toContainText('시간 안에 답을 내지 못했어요');
  await expect(page.locator('.quiz-page')).toContainText('이번 문제는 안 푼 걸로 남아요');
  // There is no second go, not even by the address.
  await page.goto('/#/preview/play/quiz/solve');
  await expect(page).toHaveURL(/\/play\/quiz$/);
  await button(page, /지금 마감하기/).click();
  await expect(page.getByRole('dialog', { name: '시간 안에 답을 내지 못했어요' })).toContainText('다음 문제에 얹혀요');
  await button(page, '닫기').click();
  await expect(page.locator('.page-hero')).toContainText('다음 문제에 얹힐 상금');
  await expect(page.getByRole('region', { name: '참가자' })).toContainText('맞힌 사람이 없어서 상금이 다음 문제로 넘어가요');
  await expect(page.getByRole('region', { name: '참가자' })).toContainText('답 없음 · 시간 초과');
  const carried = await page.locator('.page-hero strong').innerText();
  await button(page, /다음 문제 열기/).click();
  await expect(page.locator('.quiz-carry')).toContainText(`${carried.replace(/\s/g, '')}가 넘어와`);
});

test('an earlier question opens from the list and stays readable at 320px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/#/preview/play/quiz');
  const past = page.getByRole('region', { name: '지난 문제' });
  await expect(past.locator('.quiz-past')).toHaveCount(3);
  await past.getByRole('button', { name: '1개 더 펼치기' }).click();
  await expect(past.locator('.quiz-past')).toHaveCount(4);
  await past.locator('.quiz-past', { hasText: '아테네' }).click();
  await expect(page).toHaveURL(/\/play\/quiz\/2026-12-13:1320$/);
  await expect(option(page, '금')).toContainText('내 답');
  await expect(option(page, '은')).toContainText('정답');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await button(page, '뒤로 가기').click();
  await button(page, '문제 풀기').click();
  // The clock stays under the header while the options scroll.
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await expect(page.locator('.quiz-clock')).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
