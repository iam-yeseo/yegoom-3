import { expect, test, type Locator, type Page } from '@playwright/test';
import type { ClawCollection, ClawResponse } from '../../shared/types';
import { startClockServers, type ClockServers } from './clock-servers';
import { catchIt, machineWith, one, pair, rest, some } from './doll-machine';
import { workerStartupTimeout } from './fixture-timeouts';

// 인형 도감, the results and the odds (승인한 시안 D01~D04). The machine and what it brings up are fixed here; that the
// Worker draws, counts and answers this way is in tests/claw-collection.test.ts.
const PORT = 8876, base = `http://localhost:${PORT}`;
let servers: ClockServers | undefined;
test.beforeAll(async ({}, info) => {
  info.setTimeout(workerStartupTimeout);
  servers = await startClockServers('doll-collection', PORT, ['2026-10-30T00:00:00Z'], 'admin-console');
});
test.afterAll(async () => { await servers?.stop(); });
test.use({ baseURL: base, serviceWorkers: 'block', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });
const dialog = (page: Page, name?: string | RegExp) => page.getByRole('dialog', { name, exact: true });
const band = (page: Page) => page.locator('.claw-grades li');
const machine = (page: Page) => page.locator('.claw-cabinet');
const card = (page: Page, name: RegExp) => page.locator('.doll-cards').getByRole('button', { name });
const inside = async (page: Page, part: Locator, what: string) => {
  const box = (await part.boundingBox())!, { width, height } = page.viewportSize()!;
  expect(box.x, what).toBeGreaterThanOrEqual(0); expect(box.y, what).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width, what).toBeLessThanOrEqual(width + .5); expect(box.y + box.height, what).toBeLessThanOrEqual(height + .5);
};
/** How many pixels of the machine have the colour of a grade. */
const painted = (page: Page, [red, green, blue]: readonly [number, number, number]) => page.locator('.claw-glass canvas').evaluate((node, colour) => {
  const canvas = node as HTMLCanvasElement, { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
  let n = 0;
  for (let i = 0; i < data.length; i += 4) if (colour.every((part, k) => Math.abs(data[i + k]! - part) < 16)) n++;
  return n;
}, [red, green, blue]);
const GOLD = [242, 182, 50] as const, VIOLET = [155, 122, 232] as const, BLUE = [94, 155, 230] as const;

test('the machine shows the grades of what lies in it, and nothing lies over it during a play', async ({ page }) => {
  await machineWith(page, base, { board: rest(1, 8, 12, 15, 2, 1) });
  await expect(band(page)).toHaveText(['일반 3', '희귀 1', '영웅 1', '전설 1']);
  for (const colour of [GOLD, VIOLET, BLUE]) await expect.poll(() => painted(page, colour)).toBeGreaterThan(40);
  await expect(button(page, /^인형 도감, 15종 가운데 9종/)).toHaveText('도감 9/15');
  await button(page, '뽑기 시작').click();
  await expect(machine(page)).toHaveAttribute('data-state', 'ready');
  await expect(page.locator('.claw-book')).toHaveCount(0);
  await expect(button(page, '게임 규칙과 확률')).toBeDisabled();
  await button(page, '집게 내리기').click();
  await expect(dialog(page)).toBeVisible();
  await button(page, '확인').click();
  await expect(page.locator('.claw-book')).toBeVisible();
  await expect(button(page, '게임 규칙과 확률')).toBeEnabled();
});

test('grades that are not in the machine leave no colour behind', async ({ page }) => {
  await machineWith(page, base, { board: rest(1, 2, 3) });
  await expect(band(page)).toHaveText(['일반 3', '희귀 0', '영웅 0', '전설 0']);
  await expect(page.locator('.claw-glass canvas')).toHaveAccessibleName(/인형 3개/);
  for (const colour of [GOLD, VIOLET, BLUE]) expect(await painted(page, colour)).toBeLessThan(20);
});

test('the rules say the odds of every grade and every doll, on two pages of a phone', async ({ page }) => {
  await machineWith(page, base, { board: rest(1, 2) });
  const open = button(page, '게임 규칙과 확률');
  await open.focus();
  await page.keyboard.press('Enter');
  const rules = dialog(page, '게임 규칙과 확률');
  await expect(rules.locator('[data-grade] ~ *, tr, [role=row]').first()).toBeVisible();
  for (const text of ['75%', '9.375%', '20%', '4.5%', '2.25%', '0.5%', '실제로 뽑으려면 집게로 꺼내야 해요', '약 14%', '등급이 높아도 점수와 골드는 같아요']) await expect(rules).toContainText(text);
  await button(page, '인형 15종 확률 보기').click();
  const odds = dialog(page, '인형 15종 확률');
  await expect(odds.locator('li')).toHaveCount(15);
  await expect(odds.locator('li').first()).toContainText('간호사 치이카와');
  await expect(odds.locator('li').last()).toContainText('의사 해달');
  // Escape goes back one page, then closes, and the button that opened it is in hand again.
  await page.keyboard.press('Escape');
  await expect(rules).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await expect(open).toBeFocused();
});

test('the book counts, filters and tells of every doll, and goes back to where it was opened', async ({ page }) => {
  await machineWith(page, base, { board: rest(1, 2) });
  const pictures: string[] = [];
  page.on('request', request => { if (request.url().includes('/claw/dolls/')) pictures.push(request.url()); });
  await page.evaluate(() => scrollTo(0, 24));
  const from = await page.evaluate(() => scrollY);
  await button(page, /^인형 도감/).click();
  await expect(page.getByRole('heading', { name: '인형 도감' })).toBeVisible();
  const summary = page.getByRole('region', { name: '모은 인형' });
  for (const text of ['9/15', '수집률 60%', '총 21개', '일반 5/8', '희귀 2/4', '영웅 2/2', '전설 0/1']) await expect(summary).toContainText(text);
  const clinic = page.getByRole('region', { name: '치이카와 클리닉 1탄' });
  await expect(clinic.getByRole('heading', { name: '치이카와 클리닉 1탄' })).toBeVisible();
  await expect(clinic.locator('.doll-cards li')).toHaveCount(15);
  expect(await page.locator('.doll-cards button').evaluateAll(all => all.map(node => node.getAttribute('aria-label')))).toEqual(expect.arrayContaining(['간호사 치이카와, 일반, 3개', '4번 인형, 일반, 아직 못 만났어요', '15번 인형, 전설, 아직 못 만났어요']));
  // Each picture is asked for once, however many places show it.
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await expect.poll(() => page.locator('.doll-cards img').evaluateAll(all => all.filter(node => (node as HTMLImageElement).naturalWidth).length)).toBe(15);
  expect(new Set(pictures).size).toBe(pictures.length);

  await button(page, '희귀').click();
  await expect(button(page, '희귀')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.doll-cards button')).toHaveCount(4);
  await button(page, '전체').click();
  // Caught at half past midnight in Seoul: that is the day it says.
  const lion = card(page, /^간호사 시사/);
  await lion.click();
  await expect(dialog(page, '간호사 시사')).toContainText('2026년 10월 13일');
  await expect(dialog(page)).toContainText('지금까지 뽑은 수1개');
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await expect(lion).toBeFocused();
  await card(page, /^간호사 토끼/).click();
  await expect(dialog(page)).toContainText('기록 없음');
  await expect(dialog(page)).toContainText('날짜를 남기기 전에 만난 인형이에요');
  await button(page, '닫기').click();
  await card(page, /^15번/).click();
  await expect(dialog(page, '아직 못 만났어요')).toContainText('금색 테두리와 별 네 개');
  await expect(dialog(page)).not.toContainText('의사 해달');
  await button(page, '닫기').click();
  await page.locator('.game-toolbar').getByRole('button').first().click();
  await expect(machine(page)).toBeVisible();
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(from);
});

test('an empty book, a full one, and one that did not come', async ({ page }) => {
  await machineWith(page, base, { board: rest(1, 2), collection: { counts: {}, first: {} } });
  let answer: ClawCollection | null = { counts: {}, first: {} };
  await page.route('**/api/claw/collection', route => answer ? route.fulfill({ json: answer }) : route.fulfill({ status: 503, json: { error: '잠시 후 다시 시도해 주세요.' } }));
  await button(page, /^인형 도감, 15종 가운데 0종/).click();
  await expect(page.locator('.doll-cards .is-unmet')).toHaveCount(15);
  await expect(page.getByText('첫 인형을 만나러 가 볼까요?')).toBeVisible();
  await button(page, '인형 뽑으러 가기').click();
  await expect(machine(page)).toBeVisible();

  answer = null;
  await page.reload();
  await page.goto(`${base}/#/play/claw/dolls`);
  await expect(page.getByRole('alert')).toContainText('도감을 펼치지 못했어요');
  answer = { counts: Object.fromEntries(Array.from({ length: 15 }, (_, i) => [i + 1, 1])), first: {} };
  await button(page, '다시 불러오기').click();
  await expect(page.getByRole('region', { name: '모은 인형' })).toContainText('인형 15종을 모두 만났어요!');
  await expect(page.locator('.doll-cards .is-unmet')).toHaveCount(0);
  await expect(card(page, /^간호사 치이카와, /)).toHaveCount(1);
  await expect(card(page, /^간호사 치이카와 \(뒷모습\), /)).toHaveCount(1);
  await page.setViewportSize({ width: 320, height: 568 });
  expect(await page.locator('.doll-cards strong').evaluateAll(names => names.every(name => name.scrollWidth <= name.clientWidth))).toBe(true);
});

test('a hero met for the first time is new, and is in the book at once', async ({ page }) => {
  await machineWith(page, base, { board: [...one(12), ...rest(1, 2)], collection: { counts: { 1: 3 }, first: {} } });
  await catchIt(page);
  const won = dialog(page, '간호사 포셰트 갑옷상, 처음 만났어요!');
  await expect(won).toContainText('이번에 1개 · 지금까지 1개');
  await expect(won.locator('.doll-new')).toHaveCount(1);
  await expect(won.locator('.claw-result-rewards')).toHaveText('점수+1점골드+10G');
  await expect(button(page, '확인')).toBeFocused();
  await button(page, '도감 보기').click();
  await expect(card(page, /^간호사 포셰트 갑옷상, 영웅, 1개/)).toBeVisible();
  await expect(page.getByRole('region', { name: '모은 인형' })).toContainText('2/15');
  await page.locator('.game-toolbar').getByRole('button').first().click();
  // It was closed by going there. The machine waits for the next play.
  await expect(machine(page)).toHaveAttribute('data-state', 'idle');
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.locator('.claw-book')).toHaveText('도감 2/15');
});

test('the book still says how many are on show after another one was caught', async ({ page }) => {
  await machineWith(page, base, { board: [...one(1), ...rest(2, 3)], collection: { counts: { 1: 3 }, first: {}, shown: { 1: 1 } } });
  const says = async (caught: number, left: number) => {
    await card(page, /^간호사 치이카와,/).click();
    await expect(dialog(page).locator('dl > div').filter({ hasText: '지금까지' })).toHaveText(`지금까지 뽑은 수${caught}개`);
    await expect(dialog(page).locator('dl > div').filter({ hasText: '전시' })).toHaveText(['전시 중1개', `더 전시할 수 있어요${left}개`]);
    await page.keyboard.press('Escape');
  };
  await page.locator('.claw-book').click();
  await says(3, 2);
  await page.locator('.game-toolbar').getByRole('button').first().click();
  await catchIt(page);
  // The answer to the play is all that it hears of: the collection does not come again.
  await page.route('**/api/claw/collection', route => route.abort());
  await button(page, '도감 보기').click();
  await says(4, 3);
});

test('two dolls at once: each kind is told once, and clearing the machine adds its bonus', async ({ page }) => {
  await machineWith(page, base, { board: pair(4, 12), collection: { counts: { 12: 1 }, first: {} } });
  await catchIt(page);
  const won = dialog(page, '30개 모두 꺼냈어요!');
  await expect(won.locator('.claw-won li')).toHaveText([/간호사 포셰트 갑옷상.*이번 1개 · 지금까지 2개/, /간호사 치이카와 \(뒷모습\)NEW.*이번 1개 · 지금까지 1개/]);
  await expect(won.locator('.claw-result-rewards')).toHaveText('점수+7점골드+320G');
  await expect(won).toContainText('인형 2개 2점·20G + 클리어 5점·300G');
  await button(page, '새 판 보기').click();
  await expect(page.locator('.claw-status')).toContainText('새 인형 30개를 채웠어요');
});

test('two of one kind are one card, and only the first meeting is new', async ({ page }) => {
  await machineWith(page, base, { board: [...pair(9, 9), ...rest(1)] });
  await catchIt(page);
  const won = dialog(page, '한 번에 2개!');
  await expect(won.locator('.claw-won li')).toHaveText([/간호사 헌책방NEW.*이번 2개 · 지금까지 2개/]);
  await expect(won.locator('.claw-result-rewards')).toHaveText('점수+2점골드+20G');
});

test.describe('a legendary doll', () => {
  test('arrives over the whole screen, can be skipped, and says everything from its first moment on', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await machineWith(page, base, { board: [...one(15), ...rest(1, 2)] });
    await catchIt(page);
    const legend = page.locator('.claw-legend');
    await expect(legend).toHaveAttribute('data-arrived', 'false', { timeout: 15_000 });
    await expect(button(page, '건너뛰기')).toBeFocused();
    await expect(legend).toContainText('이번에 1개 · 지금까지 1개');
    await expect(legend.locator('.claw-result-rewards')).toHaveText('점수+1점골드+10G');
    await page.keyboard.press('Enter');
    await expect(dialog(page, '의사 해달, 처음 만났어요!')).toBeVisible();
    await expect(page.getByRole('heading', { name: '의사 해달, 처음 만났어요!' })).toBeFocused();
    await expect.poll(() => legend.boundingBox()).toEqual({ x: 0, y: 0, width: 390, height: 844 });
    // A second Enter does nothing: nobody leaves the screen by a key that was meant to skip.
    await page.keyboard.press('Enter');
    await expect(legend).toBeVisible();
    await button(page, '계속 뽑기').click();
    await expect(machine(page)).toHaveAttribute('data-state', 'idle');
  });
  test('stands still when motion is reduced, and comes with what fell beside it', async ({ page }) => {
    await machineWith(page, base, { board: pair(15, 4) });
    await catchIt(page);
    const legend = page.locator('.claw-legend');
    await expect(legend).toHaveAttribute('data-arrived', 'true');
    await expect(button(page, '건너뛰기')).toHaveCount(0);
    // A short fade is all that is left.
    await expect.poll(() => legend.evaluate(node => node.getAnimations({ subtree: true }).filter(each => each.playState === 'running').length), { timeout: 1000 }).toBe(0);
    await expect(legend.locator('.claw-won li')).toHaveText([/간호사 치이카와 \(뒷모습\)NEW/]);
    await expect(legend).toContainText('인형 2개 2점·20G + 클리어 5점·300G');
    await button(page, '전시하러 가기').click();
    await expect(page.locator('[data-room-stage]')).toBeVisible();
  });
  test('is shown when its answer was lost, and only once', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const { plays } = await machineWith(page, base, { board: [...one(15), ...rest(1, 2)], lost: 1 });
    await catchIt(page);
    await button(page, '결과 확인').click();
    const legend = page.locator('.claw-legend');
    // Nobody has seen it yet, whatever the server calls this answer.
    await expect(legend).toHaveAttribute('data-arrived', 'false', { timeout: 15_000 });
    await expect(legend.locator('.claw-legend-stage .doll-new')).toBeVisible();
    // The page goes away before the result is closed. It is still to be closed afterwards, but does not arrive again.
    await page.reload();
    await button(page, '결과 확인').click();
    await expect(legend).toHaveAttribute('data-arrived', 'true', { timeout: 15_000 });
    await expect(button(page, '건너뛰기')).toHaveCount(0);
    expect(new Set(plays.map(({ requestId }) => requestId)).size).toBe(1);
    await button(page, '도감 보기').click();
    await expect(card(page, /^의사 해달, 전설, 1개/)).toBeVisible();
  });
});

