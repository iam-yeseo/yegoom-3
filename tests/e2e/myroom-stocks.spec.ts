import { expect, test, type Page } from '@playwright/test';
import type { StockMarketView, StockQuote } from '../../shared/stock-types';

test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, hasTouch: true });

const board = (page: Page) => page.getByRole('button', { name: '주식 전광판 보기' });
const dialog = (page: Page) => page.getByRole('dialog', { name: '주식 전광판' });
const headingToBoard = (page: Page) => page.getByText('주식 전광판으로 가는 중');
const stockRequest = 'GET /api/stock e2e-min';

async function preview(page: Page) {
  const requests: string[] = [];
  await page.route('**/api/**', route => {
    requests.push(route.request().url());
    return route.abort();
  });
  // Both sample holdings survived the simulated month on this trading day.
  await page.clock.setFixedTime(new Date('2026-12-09T03:00:00Z'));
  await page.goto('/#/preview/myroom');
  await expect(board(page)).toBeVisible();
  await page.locator('img[data-piece=stocks]').evaluate(img => (img as HTMLImageElement).decode());
  return requests;
}

/** The stage picks what is under the finger, so the tap goes to a point and not to the picture. */
async function touch(page: Page) {
  const { x, y, width, height } = (await board(page).boundingBox())!;
  await page.touchscreen.tap(x + width / 2, y + height / 2);
}

function quote(ticker: StockQuote['ticker'], held: number, price: number, costBasis: number): StockQuote {
  return {
    ticker, held, price, costBasis, prevClose: price, dayOpen: price, dayHigh: price, dayLow: price,
    status: 'listed', halted: false, warningSince: null, delistedOn: null, relistOn: null, version: 1,
  };
}

function market(...stocks: StockQuote[]): StockMarketView {
  return {
    market: {
      date: '2026-10-30', open: true, holiday: null, opensAt: '2026-10-30T00:00:00Z',
      closesAt: '2026-10-30T09:00:00Z', nextTickAt: '2026-10-30T00:10:00Z',
    },
    stocks, version: 'v1', pricesAt: '2026-10-30T00:00:00Z', news: [], closing: null, gold: 1000, canTrade: true, serverTime: '2026-10-30T00:00:00Z',
  };
}

async function signedIn(page: Page, baseURL: string, ...replies: (StockMarketView | 'error')[]) {
  const login = await page.request.post('/api/auth/login', {
    headers: { Origin: new URL(baseURL).origin, 'CF-Connecting-IP': '192.0.2.95' },
    data: { username: 'min', password: 'e2e-only-password-2026' },
  });
  expect(login.status()).toBe(200);
  const requests: string[] = [];
  await page.route(url => url.pathname === '/api/stock', route => {
    const request = route.request(), url = new URL(request.url());
    const reply = replies[requests.length];
    requests.push(`${request.method()} ${url.pathname}${url.search} ${request.headers()['x-expected-user-id']}`);
    if (!reply) return route.abort();
    if (reply === 'error') return route.fulfill({ status: 503, json: { error: { message: '잠시 후 다시 시도해 주세요.' } } });
    return route.fulfill({ json: reply });
  });
  await page.goto('/#/myroom');
  await expect(board(page)).toBeVisible();
  return requests;
}

test('tapping the board walks there before opening both preview holdings without API access', async ({ page }) => {
  const requests = await preview(page);
  await touch(page);
  await expect(headingToBoard(page)).toBeVisible();
  await expect(dialog(page)).toBeHidden();
  const panel = dialog(page);
  await expect(panel).toBeVisible();
  await expect(page.locator('[data-walking=true]')).toHaveCount(0);
  await expect(panel.locator('[data-ticker]')).toHaveCount(2);
  await expect(panel.locator('[data-ticker=YEGM]')).toContainText(/20\s*주/);
  await expect(panel.locator('[data-ticker=YEDO]')).toContainText(/3\s*주/);
  await panel.getByRole('button', { name: '닫기' }).tap();
  await expect(panel).toBeHidden();
  expect(requests).toEqual([]);
});

test('the sums stay clear of the line below them on a phone held sideways in Safari', async ({ page }) => {
  await page.setViewportSize({ width: 874, height: 292 });
  await preview(page);
  await board(page).press('Enter');
  await expect(dialog(page)).toBeVisible();
  const bottom = (part: string) => dialog(page).locator(part).evaluate(el => el.getBoundingClientRect().bottom);
  expect(await bottom('.mr-total .mr-market')).toBeLessThanOrEqual(await dialog(page).locator('.mr-as-of').evaluate(el => el.getBoundingClientRect().top));
  expect(await bottom('.mr-as-of')).toBeLessThanOrEqual(await bottom('.mr-window-body'));
});

