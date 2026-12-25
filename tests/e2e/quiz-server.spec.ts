import { expect, test } from '@playwright/test';
import type { QuizResponse } from '../../shared/quiz';
import type { BootstrapResponse } from '../../shared/types';
import { releaseClock, ServerClock, startClockServers, type ClockServers } from './clock-servers';

// Three real Workers over one local D1: the question is open, 12 seconds later, and just closed.
const INSTANTS = ['2026-10-30T05:11:00Z', '2026-10-30T05:11:12Z', '2026-10-30T05:20:01Z'] as const;
let servers: ClockServers;
test.use({ serviceWorkers: 'block' });
test.beforeAll(async ({}, info) => {
  info.setTimeout(240_000);
  servers = await startClockServers('quiz', 8831, INSTANTS, 'quiz');
});
test.afterEach(async ({ page }) => { await releaseClock(page); });
test.afterAll(async () => { await servers?.stop(); });

test('벼락퀴즈대회 starts one clock, keeps answers sealed until the close and pays once', async ({ page, request }) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', err => errors.push(err.message));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const clock = await ServerClock.attach(page, servers, INSTANTS, true);
  // Another player, in a cookie jar of its own.
  const login = await request.post(clock.origin + '/api/auth/login', {
    headers: { Origin: clock.origin }, data: { username: 'siwon', password: 'e2e-only-password-2026' },
  });
  expect(login.status()).toBe(200);
  const observe = async () => {
    const response = await request.get(clock.origin + '/api/quiz');
    expect(response.status()).toBe(200);
    return response.json() as Promise<QuizResponse>;
  };

  await page.goto(clock.origin + '/');
  await page.getByLabel('아이디', { exact: true }).fill('min');
  await page.getByLabel('비밀번호', { exact: true }).fill('e2e-only-password-2026');
  await page.getByRole('button', { name: '예굼방 들어가기' }).click();
  await expect(page.locator('.room-name')).toContainText('min님');
  const gold = (await clock.get<BootstrapResponse>('/api/bootstrap')).user.gold;
  await expect(page.locator('.todo-quiz')).toContainText(/G · 14시 20분 마감/);
  await page.locator('.todo-quiz').click();
  await expect(page.locator('.quiz-stage')).toContainText('아직 아무도 안 열었어요');
  await expect(page.locator('.quiz-carry')).toContainText('480G가 넘어와');
  const total = (await observe()).summary.open!.total;
  expect(total).toBe(720);
  expect(JSON.stringify(await observe())).not.toContain('햇빛이');

  await page.getByRole('button', { name: '문제 풀기' }).click();
  await expect(page).toHaveURL(/#\/play\/quiz\/solve$/);
  await expect(page.locator('.quiz-question')).toContainText('햇빛이');
  // 12 of the 20 seconds go by on the server. Loading the page again does not win them back.
  await clock.advanceTo(1);
  await page.reload();
  await expect(page.locator('.quiz-clock')).toContainText(/(8|7|6) *초 남았어요/);
  await page.locator('.quiz-option', { hasText: '약 8분 20초' }).click();
  await page.getByRole('button', { name: '3번으로 정답 내기' }).click();
  await expect(page).toHaveURL(/#\/play\/quiz$/);
  await expect(page.locator('.quiz-stage')).toContainText('답을 냈어요');
  // The other player sees who has tried, never what was chosen.
  const seen = await observe();
  expect(seen.tried).toEqual([{ userId: 'e2e-min', displayName: 'min' }]);
  expect(seen.paper).toBeNull();
  expect((await clock.get<BootstrapResponse>('/api/bootstrap')).user.gold).toBe(gold);

  // The tab stays open across the close: its own timer brings the result.
  await clock.advanceTo(2);
  const result = page.getByRole('dialog', { name: '정답이에요!' });
  await expect(result).toContainText('통째로 받았어요', { timeout: 15_000 });
  await result.getByRole('button', { name: '해설 보기' }).click();
  await expect(page).toHaveURL(/#\/play\/quiz\/2026-10-30:1410$/);
  await expect(page.locator('.quiz-why')).toContainText('약 500초가 걸려요.');
  await expect(page.locator('.quiz-people')).toContainText('3번 · 정답 · 12초');
  await expect(page.locator('.quiz-page .gold')).toContainText((gold + total).toLocaleString('ko-KR'));
  expect((await observe()).history[0]).toMatchObject({ id: '2026-10-30:1410', winners: 1, answer: 2, entries: [{ userId: 'e2e-min', gold: total, points: 12, seconds: 12 }] });
  const after = await clock.get<BootstrapResponse>('/api/bootstrap');
  expect(after.user.gold).toBe(gold + total);
  expect(after.ledger.filter(row => row.reason === '벼락퀴즈대회 정답')).toHaveLength(2);

  // The notification opens the same question.
  await page.goto(clock.origin + '/#/notifications');
  await page.getByRole('button', { name: /벼락퀴즈/ }).first().click();
  await expect(page).toHaveURL(/#\/play\/quiz\/2026-10-30:1410$/);
  await expect(page.locator('.quiz-why')).toBeVisible();
  // The log of past questions needs no login and names nobody.
  const log = await request.get(clock.origin + '/api/quiz/archive.csv');
  expect(log.status()).toBe(200);
  expect(await log.text()).toContain('3. 약 8분 20초');
  expect(await log.text()).not.toMatch(/min|siwon/);
  expect(errors).toEqual([]);
});
