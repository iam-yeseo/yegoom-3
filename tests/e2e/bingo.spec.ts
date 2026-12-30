import { expect, test, type Locator, type Page } from '@playwright/test';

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
  await button(page, /’ 지우기$/).click();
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

/** Every cell of a board square, every word inside its cell, and the last row over the bar once the page is scrolled down. */
async function expectSquare(board: Locator, size: string) {
  const look = await board.evaluate(node => {
    window.scrollTo(0, document.documentElement.scrollHeight);
    const cells = [...node.querySelectorAll('.bingo-cell')].map(cell => {
      const box = cell.getBoundingClientRect(), range = document.createRange();
      range.selectNodeContents(cell);
      const text = range.getBoundingClientRect();
      return { skew: Math.abs(box.width - box.height), spill: Math.max(box.left - text.left, text.right - box.right, box.top - text.top, text.bottom - box.bottom), bottom: box.bottom };
    });
    const bar = document.querySelector('body > .bottom-bar');
    return { cells: cells.length, skew: Math.max(...cells.map(cell => cell.skew)), spill: Math.max(...cells.map(cell => cell.spill)),
      over: Math.max(...cells.map(cell => cell.bottom)) - (bar ? bar.getBoundingClientRect().top : innerHeight), wide: document.documentElement.scrollWidth - innerWidth };
  });
  expect(look.cells, size).toBe(25);
  expect(look.skew, `${size}: a cell is not square`).toBeLessThanOrEqual(0.1);
  expect(look.spill, `${size}: a word leaves its cell`).toBeLessThanOrEqual(0);
  expect(look.over, `${size}: the last row is under the bar`).toBeLessThanOrEqual(0);
  expect(look.wide, `${size}: sideways scroll`).toBeLessThanOrEqual(0);
}

/** On the reader's turn, before any scrolling: the whole board is at least 16px over the bar, also when the
 * line above it takes two rows to say what a friend crossed off, and with every player shielded. On a wide window the
 * board has the card's width instead, and the page scrolls (below). */
async function expectClear(page: Page) {
  for (const [width, height] of [[320, 640], [360, 640], [375, 667], [390, 700], [390, 844]]) {
    await page.setViewportSize({ width: width!, height: height! });
    const { clear, note } = await page.evaluate(() => {
      window.scrollTo(0, 0);
      // The friends attack at random, and a shield may take a second line beside a name.
      const shields = [...document.querySelectorAll('.bingo-seats small')].filter(line => !line.textContent!.includes('보호 중'))
        .map(line => line.appendChild(Object.assign(document.createElement('span'), { textContent: ' · 보호 중' })));
      const top = document.querySelector('body > .bottom-bar')!.getBoundingClientRect().top;
      const clear = top - document.querySelector('.bingo-board')!.getBoundingClientRect().bottom;
      shields.forEach(shield => shield.remove());
      return { clear, note: document.querySelector('.bingo-turn')!.textContent };
    });
    expect(clear, `${width}×${height}: ${note}`).toBeGreaterThanOrEqual(16);
  }
}

const WIDE = [[600, 710], [1024, 640], [1280, 720], [1280, 850], [1440, 1000]] as const;
/** The board against the row of its title, and its cells. */
const frame = (page: Page) => page.evaluate(() => {
  const board = document.querySelector('.bingo-board')!, head = board.previousElementSibling!.getBoundingClientRect(), box = board.getBoundingClientRect();
  const style = getComputedStyle(board), cell = board.querySelector('.bingo-cell')!;
  return { left: Math.abs(box.left - head.left), right: Math.abs(box.right - head.right), width: box.width, gap: style.columnGap, corner: getComputedStyle(cell).borderRadius,
    inner: getComputedStyle(board).overflowY, cell: cell.getBoundingClientRect().width };
});

