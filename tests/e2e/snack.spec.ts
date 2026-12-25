import { expect, test, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block', isMobile: true, hasTouch: true, reducedMotion: 'reduce' });

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function open(page: Page, date = '2026-12-28') {
  await page.clock.setFixedTime(new Date(`${date}T18:00:00+09:00`));
  await page.route('**/api/**', route => route.abort());
  await page.goto('/#/preview/play/snack');
  await page.getByRole('heading', { name: '예기요', exact: true }).waitFor();
  await expect(page.getByRole('group', { name: '예기요 진행' })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

async function fits(page: Page) {
  expect(await page.locator('.page, .bottom-bar, .snack-table-wrap, dialog[open]').evaluateAll(nodes =>
    nodes.every(node => node.scrollWidth <= node.clientWidth + 1))).toBe(true);
  const bar = await page.locator('.bottom-bar').boundingBox();
  expect(bar!.y + bar!.height).toBeCloseTo(page.viewportSize()!.height, 0);
}

test('예기요 · choose once, swap two cards, auto-fill the last, review and edit a free order', async ({ page }) => {
  await open(page);
  await fits(page);
  const menu = page.locator('.snack-menu-row');
  const cards = menu.locator('.snack-number');
  const review = button(page, '주문서 확인하기');
  await expect(menu).toHaveCount(5);
  await expect(page.locator('.snack-menu .snack-restaurant img')).toHaveCount(4);
  await expect(review).toBeDisabled();
  const pick = async (food: number, number: number) => {
    await menu.nth(food).click();
    const dialog = page.getByRole('dialog', { name: '카드 선택' });
    await dialog.locator('.snack-hand button').nth(number - 1).click();
    await expect(dialog).toHaveCount(0);
  };
  await pick(0, 5);
  await pick(1, 2);
  await pick(1, 5);
  await expect(cards).toHaveText(['2', '5', '＋', '＋', '＋']);
  await pick(2, 1);
  await pick(3, 3);
  await expect(cards).toHaveText(['2', '5', '1', '3', '4']);
  await review.click();
  const requests = page.getByRole('combobox', { name: '가게 요청사항' });
  await requests.selectOption('2');
  await button(page, '주문하기 · 무료').click();
  await expect(page.locator('.snack-request')).toContainText('겹치는 건 빼고 다 주세요.');
  await expect(page.locator('.snack-banner')).toContainText('4명 주문');
  await button(page, '주문 수정').click();
  await pick(0, 4);
  await review.click();
  await expect(requests).toHaveValue('2');
  await button(page, '수정한 주문 저장하기').click();
  await expect(button(page, '주문 수정')).toBeVisible();
  await expect(cards).toHaveText(['4', '5', '1', '3', '2']);
  await expect(page.locator('.snack-table')).toHaveCount(0);
});

test('예기요 · open the lowest menu first, replay, inspect the four stocks and revisit the receipt', async ({ page }) => {
  await open(page);
  const firstMenu = await page.locator('.snack-menu-row strong').allTextContents();
  await button(page, '한 번에 담기').click();
  await button(page, '주문서 확인하기').click();
  await button(page, '주문하기 · 무료').click();
  await button(page, '밤 9시로 건너뛰기').click();
  const table = page.getByRole('table', { name: '배달 내역' });
  await expect(table.locator('.sealed')).toHaveCount(15);
  await button(page, '첫 봉투 열기').click();
  await expect(table.locator('.sealed')).toHaveCount(12);
  await expect(table.locator('tbody tr').last()).toContainText('나 +1점');
  for (const score of [2, 3, 4, 5]) await button(page, `${score}점 봉투 열기`).click();
  await expect(table.locator('thead small')).toHaveText(['4점', '3점', '2점', '6점']);
  await expect(table.locator('tbody tr').first().locator('.out')).toHaveCount(3);
  await fits(page);
  await button(page, '같은 판 다시 보기').click();
  await button(page, '결과 한 번에 보기').click();
  await expect(table.locator('thead small')).toHaveText(['4점', '3점', '2점', '6점']);
  await button(page, '야식 증시 보기').click();
  const stocks = page.locator('.snack-market-row');
  await expect(stocks).toHaveCount(4);
  await expect(page.locator('.snack-title')).toContainText('12월 29일 오전 9시');
  await stocks.last().click();
  await expect(page.locator('.snack-calc strong')).toContainText(await stocks.last().locator('strong').innerText());
  await fits(page);
  await button(page, '결과로 돌아가기').click();
  await button(page, '다음 날 메뉴 보기').click();
  await expect(page.locator('.snack-menu-row')).toHaveCount(5);
  await button(page, '지난 주문서').click();
  await page.getByRole('dialog').getByRole('button', { name: /12월 28일 주문서/ }).click();
  await expect(table.locator('tbody th')).toHaveCount(5);
  for (const [i, menu] of firstMenu.entries()) await expect(table.locator('tbody th').nth(i)).toContainText(menu);
  await button(page, '야식 증시 보기').click();
  await expect(page.locator('.snack-title')).toContainText('반영 완료');
});

test('예기요 · weekend rest, Monday opening and card sheet on a 320px phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await open(page, '2026-12-26');
  await expect(page.getByText('토 · 일 정기 휴무')).toBeVisible();
  await expect(page.locator('.snack-menu-row')).toHaveCount(0);
  await fits(page);
  await button(page, '월요일 영업 미리보기').click();
  await expect(page.locator('.page-note')).toContainText('12월 28일');
  await page.locator('.snack-menu-row').first().click();
  await expect(page.getByRole('dialog', { name: '카드 선택' })).toBeVisible();
  await fits(page);
  await button(page, '닫기').click();
  await button(page, '한 번에 담기').click();
  await button(page, '주문서 확인하기').click();
  await fits(page);
  await button(page, '주문하기 · 무료').click();
  await button(page, '밤 9시로 건너뛰기').click();
  await button(page, '결과 한 번에 보기').click();
  await expect(page.locator('.snack-table')).toBeVisible();
  await fits(page);
});