test('editing cancels a visit and the rotated board can be visited on the opposite wall', async ({ page }) => {
  const requests = await preview(page);
  await board(page).press('Enter');
  await expect(headingToBoard(page)).toBeVisible();
  await page.getByRole('button', { name: '꾸미기' }).tap();
  await expect(headingToBoard(page)).toHaveCount(0);
  const sprite = page.locator('img[data-piece=stocks]');
  const { x, y, width, height } = (await sprite.boundingBox())!;
  await page.touchscreen.tap(x + width / 2, y + height / 2);
  await page.getByRole('button', { name: '회전' }).tap();
  await expect(sprite).toHaveAttribute('data-turn', '1');
  await page.getByRole('button', { name: '완료' }).tap();
  await expect(dialog(page)).toBeHidden();
  await touch(page);
  await expect(dialog(page)).toBeVisible();
  // She faces the left wall now.
  await expect(page.locator('[data-viewing=stocks]')).toHaveAttribute('data-heading', 'nw');
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toBeHidden();
  expect(requests).toEqual([]);
});

test('the board fetches only on arrival, computes signed returns on cost and refreshes holdings', async ({ page, baseURL }) => {
  // Both daily changes are zero. The board should show the player's return instead.
  const none = quote('MINJ', 0, 700, 0);
  const requests = await signedIn(page, baseURL!,
    market(quote('YEGM', 3, 1234, 3000), quote('YEDO', 4, 1099, 5000), none), market(none));
  await board(page).press('Enter');
  await expect(headingToBoard(page)).toBeVisible();
  expect(requests).toEqual([]);
  const panel = dialog(page);
  const gain = panel.locator('[data-ticker=YEGM]'), loss = panel.locator('[data-ticker=YEDO]');
  await expect(gain).toContainText('예굼');
  await expect(gain).toContainText(/3\s*주/);
  await expect(gain).toContainText('+23.4%');
  await expect(loss).toContainText('예도어');
  await expect(loss).toContainText(/4\s*주/);
  await expect(loss).toContainText('−12.1%');
  await expect(gain).toContainText('+702G');
  await expect(loss).toContainText('−604G');
  await expect(panel.getByText('8,098')).toBeVisible();
  await expect(panel).toContainText('+98G');
  await expect(panel).toContainText('+1.2%');
  await expect(panel).toContainText('장 열림 · 18시에 닫아요');
  // It shows, and never trades.
  await expect(panel.getByRole('button')).toHaveText(['', '새로고침']);
  await expect(panel.locator('[data-ticker=MINJ]')).toHaveCount(0);
  expect(requests).toEqual([stockRequest]);
  await panel.getByRole('button', { name: '새로고침' }).tap();
  await expect(panel).toContainText('아직 가진 주식이 없어요');
  await expect(panel.locator('[data-ticker]')).toHaveCount(0);
  expect(requests).toEqual([stockRequest, stockRequest]);
});

test('a failed stock read can be retried and reopening reads the latest portfolio', async ({ page, baseURL }) => {
  await page.clock.install();
  const requests = await signedIn(page, baseURL!, 'error', market(),
    market(quote('YEGM', 3, 450, 1500)), market(quote('YEGM', 9, 550, 4500)));
  await board(page).press('Enter');
  const panel = dialog(page);
  await panel.getByRole('button', { name: '시세 다시 불러오기' }).tap();
  await expect(panel).toContainText('아직 가진 주식이 없어요');
  // A successful retry should resume scheduled reads. No refresh button is pressed.
  await page.clock.fastForward(606_000);
  await expect(panel.locator('[data-ticker=YEGM]')).toContainText('−10.0%');
  await panel.getByRole('button', { name: '닫기' }).tap();
  await expect(panel).toBeHidden();
  await board(page).press('Enter');
  await expect(panel.locator('[data-ticker=YEGM]')).toContainText(/9\s*주/);
  await expect(panel.locator('[data-ticker=YEGM]')).toContainText('+10.0%');
  expect(requests).toEqual([stockRequest, stockRequest, stockRequest, stockRequest]);
});
