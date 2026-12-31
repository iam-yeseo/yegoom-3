import { expect, test, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block', reducedMotion: 'reduce' });

async function open(page: Page, path: string, selector: string, time = '2026-12-24T00:20:00Z') {
  await page.clock.setFixedTime(new Date(time));
  await page.route('**/api/**', route => route.abort());
  await page.goto('/#/preview/' + path);
  await expect(page.locator(selector)).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

test('금고 금액을 고르기 전 벌금과 실패 조건이 하단 버튼 위에 보인다', async ({ page }) => {
  await open(page, 'play/vault', '.vault-warning');
  await expect(page.locator('.vault-warning')).toContainText('10%');
  for (const [width, height] of [[390, 844], [375, 667], [320, 568], [320, 640], [412, 915], [844, 390]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => page.evaluate(() => {
      const hint = document.querySelector('.vault-warning')!.getBoundingClientRect();
      const bar = document.querySelector('.bottom-bar')!.getBoundingClientRect();
      return scrollY === 0 && hint.top > 0 && hint.bottom <= bar.top - 8;
    }), { message: `${width} × ${height}` }).toBe(true);
  }
});

test('벼락퀴즈 참여 마감까지 남은 시간과 풀이 제한 시간이 구분된다', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await open(page, 'play/quiz', '.quiz-strip');
  await expect(page.getByRole('timer')).toContainText('참여 마감까지 9분');
  await expect(page.locator('.quiz-strip')).toContainText('누르는 순간 20초');
  await page.setViewportSize({ width: 320, height: 568 });
  await expect(page.getByRole('timer')).toHaveText('9분 0초 남음');
  await expect(page.getByRole('timer')).toBeInViewport({ ratio: 1 });
});

test('모바일 예기요 주문서의 배점·내 카드가 다섯 줄의 숫자와 정렬된다', async ({ page }) => {
  await open(page, 'play/snack', '.snack-menu', '2026-12-28T09:00:00Z');
  await page.getByRole('button', { name: '한 번에 담기' }).click();
  const cards = await page.locator('.snack-menu .snack-number').allTextContents();
  await page.getByRole('button', { name: '주문서 확인하기' }).click();
  await expect(page.locator('.snack-columns > span')).toHaveText(['배점', '내 카드']);
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(page.locator('.snack-menu .snack-number')).toHaveText(cards);
    const gaps = await page.evaluate(() => {
      const center = (el: Element) => {
        const box = el.getBoundingClientRect();
        return box.left + box.width / 2;
      };
      const heads = [...document.querySelectorAll('.snack-columns > span')].map(center);
      return [...document.querySelectorAll('.snack-menu-row')].flatMap(row =>
        ['.snack-value', '.snack-number'].map((selector, i) => Math.abs(center(row.querySelector(selector)!) - heads[i]!)));
    });
    expect(gaps).toHaveLength(10);
    expect(Math.max(...gaps)).toBeLessThanOrEqual(1);
  }
});

test('주식 첫 시세 한 건에는 안내를 보여 주고 추세가 있는 기간에는 그래프를 표시한다', async ({ page }) => {
  await open(page, 'stock/YEGM', '.chart-card', '2026-10-30T00:00:00Z');
  const chart = page.locator('.chart-card');
  await expect(chart).toContainText('아직 가격 기록이 하나예요');
  await expect(chart.locator('.chart-axis, .chart-line')).toHaveCount(0);
  await chart.getByText('1주', { exact: true }).click();
  await expect(chart.locator('.chart-line')).toBeVisible();
  await expect(chart.locator('.chart-empty')).toHaveCount(0);
  await chart.getByText('1일', { exact: true }).click();
  await expect(chart).toContainText('아직 가격 기록이 하나예요');
});

test('PC 빙고 그림은 원본 폭을 넘기지 않고 휴대폰에서는 기존 크기를 유지한다', async ({ page }) => {
  await open(page, 'play/bingo', '.bingo-hero');
  const art = page.locator('.bingo-hero img');
  await expect(art).toHaveJSProperty('naturalWidth', 210);
  for (const width of [1024, 1366, 1920, 390]) {
    await page.setViewportSize({ width, height: 900 });
    const size = width >= 1024 ? '210px' : '132px';
    await expect(art).toHaveCSS('width', size);
    await expect(art).toHaveCSS('height', size);
  }
});
