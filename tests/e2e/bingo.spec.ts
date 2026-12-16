import { expect, test, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block' });
const start = Date.parse('2026-12-15T03:00:00Z');
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const cells = (page: Page) => page.getByRole('grid', { name: '빙고판' }).getByRole('gridcell');

async function enter(page: Page, first: string, second: string) {
  await page.clock.setFixedTime(new Date(start));
  await page.route('**/api/**', route => route.abort());
  await page.goto('/#/preview/play/bingo');
  await page.getByPlaceholder(/분식집/).fill('분식집 메뉴');
  await button(page, /AI로 단어/).click();
  await button(page, '랜덤 채우기').click();
  await expect(button(page, '다시 섞기')).toBeEnabled();
  const choices = page.getByRole('region', { name: '시작 아이템' }).getByRole('button');
  await expect(choices).toHaveCount(8);
  await expect.poll(() => choices.locator('img').evaluateAll(images => new Set(images
    .filter((image): image is HTMLImageElement => image instanceof HTMLImageElement && image.naturalWidth > 0)
    .map(image => image.currentSrc)).size)).toBe(8);
  const submit = button(page, '이 판으로 내기');
  await choices.filter({ hasText: first }).click();
  await expect(submit).toBeDisabled();
  await choices.filter({ hasText: second }).click();
  await expect(choices.and(page.locator(':disabled'))).toHaveCount(6);
  await submit.click();
  await expect(page.getByText('내 차례예요!')).toBeVisible();
  await expect(cells(page)).toHaveCount(25);
}

async function nextTurn(page: Page) {
  await page.locator('button.bingo-cell:enabled').first().click();
  await button(page, /지우기 확정/).click();
  await expect(page.getByText('내 차례예요!')).toHaveCount(0);
  await page.clock.setFixedTime(new Date(start + 4_000)); // two preview friends
  await expect(page.getByText('내 차례예요!')).toBeVisible();
}

test('a private stamp still leaves a normal call, and the next turn allows swapping two cells', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await enter(page, '행운의 도장', '자리 바꾸기');
  await cells(page).first().click();
  await button(page, '행운의 도장').click();
  await expect(button(page, '행운의 도장 사용하기')).toBeDisabled();
  await cells(page).nth(1).click();
  await button(page, '행운의 도장 사용하기').click();
  await expect(cells(page).nth(1)).toBeDisabled();
  await expect(cells(page).nth(1)).toHaveClass(/is-stamped/);
  await expect(button(page, '자리 바꾸기')).toBeDisabled();
  await expect(page.getByRole('region', { name: '지워진 단어' })).toHaveCount(0);
  await nextTurn(page);
  await button(page, '자리 바꾸기').click();
  const first = cells(page).first(), second = cells(page).nth(1);
  const before = await first.innerText(), stamped = await second.innerText();
  await first.click();
  await expect(button(page, '자리 바꾸기 사용하기')).toBeDisabled();
  await second.click();
  await button(page, '자리 바꾸기 사용하기').click();
  await expect(first).toHaveText(stamped);
  await expect(first).toHaveClass(/is-stamped/);
  await expect(second).toHaveText(before);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('a peek expires with the turn, then an automatic shield blocks an attack and gives protection', async ({ page }) => {
  await enter(page, '엿보기', '얼음 땡');
  await button(page, '엿보기').click();
  await button(page, /min님/).click();
  await expect(button(page, '엿보기 사용하기')).toBeDisabled();
  await button(page, '3행').click();
  await button(page, '엿보기 사용하기').click();
  await expect(page.getByText('min님의 3번째 가로줄')).toBeVisible();
  await expect(page.locator('.bingo-peek .bingo-cell')).toHaveCount(5);
  await nextTurn(page);
  await expect(page.locator('.bingo-peek')).toHaveCount(0);
  await button(page, '얼음 땡').click();
  await button(page, /siwon님/).click();
  await button(page, '얼음 땡 사용하기').click();
  await expect(page.getByRole('group', { name: '아이템 사용 기록' })).toContainText('방어막으로 막음');
  await expect(page.locator('.bingo-seats li', { hasText: 'siwon' })).toContainText('보호 중');
  await expect(page.getByText('내 차례예요!')).toBeVisible();
});
