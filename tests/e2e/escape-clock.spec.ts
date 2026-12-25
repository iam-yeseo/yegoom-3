import { expect, test, type Page } from '@playwright/test';
import { formatClock, formatTime, score } from '../../shared/escape';
import { advance, button, go, guestApi, prologue, read, sign, state, talk, visit } from './escape-steps';

test.use({ serviceWorkers: 'block', hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
test.beforeEach(({ page }) => page.emulateMedia({ reducedMotion: 'reduce' }));

const clock = async (page: Page) => {
  const [m, s] = (await page.locator('.eg-time').textContent())!.split(':').map(Number);
  return m! * 60 + s!;
};
const hide = (page: Page, hidden: boolean) => page.evaluate(hidden => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  document.dispatchEvent(new Event('visibilitychange'));
}, hidden);

const checkpoint = (page: Page) => page.waitForRequest(request =>
  request.method() === 'POST' && request.url().endsWith(guestApi) && request.postDataJSON().type === 'clock');

test('the clock stays at the saved score throughout the last dialogue', async ({ page }) => {
  await advance(page, guestApi, 'chase', '느린손님');
  await page.goto('/escape/');
  await button(page, '이어하기').tap();
  await expect.poll(() => clock(page)).toBeGreaterThanOrEqual(1);
  await go(page, '지하 계단');
  await expect(talk(page)).toBeVisible();
  const { run } = await state(page, guestApi);
  expect(run?.finished).toEqual(expect.any(Number));
  const saved = score(run!);
  await expect(page.locator('.eg-time')).toHaveText(formatClock(saved));
  await page.waitForTimeout(2_100); // Leave the dialogue open for two timer ticks.
  await expect(page.locator('.eg-time')).toHaveText(formatClock(saved));
  await read(page);
  await expect(page.locator('.eg-final-time')).toContainText(formatTime(saved));
});

test('the clock runs only while the episode is on the screen, and that is what the server is told', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/escape/');
  await sign(page, '쉬는손님');
  await prologue(page);
  await visit(page, '현관문');
  await expect.poll(() => clock(page)).toBeGreaterThanOrEqual(2);

  // The front page is not the episode.
  let was = await clock(page);
  await button(page, '설정 및 나가기').tap();
  await expect(page.getByRole('dialog')).toContainText('나가 있는 동안에는 시간이 멈춰요.');
  const leaving = checkpoint(page);
  await button(page, '첫 화면으로').tap();
  const saved = (await leaving).postDataJSON();
  expect(saved.total).toBeGreaterThanOrEqual(was * 1000);
  await expect(button(page, '이어하기')).toBeVisible();
  await page.waitForTimeout(6_000);
  await button(page, '이어하기').tap();
  await expect(page.locator('.eg-courier')).toBeVisible();
  let is = await clock(page);
  expect(is).toBeGreaterThanOrEqual(was);
  expect(is - was).toBeLessThan(5);

  // Neither is another app, nor a page that is closed for a while.
  was = await clock(page);
  const hiding = checkpoint(page);
  await hide(page, true);
  expect((await hiding).postDataJSON()).toMatchObject({ id: saved.id, revision: saved.revision, total: expect.any(Number) });
  await page.waitForTimeout(5_000);
  await hide(page, false);
  is = await clock(page);
  expect(is - was).toBeLessThan(3);
  was = is;
  await page.goto('about:blank');
  await page.waitForTimeout(5_000);
  await page.goto('/escape/');
  await button(page, '이어하기').tap();
  await expect(page.locator('.eg-courier')).toBeVisible();
  is = await clock(page);
  expect(is).toBeGreaterThanOrEqual(was - 1);
  expect(is - was).toBeLessThan(4);

  // The next thing found tells the server how long it was, and nothing about the time away.
  // Its own clock stands still in browser tests: tests/escape.test.ts covers how it adds up.
  const request = page.waitForRequest(r => r.method() === 'POST' && r.url().includes('/api/escape/'));
  await visit(page, '신발장');
  const { total } = (await request).postDataJSON() as { total: number };
  expect(total / 1000).toBeGreaterThanOrEqual(is);
  expect(total / 1000 - is).toBeLessThan(6);
});

test('resuming from an already open front page picks up another device’s clock, even at the same revision', async ({ page }) => {
  // The regular E2E Worker freezes time. Supply only the two server readings here.
  const run = { id: 'handoff', revision: 3, played: 13_000, started: 1_000, finished: null, name: '나', seed: 33, known: [], hints: 0, tips: {} };
  await page.route('**' + guestApi, route => {
    const state = { run, now: 120_000, names: ['하린', '준호', '다온'], ranked: true, progress: { 101: { active: true, best: null } }, pages: {}, best: null, top: [] };
    return route.fulfill({ json: state });
  });
  await page.goto('/escape/');
  await expect(button(page, '이어하기')).toBeEnabled();
  run.played = 103_000;
  await button(page, '이어하기').tap();
  await expect.poll(() => clock(page)).toBeGreaterThanOrEqual(103);
  await expect.poll(() => clock(page)).toBeGreaterThanOrEqual(104);
  const leaving = checkpoint(page);
  await button(page, '설정 및 나가기').tap();
  await button(page, '첫 화면으로').tap();
  const { id, revision, active, total } = (await leaving).postDataJSON();
  expect({ id, revision }).toEqual({ id: run.id, revision: run.revision });
  expect(active).toBeGreaterThanOrEqual(1_000);
  expect(total).toBe(103_000 + active);
});

test('the clock holds the submitted score until the final response and ticks again on refusal', async ({ page }) => {
  const run = { id: 'final', revision: 13, played: 96_000, started: 1, finished: null, name: '나',
    seed: 1, known: [...'AFCDEGHIJKLM'], hints: 1, tips: {} };
  const state = { run, now: 240_000, names: ['하린', '준호', '다온'], ranked: true,
    progress: { 101: { active: true, best: null } }, pages: {}, best: null, top: [] };
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  let refused = false;
  await page.route('**' + guestApi, async route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: state });
    const action = route.request().postDataJSON();
    if (!refused) {
      refused = true;
      return route.fulfill({ status: 422, json: { error: { message: '다시 해 주세요.' } } });
    }
    await pending;
    return route.fulfill({ json: { ...state, pages: { N: [{ text: '도착!' }] },
      run: { ...run, played: action.total, revision: 14, finished: state.now, known: [...run.known, 'N'] } } });
  });
  await page.goto('/escape/');
  await button(page, '이어하기').tap();
  const stairs = page.locator('.hs-mark[aria-label="지하 계단"]');
  const submit = async () => {
    await expect(stairs).toBeEnabled();
    const sent = page.waitForRequest(r => r.method() === 'POST' && r.url().endsWith(guestApi) && r.postDataJSON().station === 'N');
    await stairs.evaluate(e => (e as HTMLElement).click());
    return score({ ...run, played: (await sent).postDataJSON().total });
  };
  const rejected = await submit();
  await expect.poll(() => clock(page)).toBeGreaterThan(Math.floor(rejected / 1000));
  const submitted = await submit();
  const timer = page.locator('.eg-time');
  try {
    await expect(timer).toHaveText(formatClock(submitted));
    await page.waitForTimeout(2_100);
    await expect(timer).toHaveText(formatClock(submitted));
  } finally { release(); }
  await expect(talk(page)).toBeVisible();
  await expect(timer).toHaveText(formatClock(submitted));
  await read(page);
  await expect(page.locator('.eg-final-time')).toContainText(formatTime(submitted));
});
