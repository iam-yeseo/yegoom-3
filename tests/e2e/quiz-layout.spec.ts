import { expect, test, type Page } from '@playwright/test';

// 벼락퀴즈대회 on short screens: what has to be read before the clock starts, all five options over the button bar,
// and nothing that moves or gets covered once an option is chosen.
test.use({ serviceWorkers: 'block' });
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });

async function open(page: Page, width: number, height: number, size = 'large') {
  await page.setViewportSize({ width, height });
  await page.clock.install({ time: new Date('2026-12-14T05:11:20Z') });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(value => {
    localStorage.setItem('yegoom3:launch-gift-seen', '1');
    localStorage.setItem('yegoom3:font-size', value);
  }, size);
  await page.route('**/api/**', route => route.abort());
  await page.goto('/#/preview/play/quiz');
  await expect(page.locator('.quiz-strip')).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}
/** Where things are, in pixels of the window, before anybody scrolls. */
const places = (page: Page) => page.evaluate(() => {
  const box = (selector: string) => document.querySelector(selector)?.getBoundingClientRect();
  const options = [...document.querySelectorAll<HTMLElement>('.quiz-options .quiz-option')].map(node => {
    const { left, right, top, bottom, width, height } = node.getBoundingClientRect();
    // The middle and just inside each corner: what a finger there would hit.
    const hit = [[left + width / 2, top + height / 2], [left + 14, top + 6], [right - 14, top + 6], [left + 14, bottom - 6], [right - 14, bottom - 6]]
      .every(([x, y]) => node.contains(document.elementFromPoint(x!, y!)));
    return { top, bottom, height, hit };
  });
  const bar = box('.bottom-bar')!, clock = box('.quiz-clock');
  return { scroll: scrollY, wide: document.documentElement.scrollWidth - innerWidth, bar: bar.top, clock: clock?.bottom ?? 0,
    beside: Math.min(bar.left, clock?.left ?? bar.left) - (box('.quiz-options')?.right ?? 0),
    strip: box('.quiz-strip')?.bottom ?? 0, options };
});
const settled = async (page: Page) => {
  let before = '';
  await expect.poll(async () => { const now = JSON.stringify(await places(page)), same = now === before; before = now; return same; }).toBe(true);
  return places(page);
};

for (const [width, height] of [[320, 640], [350, 640], [351, 640], [360, 640], [375, 667], [600, 710], [390, 741], [390, 844], [1024, 640], [1280, 850]] as const) {
  test(`the time limit, five options and the button fit ${width}x${height} from the start`, async ({ page }) => {
    await open(page, width, height);
    const lobby = await settled(page);
    if (width >= 1024) {
      const terms = (await page.locator('.quiz-strip').boundingBox())!;
      const start = (await page.locator('.pc-game-actions').boundingBox())!;
      expect(terms.x).toBeCloseTo(start.x, 0);
      expect(terms.width).toBeCloseTo(start.width, 0);
      expect(terms.y + terms.height).toBeLessThanOrEqual(start.y);
      expect(start.y - terms.y - terms.height).toBeLessThanOrEqual(24);
      await expect(page.locator('.quiz-strip')).toBeInViewport({ ratio: 1 });
      await expect(page.locator('.pc-game-actions')).toBeInViewport({ ratio: 1 });
    } else expect(lobby.strip, 'what pressing the button costs').toBeLessThanOrEqual(lobby.bar - 8);
    await button(page, '문제 풀기').click();
    const before = await settled(page);
    expect(before.scroll).toBe(0);
    expect(before.wide).toBeLessThanOrEqual(0);
    expect(before.options).toHaveLength(5);
    if (width >= 1024) {
      expect(before.beside).toBeGreaterThanOrEqual(16);
      await expect(page.locator('.quiz-clock')).toBeInViewport({ ratio: 1 });
      await expect(page.locator('.pc-game-actions')).toBeInViewport({ ratio: 1 });
    } else {
      expect(before.options[0]!.top).toBeGreaterThanOrEqual(before.clock);
      expect(before.options[4]!.bottom).toBeLessThanOrEqual(before.bar - 8);
    }
    for (const option of before.options) {
      expect(option.height).toBeGreaterThanOrEqual(44);
      expect(option.hit).toBe(true);
    }
    for (const index of [4, 0, 2, 3, 1]) {
      await page.locator('.quiz-option').nth(index).click();
      await expect(button(page, `${index + 1}번으로 정답 내기`)).toBeEnabled();
      // Choosing moves nothing: neither the options nor the bar.
      expect(await settled(page)).toEqual(before);
    }
  });
}

test('a roomy window keeps the full sizes', async ({ page }) => {
  await open(page, 390, 844);
  await expect(page.locator('.quiz-art')).toHaveJSProperty('offsetHeight', 150);
  await button(page, '문제 풀기').click();
  await expect(page.locator('.quiz-clock b')).toHaveCSS('font-size', '40px');
  expect(await page.locator('.quiz-option').first().evaluate(node => (node as HTMLElement).offsetHeight)).toBe(52);
  await expect(page.locator('.quiz-card')).toHaveCSS('padding', '20px 18px');
});