test.describe('on a wide window', () => {
  test.use({ reducedMotion: 'reduce', viewport: { width: 1280, height: 850 } });
  test('the board has the edges of its title at any height, and its last cell can be chosen after scrolling', async ({ page }) => {
    test.setTimeout(60_000);
    await page.clock.setFixedTime(new Date(start));
    await page.route('**/api/**', route => route.abort());
    await page.goto('/#/preview/play/bingo');
    await page.getByPlaceholder(/분식집/).fill('열 글자');
    await button(page, '단어를 직접 적을래요').click();
    await page.locator('.bingo-field textarea').fill(Array.from({ length: 50 }, (_, i) => '가나다라마바사아자' + String.fromCharCode(0xac00 + i * 28)).join('\n'));
    await button(page, '이 단어로 빙고 열기').click();
    await button(page, '랜덤 채우기').click();
    await expect(button(page, '다시 섞기')).toBeEnabled();
    const board = page.locator('.bingo-board');
    const wide = async () => {
      for (const [width, height] of WIDE) {
        await page.setViewportSize({ width, height });
        await expect(page.locator('.pc-game')).toHaveCount(width >= 1024 ? 1 : 0);
        const look = await frame(page);
        expect(look.left, `${width}×${height}`).toBeLessThanOrEqual(1);
        expect(look.right, `${width}×${height}`).toBeLessThanOrEqual(1);
        if (width < 1024) expect(look.width).toBeCloseTo(492, 0);
        else {
          // The short edge of the window now bounds the board. Its controls sit to the right.
          const surface = (await board.boundingBox())!, controls = (await page.locator('.pc-game-actions').boundingBox())!;
          expect(look.width).toBeGreaterThanOrEqual(360);
          expect(surface.y).toBeGreaterThanOrEqual(184);
          expect(surface.y + surface.height).toBeLessThanOrEqual(height - 16);
          expect(surface.x + surface.width).toBeLessThan(controls.x);
          await expect(page.locator('.pc-game-actions .primary-button')).toBeInViewport({ ratio: 1 });
        }
        expect(look.gap).toBe(width < 1024 ? '4px' : height <= 740 ? '6px' : '8px');
        expect([look.corner, look.inner]).toEqual(['14px', 'visible']);
        await expectSquare(board, `${width}×${height}`);
      }
    };
    await wide();
    const choices = page.getByRole('region', { name: '시작 아이템' }).getByRole('button');
    await choices.nth(0).click();
    await choices.nth(1).click();
    await button(page, '이 판으로 내기').click();
    await expect(page.getByText('내 차례예요!')).toBeVisible();
    // The game starts at its top; nothing scrolls on its own after that.
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
    await wide();
    // One pixel less is a phone's board.
    await page.setViewportSize({ width: 599, height: 850 });
    await expect(page.locator('body > .bottom-bar')).toBeVisible();
    expect((await frame(page)).width).toBeLessThanOrEqual(356);
    await page.setViewportSize({ width: 600, height: 850 });
    expect((await frame(page)).width).toBeCloseTo(492, 0);
    const last = board.locator('.bingo-cell').last();
    for (const [width, height] of WIDE) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => scrollTo(0, 0));
      await page.mouse.move(width / 2, height / 3);
      const room = () => page.evaluate(() => (document.querySelector('body > .bottom-bar')?.getBoundingClientRect().top ?? innerHeight)
        - document.querySelector('.bingo-board')!.getBoundingClientRect().bottom);
      const short = 16 - await room();
      if (short > 0) await page.mouse.wheel(0, Math.ceil(short));
      await expect.poll(room, `${width}×${height}`).toBeGreaterThanOrEqual(16);
      const at = await page.evaluate(() => scrollY), box = (await last.boundingBox())!;
      await page.mouse.click(box.x + box.width / 2, box.y + box.height - 4);
      await expect(last).toHaveAttribute('aria-selected', 'true');
      await expect(button(page, /’ 지우기$/)).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => scrollY)).toBe(at);
      await last.click();
      await expect(last).toHaveAttribute('aria-selected', 'false');
    }
    // Reached with the keyboard, the last cell stands clear of the bar as well.
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.evaluate(() => scrollTo(0, 0));
    await board.locator('.bingo-cell').nth(23).focus();
    await page.keyboard.press('Tab');
    await expect(last).toBeFocused();
    await expect.poll(() => last.evaluate(cell => innerHeight - cell.getBoundingClientRect().bottom)).toBeGreaterThanOrEqual(8);
  });
});

