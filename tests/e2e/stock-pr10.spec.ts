import { mkdir } from 'node:fs/promises';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { STOCKS } from '../../shared/stocks';

test.use({ serviceWorkers: 'block' });

async function shot(page: Page, name: string, info: TestInfo, fullPage = true) {
  await mkdir('docs/screenshots', { recursive: true });
  for (const width of [390, 560]) {
    await page.setViewportSize({ width, height: 900 });
    const path = `docs/screenshots/stock-pr10-${name}-${width}.png`;
    await page.screenshot({ path, fullPage, animations: 'disabled' });
    await info.attach(`${name}-${width}`, { path, contentType: 'image/png' });
  }
  await page.setViewportSize({ width: 390, height: 900 });
}

/** Unfolds the delisted stocks under the list, when there are any. */
async function everyStock(page: Page) {
  await expect(page.locator('.stock-row').first()).toBeVisible();
  const resting = page.getByRole('button', { name: /^쉬는 종목 \d+개 보기$/ });
  if (await resting.count()) await resting.click();
}

test('preview market lists fifteen stocks, trades with fees and shows dated news without any API call', async ({ page }, info) => {
  test.setTimeout(90_000);
  const requests: string[] = [];
  await page.route('**/api/**', route => { requests.push(route.request().url()); return route.abort(); });
  await page.clock.setFixedTime(new Date('2026-11-05T02:03:00Z')); // Thursday 11:03 KST
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 900 });

  await page.goto('/#/preview/games');
  const tile = page.getByRole('button').filter({ hasText: '주식 시장' });
  await expect(tile).toContainText('장 열림');
  await tile.click();
  await expect(page).toHaveURL(/#\/preview\/stock$/);
  const rows = page.locator('.stock-row');
  await expect(page.locator('.market-strip')).toHaveText('장 열림 · 18시에 닫아요09시~18시');
  await everyStock(page);
  await expect(rows).toHaveCount(15);
  for (const name of ['YK하이커스', 'SW전자', 'MJ일렉트로닉스', '예도어', '더워스쿨', '민두래곤', '소니항공', '에바참치', '리안뷰티', '예굼', 'GU', '피자대학', '구로미해적단', '고글', '야마존']) {
    await expect(rows.filter({ hasText: name })).toHaveCount(1);
  }
  // The biggest rise first; the button goes on to the next order.
  const changes = async () => (await rows.locator('.stock-price small').allInnerTexts()).map(text => Number(text.replace('−', '-').replace(/[+%]/g, '')));
  const rises = await changes();
  expect(rises).toEqual([...rises].sort((a, b) => b - a));
  await page.getByRole('button', { name: '정렬 바꾸기', exact: true }).click();
  await expect(page.locator('.stock-list-head')).toContainText('많이 내린 순');
  const falls = await changes();
  expect(falls).toEqual([...falls].sort((a, b) => a - b));
  // The sample holdings (예굼 20주, 예도어 3주) go through the same simulated month as the
  // prices, and a delisting on the way takes them away. Which stocks are delisted on this
  // date depends on how the engine is tuned, so the trades below use 예굼 if it is listed and
  // the first listed stock otherwise, checked against the holding read from the list.
  const texts = await rows.allInnerTexts();
  const company = [STOCKS.find(stock => stock.ticker === 'YEGM')!, ...STOCKS]
    .find(stock => !texts.find(text => text.includes(stock.name))!.includes('상장폐지'))!;
  const traded = rows.filter({ hasText: company.name });
  const held = Number(/(\d+)주 보유/.exec(await traded.innerText())?.[1] ?? 0);
  expect([0, 3, 20], 'the sample holding is whole or was delisted away').toContain(held);
  await expect(page.locator('main')).not.toContainText('NaN');
  await shot(page, 'list', info);

  await traded.click();
  await expect(page).toHaveURL(new RegExp(`#/preview/stock/${company.ticker}$`));
  await expect(page.getByText(company.intro)).toBeVisible();
  const priceText = await page.locator('.stock-hero p strong').innerText();
  const price = Number(priceText.replace(/,/g, ''));
  const goldBefore = Number((await page.locator('.game-toolbar .gold').innerText()).replace(/[^\d]/g, ''));
  await page.getByRole('button', { name: '사기', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: `${company.name} 사기`, exact: true });
  await sheet.getByRole('button', { name: '수량 늘리기' }).click();
  const fee = Math.max(1, Math.ceil(price * 2 / 100));
  await expect(sheet).toContainText('수수료 1%');
  await expect(sheet).toContainText(`${(goldBefore - price * 2 - fee).toLocaleString('ko-KR')}G 남아요`);
  await shot(page, 'confirm', info, false);
  await sheet.getByRole('button', { name: `${(price * 2 + fee).toLocaleString('ko-KR')}G로 2주 사기`, exact: true }).click();
  await expect(sheet).toHaveCount(0);
  const shares = page.locator('.holding div').filter({ hasText: '보유' }).locator('strong');
  await expect(shares).toHaveText(`${held + 2}주`);
  await expect.poll(async () => Number((await page.locator('.game-toolbar .gold').innerText()).replace(/[^\d]/g, ''))).toBe(goldBefore - price * 2 - fee);
  await shot(page, 'detail', info);

  // The quick amounts: every share I hold, half of them, and one.
  await page.getByRole('button', { name: '팔기', exact: true }).click();
  const selling = page.getByRole('dialog', { name: `${company.name} 팔기`, exact: true });
  await selling.getByRole('button', { name: `최대 ${held + 2}주`, exact: true }).click();
  await expect(selling.getByRole('button', { name: new RegExp(`G 받고 ${held + 2}주 팔기$`) })).toBeEnabled();
  await expect(selling.getByRole('button', { name: '수량 늘리기' })).toBeDisabled();
  await selling.getByRole('button', { name: '절반', exact: true }).click();
  await expect(selling.locator('.qty output')).toHaveText(`${Math.floor((held + 2) / 2)}주`);
  await selling.getByRole('button', { name: '1주', exact: true }).click();
  await selling.getByRole('button', { name: /G 받고 1주 팔기$/ }).click();
  await expect(selling).toHaveCount(0);
  await expect(shares).toHaveText(`${held + 1}주`);
  for (const range of ['1주', '1개월']) {
    await page.getByRole('tab', { name: range }).click();
    await expect(page.locator('.chart-card svg')).toHaveAttribute('aria-label', new RegExp(`최근 ${range} ${company.name}`));
  }

  // Back on the list, the row carries what is held after the two trades.
  await page.goto('/#/preview/stock');
  await expect(traded).toContainText(`${held + 1}주 보유`);

  await page.goto('/#/preview/stock/news');
  await expect(page.locator('.stock-news-item').first()).toBeVisible();
  const today = page.getByRole('region', { name: '오늘 뉴스', exact: true });
  await expect(today.getByRole('heading', { name: '오늘', exact: true })).toBeVisible();
  await expect(today).toContainText('11월 5일');
  await expect(today.locator('.stock-news-item')).toHaveCount(4);
  await today.getByRole('button', { name: '오늘 뉴스 더 펼치기', exact: true }).click();
  expect(await today.locator('.stock-news-item').count()).toBeGreaterThan(4);
  // The filters keep one kind of article, reading older pages when needed.
  await page.getByRole('radio', { name: '공시', exact: true }).click();
  await expect(page.locator('.stock-news-item.disclosure').first()).toBeVisible();
  await expect(page.locator('.stock-news-item:not(.disclosure)')).toHaveCount(0);
  await page.getByRole('radio', { name: '내 주식', exact: true }).click();
  await expect(page.locator('.stock-news-item').first()).toBeVisible();
  for (const name of new Set(await page.locator('.news-stock').allInnerTexts())) expect([company.name, '예도어', '예굼']).toContain(name);
  await page.getByRole('radio', { name: '전체', exact: true }).click();
  await shot(page, 'news', info);

  await page.goto('/#/preview/profile');
  await expect(page.getByText(`주식 매수 · ${company.name} 2주`)).toBeVisible();
  expect(requests).toEqual([]);
});

test('preview market closes on weekends and stays readable', async ({ page }, info) => {
  await page.route('**/api/**', route => route.abort());
  await page.clock.setFixedTime(new Date('2026-11-07T03:00:00Z')); // Saturday
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/#/preview/stock');
  await expect(page.locator('.market-strip')).toContainText('주말 휴장 · 월요일 09시에 열려요');
  await shot(page, 'weekend', info);
  await everyStock(page);
  await page.locator('.stock-row').filter({ hasText: 'YK하이커스' }).click();
  await expect(page.getByRole('button', { name: '주말 휴장' })).toBeDisabled();
});