test('an operator tries the machine without a reward, and nothing enters a book', async ({ page }) => {
  const headers = { Origin: base, 'CF-Connecting-IP': '192.0.2.171' };
  expect((await page.request.post('/api/auth/login', { headers, data: { username: 'admin', password: 'e2e-only-password-2026' } })).status()).toBe(200);
  await page.goto('/#/play/claw');
  await expect(button(page, '테스트 시작')).toBeEnabled();
  const state = await (await page.request.get('/api/claw')).json() as ClawResponse;
  const played = await (await page.request.post('/api/claw/play', { headers, data: { requestId: 'browser-graded-admin-1', version: state.version, x: .5, stop: null, forceStrong: true } })).json() as ClawResponse;
  expect(played.result).toMatchObject({ caught: true, points: 0, gold: 0 });
  expect(played.result!.before).toBeUndefined();
  expect(await (await page.request.get('/api/claw/collection')).json()).toEqual({ counts: {}, first: {}, shown: {} });
  await button(page, /^인형 도감/).click();
  await expect(page.getByText('운영자 테스트로 뽑은 인형은 도감에 남지 않아요.')).toBeVisible();
  await expect(page.locator('.doll-cards .is-unmet')).toHaveCount(15);
});

for (const [width, height] of [[320, 568], [390, 844], [844, 390], [1024, 640], [1280, 800]] as const) {
  test(`at ${width}×${height} the machine, the book and the results are whole and in reach`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await machineWith(page, base, { board: pair(15, 4) });
    const wide = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(await wide()).toBeLessThanOrEqual(0);
    // The machine stays in reach with the controls below or to its right.
    const console = (await page.locator('.claw-console').boundingBox())!;
    for (const part of [machine(page), page.locator('.claw-grades'), button(page, '뽑기 시작')]) await inside(page, part, 'the machine');
    const cabinet = (await machine(page).boundingBox())!;
    if (width >= 1024 || width > height) expect(cabinet.x + cabinet.width).toBeLessThanOrEqual(console.x);
    else expect(cabinet.y + cabinet.height).toBeLessThanOrEqual(console.y + 1);
    for (const target of [page.locator('.claw-book'), button(page, '게임 규칙과 확률'), button(page, /^소리/)]) expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(44);

    await button(page, '게임 규칙과 확률').click();
    await inside(page, dialog(page), 'the rules');
    await expect(dialog(page)).toContainText('9.375%');
    await button(page, '닫기').click();
    await button(page, /^인형 도감/).click();
    await expect(page.locator('.doll-cards li')).toHaveCount(15);
    expect(await wide()).toBeLessThanOrEqual(0);
    if (width >= 1024) {
      const summary = (await page.locator('.doll-summary').boundingBox())!;
      const cards = (await page.locator('.doll-cards').boundingBox())!;
      expect(cards.x + cards.width).toBeLessThan(summary.x);
      const rows = await page.locator('.doll-cards li').evaluateAll(items => items.map(item => item.getBoundingClientRect().top));
      expect(rows.filter(top => top === rows[0])).toHaveLength(4);
      expect(new Set(rows).size).toBe(4);
    }
    for (const each of await page.locator('.doll-filter button').all()) {
      const box = (await each.boundingBox())!;
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    }
    await card(page, /^간호사 시사/).click();
    await inside(page, button(page, '마이룸에 전시하기'), 'the button of a doll');
    await button(page, '닫기').click();
    await page.locator('.game-toolbar').getByRole('button').first().click();

    await catchIt(page);
    await expect(dialog(page, '의사 해달, 처음 만났어요!')).toBeVisible();
    for (const name of ['전시하러 가기', '도감 보기', '새 판 보기']) {
      await inside(page, button(page, name), name);
      expect((await button(page, name).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    // The doll covers neither the stars nor the badges over it.
    const doll = (await page.locator('.claw-legend-doll').boundingBox())!, badges = page.locator('.claw-legend-stage .claw-legend-badges');
    if (await badges.isVisible()) { const box = (await badges.boundingBox())!; expect(doll.y).toBeGreaterThanOrEqual(box.y + box.height - 1); }
  });
}
