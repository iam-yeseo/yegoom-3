import { expect, test, type Locator, type Page } from '@playwright/test';

// Words and numbers on the solid coral are white whatever state brought the coral there, and every other
// state keeps the colour it had. The contrast this costs is written down in docs/design.md.
test.use({ serviceWorkers: 'block' });
const WHITE = 'rgb(255, 255, 255)', CORAL = 'rgb(244, 124, 102)', PEACH = 'rgb(255, 142, 122)', INK = 'rgb(58, 51, 64)';
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
/** The colour of the words, and the first plain colour behind them. */
const paint = (locator: Locator) => locator.evaluate(node => {
  let box: Element | null = node;
  while (box && /, 0\)$|^transparent$/.test(getComputedStyle(box).backgroundColor)) box = box.parentElement;
  return { text: getComputedStyle(node).color, behind: box ? getComputedStyle(box).backgroundColor : '' };
});
const white = (locator: Locator, what: string, behind = CORAL) => expect.poll(() => paint(locator), what).toEqual({ text: WHITE, behind });

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => localStorage.setItem('yegoom3:launch-gift-seen', '1'));
  await page.route('**/api/**', route => route.abort());
});

for (const [width, height] of [[320, 640], [390, 844], [1280, 850]] as const) test.describe(`${width}x${height}`, () => {
  test.use({ viewport: { width, height } });

  test('attendance: today is white on coral until it is claimed, and dark on mint after', async ({ page }) => {
    await page.goto('/#/preview/attendance');
    const today = page.locator('.streak-node.avail span'), claim = button(page, /^오늘 출석하고/);
    await white(today, 'the day to claim');
    await white(page.locator('.calendar-day i.today'), 'today in the calendar');
    await white(claim, 'the button');
    await claim.click();
    await expect(page.locator('.attendance-done')).toBeVisible();
    await expect(page.locator('.streak-node.avail')).toHaveCount(0);
    for (const place of ['.streak-node.today span', '.calendar-day i.attended.today'])
      expect(await paint(page.locator(place)), place).toEqual({ text: 'rgb(37, 111, 85)', behind: 'rgb(227, 246, 238)' });
  });

  test('bingo: a picked word is white, a word let go and the others are not', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-15T03:00:00Z'));
    await page.goto('/#/preview/play/bingo');
    await page.getByPlaceholder(/분식집/).fill('분식집 메뉴');
    await button(page, /AI로 단어/).click();
    await button(page, '랜덤 채우기').click();
    await expect(button(page, '다시 섞기')).toBeEnabled();
    const items = page.getByRole('region', { name: '시작 아이템' }).getByRole('button');
    await items.filter({ hasText: '행운의 도장' }).click();
    await items.filter({ hasText: '자리 바꾸기' }).click();
    await white(button(page, '이 판으로 내기'), 'the button');
    await button(page, '이 판으로 내기').click();
    await expect(page.getByText('내 차례예요!')).toBeVisible();
    const cells = page.getByRole('grid', { name: '빙고판' }).getByRole('gridcell');
    const plain = await paint(cells.nth(1));
    expect(plain.text).not.toBe(WHITE);
    await cells.first().click();
    await white(cells.first(), 'the picked word');
    expect(await cells.first().locator('*').evaluateAll(nodes => nodes.filter(node => node.textContent!.trim()).map(node => getComputedStyle(node).color)))
      .toEqual(expect.not.arrayContaining([INK]));
    expect(await paint(cells.nth(1))).toEqual(plain);
    await cells.nth(2).click();
    await white(cells.nth(2), 'the next picked word');
    expect(await paint(cells.first())).toEqual(plain);
  });

  test('quiz: a wrong choice has a white number, the right one keeps its own colours', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-14T05:11:20Z') });
    await page.goto('/#/preview/play/quiz/2026-12-13:1320');
    await white(page.locator('.quiz-option.is-miss > i'), 'the wrong number');
    expect((await paint(page.locator('.quiz-option.is-miss > span'))).text).toBe(INK);
    expect((await paint(page.locator('.quiz-option.is-answer > i'))).behind).not.toBe(CORAL);
    // The window over the page: its button is white as well.
    await page.goto('/#/preview/play/quiz');
    await white(button(page, '문제 풀기'), 'the lobby');
    await button(page, '문제 풀기').click();
    // Nothing to give yet: grey on grey, not white.
    expect(await paint(button(page, '보기를 골라 주세요'))).toEqual({ text: 'rgb(107, 98, 114)', behind: 'rgb(241, 236, 230)' });
    await page.locator('.quiz-option').nth(1).click();
    await white(button(page, '2번으로 정답 내기'), 'an answer to give');
    await button(page, '2번으로 정답 내기').click();
    await button(page, /지금 마감하기/).click();
    await white(page.getByRole('dialog').getByRole('button', { name: '해설 보기' }), 'the window');
  });

  test('lotto and kuji: only the ball and the ticket on coral turn white', async ({ page }) => {
    // After the draw: first in the window that tells it, then on the page.
    await page.clock.setFixedTime(new Date('2026-12-24T09:00:00Z'));
    await page.goto('/#/preview/shop/lotto');
    const shown = page.getByRole('dialog', { name: '데일리 로또 당첨 번호' });
    await white(shown.locator('.draw-balls i').nth(1), 'the coral ball in the window');
    await white(shown.locator('.primary-button'), 'the button of the window');
    await shown.locator('.primary-button').click();
    const balls = page.locator('.lotto-draw .draw-balls i');
    await expect(balls).toHaveCount(5);
    await white(balls.nth(1), 'the coral ball');
    for (const [i, text] of [[0, 'rgb(92, 67, 0)'], [2, INK], [3, INK], [4, INK]] as const) expect((await paint(balls.nth(i))).text, `ball ${i}`).toBe(text);

    // The board shuffles itself in the page: a source of zeroes always lays the same one, and the B tickets are bought.
    await page.addInitScript(() => { crypto.getRandomValues = array => array; Math.random = () => 0; });
    await page.reload();
    await page.goto('/#/preview/play/kuji');
    const left = page.locator('.kuji-board button:not(:disabled)'), sheet = page.getByRole('dialog', { name: '뽑은 쿠지' });
    const seen = new Map<string, string>();
    await expect(left.first()).toBeVisible();
    const count = await left.count();
    // The first unsold ticket is B. Twelve from each end cost 12,000G of the preview’s 12,480G.
    await left.evaluateAll(nodes => nodes.filter((_, i) => i < 12 || i >= nodes.length - 12).forEach(node => (node as HTMLElement).click()));
    expect(count).toBeGreaterThan(24);
    await button(page, /^24장 뽑기 · 12,000G$/).click();
    await expect(sheet).toContainText('받은 보상');
    for (const [grade, look] of await sheet.locator('.kuji-ticket').evaluateAll(nodes => nodes.map(node => {
      const { color, backgroundColor } = getComputedStyle(node);
      return [node.textContent!, `${color} on ${backgroundColor}`] as const;
    }))) seen.set(grade, look);
    expect(seen.get('B상'), [...seen.keys()].join()).toBe(`${WHITE} on ${PEACH}`);
    for (const [grade, look] of seen) if (grade !== 'B상') expect(look, grade).not.toContain(`${WHITE} on`);
  });
});

