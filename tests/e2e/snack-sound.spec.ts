import { expect, test, type Page } from '@playwright/test';
import { snackMenus, type SnackResponse, type SnackSummary } from '../../shared/snack';
import { effects, heard, listen } from './heard';
import { signIn } from './room-account';

test.use({ serviceWorkers: 'block', isMobile: true, hasTouch: true });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const plays = (page: Page, ...list: string[]) => expect.poll(() => effects(page)).toEqual(list);
/** Long enough for a sound that should not come. */
const quiet = (page: Page) => page.waitForTimeout(500);
const table = (page: Page) => page.getByRole('table', { name: '배달 내역' });

async function open(page: Page) {
  await listen(page);
  await page.clock.setFixedTime(new Date('2026-12-28T18:00:00+09:00'));
  await page.route('**/api/**', route => route.abort());
  await page.goto('/#/preview/play/snack');
  await expect(page.locator('.snack-menu-row')).toHaveCount(5);
}
async function pick(page: Page, food: number, number: number) {
  await page.locator('.snack-menu-row').nth(food).click();
  const dialog = page.getByRole('dialog', { name: '카드 선택' });
  await dialog.locator('.snack-hand button').nth(number - 1).click();
  await expect(dialog).toHaveCount(0);
}

test('예기요 · cards, the receipt and every envelope are heard once, and a second look only as paper', async ({ page }) => {
  await open(page);
  await expect.poll(() => heard(page)).toMatchObject({ tracks: 1, running: 1, effects: [] });
  await pick(page, 0, 5);
  await plays(page, 'card');
  await pick(page, 1, 2);
  await pick(page, 1, 5);
  await plays(page, 'card', 'card', 'swap');
  // The card that is there already.
  await pick(page, 1, 5);
  await quiet(page);
  await plays(page, 'card', 'card', 'swap');
  await button(page, '한 번에 담기').click();
  await plays(page, 'card', 'card', 'swap', 'fill');
  await button(page, '주문서 확인하기').click();
  await button(page, '주문하기 · 무료').click();
  await expect(page.locator('.snack-received')).toContainText('주문번호 #');
  await plays(page, 'card', 'card', 'swap', 'fill', 'stamp');
  await button(page, '밤 9시로 건너뛰기').click();
  await expect(table(page).locator('.sealed')).toHaveCount(15);
  // Nobody has opened anything yet.
  await quiet(page);
  const before = ['card', 'card', 'swap', 'fill', 'stamp'];
  await plays(page, ...before);
  for (const name of ['첫 봉투 열기', '2점 봉투 열기', '3점 봉투 열기', '4점 봉투 열기', '5점 봉투 열기']) {
    await button(page, name).click();
    await quiet(page);
  }
  const all = [...before, 'envelope', 'point', 'envelope', 'point', 'envelope', 'point', 'envelope', 'point', 'envelope', 'finish'];
  await plays(page, ...all);
  await button(page, '같은 판 다시 보기').click();
  await button(page, '첫 봉투 열기').click();
  await quiet(page);
  await button(page, '결과 한 번에 보기').click();
  await quiet(page);
  await plays(page, ...all, 'envelope');
  await button(page, '야식 증시 보기').click();
  await button(page, '결과로 돌아가기').click();
  await button(page, '다음 날 메뉴 보기').click();
  await button(page, '지난 주문서').click();
  await page.getByRole('dialog').getByRole('button', { name: /12월 28일 주문서/ }).click();
  await quiet(page);
  expect(await heard(page)).toMatchObject({ tracks: 1, running: 1, effects: [...all, 'envelope'] });
});

test('예기요 · opening everything quickly leaves no sound of an earlier envelope behind', async ({ page }) => {
  await open(page);
  await button(page, '한 번에 담기').click();
  await button(page, '주문서 확인하기').click();
  await button(page, '주문하기 · 무료').click();
  await button(page, '밤 9시로 건너뛰기').click();
  await expect(table(page).locator('.sealed')).toHaveCount(15);
  await quiet(page);
  const start = (await effects(page)).length;
  // No button waits for what is moving.
  await page.evaluate(async () => {
    for (let i = 0; i < 5; i++) {
      document.querySelector<HTMLButtonElement>('.bottom-bar .primary-button')!.click();
      await new Promise(requestAnimationFrame);
    }
  });
  await expect(table(page).locator('.sealed')).toHaveCount(0);
  await quiet(page);
  expect((await effects(page)).slice(start)).toEqual(['envelope', 'envelope', 'envelope', 'envelope', 'envelope', 'finish']);
  await expect(table(page).locator('thead small')).toHaveText(['4점', '3점', '2점', '6점']);
});