test.describe('on a phone', () => {
  test.use({ isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  test('ten-letter words keep every cell square, and the standings open the other boards', async ({ page }) => {
    test.setTimeout(60_000);
    const everySize = async (board: Locator) => {
      for (const [width, height] of [[320, 640], [1280, 850], [390, 844]]) {
        await page.setViewportSize({ width: width!, height: height! });
        await expectSquare(board, `${width}×${height}`);
      }
    };
    let now = start;
    await page.clock.setFixedTime(new Date(now));
    await page.route('**/api/**', route => route.abort());
    await page.goto('/#/preview/play/bingo');
    await page.getByPlaceholder(/분식집/).fill('열 글자');
    await button(page, '단어를 직접 적을래요').click();
    // 50 different words, each ten full syllables.
    await page.locator('.bingo-field textarea').fill(Array.from({ length: 50 }, (_, i) => '가나다라마바사아자' + String.fromCharCode(0xac00 + i * 28)).join('\n'));
    await button(page, '이 단어로 빙고 열기').click();
    await button(page, '랜덤 채우기').click();
    await expect(button(page, '다시 섞기')).toBeEnabled();
    const board = page.locator('.bingo-board');
    await everySize(board);
    const choices = page.getByRole('region', { name: '시작 아이템' }).getByRole('button');
    await choices.nth(0).click();
    await choices.nth(1).click();
    await button(page, '이 판으로 내기').click();
    const mine = page.getByText('내 차례예요!'), results = page.locator('.bingo-result');
    await expect(mine).toBeVisible();
    await everySize(board);

    // Three lines win: always call from the row that is closest to one.
    for (let turn = 0; !await results.count(); turn++) {
      if (turn < 4) await expectClear(page);
      await page.evaluate(() => {
        const cells = [...document.querySelectorAll<HTMLButtonElement>('button.bingo-cell')];
        const open = [0, 1, 2, 3, 4].map(row => cells.slice(row * 5, row * 5 + 5).filter(cell => !cell.disabled)).filter(row => row.length);
        open.sort((a, b) => a.length - b.length)[0]![0]!.click();
      });
      await button(page, /’ 지우기$/).click();
      await expect(mine).toHaveCount(0);
      // The friends move on their own, also after the reader has won.
      await expect.poll(async () => {
        await page.clock.setFixedTime(new Date(now += 1_500));
        return mine.or(results).count();
      }, { intervals: [350], timeout: 20_000 }).toBeGreaterThan(0);
    }
    // The reader's own board is open; a tap on a name opens that player's.
    const rows = page.locator('.bingo-finals button'), boards = page.locator('.bingo-finals').getByRole('grid');
    await expect(rows).toHaveCount(3);
    await expect(boards).toHaveCount(1);
    await expect(boards).toHaveAccessibleName('yeseo님의 빙고판');
    await page.locator('.bingo-finals button[aria-expanded="false"]').first().click();
    await expect(boards).toHaveCount(2);
    for (const open of await boards.all()) {
      const cells = await open.locator('.bingo-cell').evaluateAll(list => list.map(cell => { const { width, height } = cell.getBoundingClientRect(); return Math.abs(width - height); }));
      expect(cells).toHaveLength(25);
      expect(Math.max(...cells)).toBeLessThanOrEqual(0.1);
    }
    // On a wide window the open boards share the edges of the rows above them.
    for (const [width, height] of WIDE) {
      await page.setViewportSize({ width, height });
      await expect(page.locator('.pc-game')).toHaveCount(width >= 1024 ? 1 : 0);
      const looks = await page.locator('.bingo-finals').evaluate(list => [...list.querySelectorAll('.bingo-board')].map(open => {
        const row = open.closest('li')!.querySelector('button')!.getBoundingClientRect(), box = open.getBoundingClientRect(), cells = [...open.querySelectorAll('.bingo-cell')].map(cell => cell.getBoundingClientRect());
        return { edges: Math.max(Math.abs(row.left - box.left), Math.abs(row.right - box.right)), width: Math.round(box.width), gap: getComputedStyle(open).columnGap, corner: getComputedStyle(open.firstElementChild!).borderRadius,
          skew: Math.max(...cells.map(cell => Math.abs(cell.width - cell.height))) };
      }));
      expect(looks).toHaveLength(2);
      for (const look of looks) {
        expect(look, `${width}×${height}`).toMatchObject({ gap: '3px', corner: '10px' });
        if (width < 1024) expect(look.width).toBe(492);
        else expect(look.width).toBeGreaterThan(450);
        expect(look.edges).toBeLessThanOrEqual(1);
        expect(look.skew).toBeLessThanOrEqual(0.1);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    }
  });
  test('a phrase breaks at its space and never inside a word that fits on a line', async ({ page }) => {
    await page.clock.setFixedTime(new Date(start));
    await page.route('**/api/**', route => route.abort());
    await page.goto('/#/preview/play/bingo');
    await page.getByPlaceholder(/분식집/).fill('카페 메뉴');
    await button(page, '단어를 직접 적을래요').click();
    await page.locator('.bingo-field textarea').fill(Array.from({ length: 50 }, (_, i) => '아이스 아메리카' + String.fromCharCode(0xac00 + i * 28)).join('\n'));
    await button(page, '이 단어로 빙고 열기').click();
    await button(page, '랜덤 채우기').click();
    await expect(button(page, '다시 섞기')).toBeEnabled();
    for (const [width, height] of [[360, 780], [390, 844], [1280, 850]]) {
      await page.setViewportSize({ width: width!, height: height! });
      const broken = await page.locator('.bingo-cell').evaluateAll(cells => cells.map(cell => cell.textContent!).filter((text, i) => {
        const node = cells[i]!.firstChild!, space = text.indexOf(' ');
        return [[0, space], [space + 1, text.length]].some(([from, to]) => {
          const word = document.createRange();
          word.setStart(node, from!);
          word.setEnd(node, to!);
          return word.getClientRects().length > 1;
        });
      }));
      expect(broken, `${width}×${height}`).toEqual([]);
    }
  });
});