test('results over a game, disabled, saved and secondary buttons', async ({ page }) => {
  await page.goto('/#/preview/play/freethrow');
  await expect(page.locator('.bottom-bar .primary-button')).toBeVisible();
  // Their words come only after a goal or a win: the rules themselves are looked at here.
  const looks = await page.evaluate(() => Object.fromEntries((['freethrow-callout is-made', 'freethrow-callout is-miss', 'primary-button', 'primary-button saved', 'secondary-button'] as const).map(name => {
    const box = document.createElement(name.includes('button') ? 'button' : 'div');
    box.className = name;
    box.innerHTML = name.includes('button') ? '글자' : '<strong>글자</strong>';
    document.querySelector('.page')!.appendChild(box);
    const { color, backgroundColor } = getComputedStyle(box.querySelector('strong') ?? box);
    box.remove();
    return [name, `${color} on ${backgroundColor}`];
  })));
  expect(looks['freethrow-callout is-made']).toBe(`${WHITE} on ${CORAL}`);
  expect(looks['primary-button']).toBe(`${WHITE} on ${CORAL}`);
  expect(looks['primary-button saved']).toBe('rgb(37, 111, 85) on rgb(227, 246, 238)');
  for (const name of ['freethrow-callout is-miss', 'secondary-button']) expect(looks[name], name).not.toContain(CORAL);
  for (const name of ['freethrow-callout is-miss', 'secondary-button']) expect(looks[name], name).not.toMatch(/^rgb\(255, 255, 255\)/);
});