const LONG = '조선 시대에 한양의 성문을 여닫는 시각을 알리려고 새벽과 밤에 종을 쳤는데, 이 가운데 새벽에 서른세 번 종을 친 일을 무엇이라고 할까요?';
for (const [width, height, size] of [[320, 568, 'small'], [320, 640, 'large'], [600, 600, 'large']] as const) {
  test(`a long question scrolls at ${width}x${height} (${size}) with the clock in sight and every option in reach`, async ({ page }) => {
    await open(page, width, height, size);
    await button(page, '문제 풀기').click();
    await expect(page.locator('.quiz-option')).toHaveCount(5);
    // The longest a question gets: the sample ones are short.
    await page.evaluate(text => {
      document.querySelector('.quiz-question')!.textContent = text;
      document.querySelectorAll('.quiz-option > span').forEach((node, i) => { node.textContent = `${i + 1}번째로 적은 스물네 글자쯤 되는 긴 보기예요`; });
      dispatchEvent(new Event('resize'));
    }, LONG);
    const start = await settled(page);
    expect(start.options[4]!.bottom).toBeGreaterThan(start.bar);
    // There is a sign that more is below, and it leads there.
    await button(page, /보기 \d개 더/).click();
    const end = await settled(page);
    expect(end.options[4]!.bottom).toBeLessThanOrEqual(end.bar - 7.5);
    await expect(page.locator('.quiz-clock')).toBeInViewport({ ratio: 1 });
    await button(page, /처음으로/).click();
    expect((await settled(page)).scroll).toBe(0);
    const clear = async (index: number) => {
      const now = await settled(page), option = now.options[index]!;
      expect(option.top, `${index + 1} under the clock`).toBeGreaterThanOrEqual(now.clock + 7.5);
      expect(option.bottom, `${index + 1} over the bar`).toBeLessThanOrEqual(now.bar - 7.5);
      expect(option.height).toBeGreaterThanOrEqual(44);
      expect(now.wide).toBeLessThanOrEqual(0);
    };
    await page.locator('.quiz-option').first().click();
    await clear(0);
    for (const index of [1, 2, 3, 4, 0]) { await page.keyboard.press('ArrowDown'); await clear(index); }
    await page.locator('.quiz-option').nth(4).click();
    await clear(4);
  });
}

test('the limit is still readable before the start with a two-line category and a carried prize', async ({ page }) => {
  for (const [width, height] of [[320, 568], [320, 640], [360, 640]] as const) {
    await open(page, width, height);
    await page.evaluate(() => {
      const facts = document.querySelectorAll('.quiz-stage .fact-row dd');
      facts[1]!.textContent = '매우 어려움'; facts[2]!.textContent = '경제/비즈니스';
      dispatchEvent(new Event('resize'));
    });
    const lobby = await settled(page);
    expect(lobby.strip, `${width}x${height}`).toBeLessThanOrEqual(lobby.bar - 8);
    await expect(page.locator('.quiz-carry')).toBeVisible();
    await expect(page.locator('.quiz-strip')).toContainText('20초');
    await expect(page.locator('.quiz-strip')).toContainText('나가도 시간은 계속');
  }
});

for (const [width, height] of [[320, 360], [390, 844]] as const) test(`the result window at ${width}x${height} scrolls inside itself, closes by ESC and gives the focus back`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  await page.goto('/#/preview/play/quiz');
  await page.getByRole('button', { name: '문제 풀기' }).click();
  await page.locator('.quiz-option').nth(2).click();
  await page.getByRole('button', { name: '3번으로 정답 내기' }).click();
  await page.getByRole('button', { name: /지금 마감하기/ }).click();
  const sheet = page.getByRole('dialog'), read = sheet.getByRole('button', { name: '해설 보기' });
  await expect(sheet).toBeVisible();
  // The words of a round with many winners and a large prize.
  await sheet.locator('p').evaluate(node => { node.textContent = '스무 명이 12,000G를 나눠 600G와 1점을 받았어요. '.repeat(4); });
  await read.scrollIntoViewIfNeeded();
  await expect(read).toBeInViewport({ ratio: 1 });
  const look = await sheet.evaluate(node => { const { top, bottom, left, right } = node.getBoundingClientRect(); return { inside: top >= 0 && left >= 0 && bottom <= innerHeight && right <= innerWidth, across: node.scrollWidth <= node.clientWidth }; });
  expect(look).toEqual({ inside: true, across: true });
  // Two ways on, told apart: the answer explained is the button, closing is the small cross.
  await expect(sheet.locator('.primary-button')).toHaveCount(1);
  expect(await sheet.getByRole('button', { name: '닫기' }).evaluate(node => getComputedStyle(node).backgroundColor)).not.toBe('rgb(244, 124, 102)');
  await page.keyboard.press('Tab');
  expect(await sheet.evaluate(node => node.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  expect(await page.evaluate(() => !document.activeElement?.closest('dialog') && document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.locator('.setting-list button').first().focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.setting-list button').first()).toBeFocused();
});