test('예기요 · two switches that stay as they are left, and no file is asked for while both are off', async ({ page }) => {
  await open(page);
  const sounds = page.getByRole('button', { name: /^소리와 음악/ }), sheet = page.getByRole('dialog', { name: '소리와 음악' });
  await expect(sounds).toHaveAccessibleName('소리와 음악, 켜짐');
  await sounds.click();
  await sheet.getByRole('switch', { name: '배경음악' }).click();
  await expect.poll(async () => (await heard(page)).running).toBe(0);
  await sheet.getByRole('button', { name: '닫기' }).click();
  await expect(sounds).toHaveAccessibleName('소리와 음악, 효과음만 켜짐');
  await pick(page, 0, 5);
  await plays(page, 'card');
  await sounds.click();
  await sheet.getByRole('switch', { name: '효과음' }).click();
  await sheet.getByRole('button', { name: '닫기' }).click();
  await page.reload();
  await expect(sounds).toHaveAccessibleName('소리와 음악, 꺼짐');
  await pick(page, 0, 5);
  await quiet(page);
  expect(await heard(page)).toEqual({ effects: [], asked: [], tracks: 0, running: 0 });
  await sounds.click();
  await sheet.getByRole('switch', { name: '효과음' }).click();
  await plays(page, 'card');
});

const date = '2026-10-30', player = (userId: string, cards: number[]) => ({ userId, displayName: userId, cards, request: 0 });
/** The lowest menu is 5 · 5 · 3 · 3: nobody gets it. */
const orders = [player('e2e-min', [4, 3, 2, 1, 5]), player('e2e-siwon', [2, 4, 3, 1, 5]), player('c', [4, 2, 1, 5, 3]), player('d', [5, 2, 1, 4, 3])];
const day = (status: SnackSummary['status'], more: Partial<SnackResponse> = {}): SnackResponse => ({
  serverTime: status === 'open' ? `${date}T11:59:30Z` : `${date}T12:00:01Z`,
  summary: { roundDate: date, status, closesAt: `${date}T12:00:00Z`, nextOpenAt: '2026-11-01T15:00:00Z', ordered: true, players: status === 'cancelled' ? 1 : 4 },
  menus: snackMenus(date), mine: { cards: orders[0].cards, request: 0, orderNo: 1, orderedAt: `${date}T09:00:00Z` }, history: [], ...more,
});
const settled = () => day('closed', { history: [{ roundDate: date, menus: snackMenus(date), orders, market: [] }] });
/** Signed in, with these answers from the server instead of its own round. */
async function enter(page: Page, baseURL: string, address: string, answer: () => SnackResponse) {
  await listen(page);
  await signIn(page, baseURL, address, { room: null });
  await page.route('**/api/snack', route => route.fulfill({ json: answer() }));
  await page.goto('/#/play/snack');
  await expect(page.getByRole('heading', { name: '예기요', exact: true })).toBeVisible();
}

test('예기요 · nothing gives the result away before the server has settled it, nor before the cards have turned', async ({ page, baseURL }) => {
  let answer = day('open');
  await enter(page, baseURL!, '192.0.2.141', () => answer);
  await expect(button(page, '주문 수정')).toBeVisible();
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await quiet(page);
  await expect(table(page)).toHaveCount(0);
  await plays(page);
  answer = settled();
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(table(page).locator('.sealed')).toHaveCount(15);
  await quiet(page);
  await plays(page);
  const told = () => page.evaluate(async () => {
    document.querySelector<HTMLButtonElement>('.bottom-bar .primary-button')!.click();
    await new Promise(requestAnimationFrame);
    const words = () => [...document.querySelectorAll('.snack-table thead small, .snack-table tbody th small')].map(el => el.textContent).join(' ');
    const first = words();
    await new Promise(done => setTimeout(done, 450));
    return [first, words()];
  });
  const [closed, void1] = await told();
  expect(closed).toBe('0점 0점 0점 0점 5점 4점 3점 2점 1점');
  expect(void1).toBe('0점 0점 0점 0점 5점 4점 3점 2점 배달 취소');
  await plays(page, 'envelope', 'void');
  const [still, won] = await told();
  expect(still).toBe(void1);
  expect(won).toContain('0점 0점 2점 0점');
  await plays(page, 'envelope', 'void', 'envelope', 'point');
  await button(page, '결과 한 번에 보기').click();
  await plays(page, 'envelope', 'void', 'envelope', 'point', 'finish');
});

test('예기요 · a cancelled round and a weekend have no result to be heard', async ({ page, baseURL }) => {
  let answer = day('cancelled');
  await enter(page, baseURL!, '192.0.2.142', () => answer);
  await expect(page.getByText('오늘은 배달이 취소됐어요')).toBeVisible();
  await quiet(page);
  await plays(page);
  answer = { ...day('weekend'), menus: [], mine: null };
  await page.reload();
  await expect(page.getByText('토 · 일 정기 휴무')).toBeVisible();
  await quiet(page);
  await plays(page);
});

test('예기요 · with less motion a row is told at once, and is heard as before', async ({ page, baseURL }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await enter(page, baseURL!, '192.0.2.143', settled);
  await button(page, '첫 봉투 열기').click();
  await expect(table(page).locator('tbody tr').last()).toContainText('배달 취소', { timeout: 200 });
  await plays(page, 'envelope', 'void');
});
