import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { openEditor, openRecords } from './profile-steps';

// What the design review of 2026-12-24 measured by hand, on the sizes it used.
type Size = readonly [width: number, height: number];
const SMALL: Size = [320, 640], PHONE: Size = [390, 844], WIDE: Size = [1280, 850];
/** What a wide window leaves under the app (--column-gap). */
const COLUMN_GAP = 32;
const KEYBOARD = 300;

/** The preview in a window of its own: a phone for the narrow sizes. */
async function at(browser: Browser, [width, height]: Size, look: (page: Page) => Promise<void>) {
  const phone = width < 600;
  const page = await browser.newPage({ viewport: { width, height }, isMobile: phone, hasTouch: phone, serviceWorkers: 'block', reducedMotion: 'reduce' });
  await page.clock.setFixedTime(new Date('2026-12-24T00:20:00Z'));
  await page.addInitScript(() => localStorage.setItem('yegoom3:launch-gift-seen', '1'));
  await page.route('**/api/**', route => route.abort());
  await test.step(`${width}×${height}`, () => look(page));
  await page.close();
}
/** Opens a screen and waits until it, and not the one before it, is on show. */
async function open(page: Page, path = '') {
  await page.goto(`/#/preview${path}`);
  await expect(page.locator('.screen')).toHaveAttribute('data-route', `/preview${path}`);
  await expect(page.locator('.pc-header nav, .screen :is(.game-toolbar, .tab-header, .room):visible').first()).toBeVisible();
  await expect(page.locator('html[data-passage]')).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
}
const box = async (locator: Locator) => (await locator.boundingBox())!;

test('wide content cannot move the page sideways or block vertical scrolling', async ({ browser }) => {
  for (const size of [SMALL, PHONE, [768, 844] as const, WIDE]) await at(browser, size, async page => {
    await open(page, '/game/commute');
    // Stress the document outside the app shell, where popups and effects mount.
    await page.addStyleTag({ content: 'body::after { content: ""; display: block; width: calc(100% + 220px); height: 120vh; }' });
    const scroll = await page.evaluate(() => {
      const root = document.documentElement;
      window.scrollTo({ left: 220, top: 80, behavior: 'instant' });
      return { overflow: root.scrollWidth > root.clientWidth, x: scrollX, y: scrollY,
        overscroll: getComputedStyle(root).overscrollBehaviorX };
    });
    expect(scroll).toEqual({ overflow: false, x: 0, y: 80, overscroll: 'none' });
  });
});

test('the button bar and the tabs end with the app, also in a wide window', async ({ browser }) => {
  for (const size of [SMALL, PHONE, WIDE]) await at(browser, size, async page => {
    const end = size[0] < 600 ? size[1] : size[1] - COLUMN_GAP;
    for (const [path, pinned, gap] of [['/games', '.tabbar', 16], ['/play/vault', '.bottom-bar', 0]] as const) {
      await open(page, path);
      if (path === '/games' && size === WIDE) {
        const header = page.locator('.pc-header');
        await expect(page.locator('.tabbar')).toBeHidden();
        expect((await box(header)).y).toBe(0);
        await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
        expect((await box(header)).y).toBe(0);
        expect((await box(header)).width).toBe(await page.locator('.app-shell').evaluate(node => node.clientWidth));
        continue;
      }
      if (path === '/play/vault' && size === WIDE) {
        const vault = await box(page.locator('.vault-stage')), form = await box(page.locator('.vault-form'));
        expect(vault.x + vault.width).toBeLessThan(form.x);
        expect(form.y).toBeCloseTo(vault.y, 0);
        await expect(page.locator('.vault-form .pc-game-actions')).toBeInViewport({ ratio: 1 });
        continue;
      }
      const bottom = (selector: string) => page.locator(selector).evaluate(node => node.getBoundingClientRect().bottom);
      expect(await bottom(pinned), `${path} at the top`).toBeCloseTo(end - gap, 0);
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      expect(await bottom(pinned), `${path} at the end`).toBeCloseTo(end - gap, 0);
      expect(Math.abs(await bottom('.app-shell') - end), path).toBeLessThanOrEqual(1);
    }
  });
});

test('in a wide window the bar over a scrolled screen keeps the colour of its page', async ({ browser }) => {
  await at(browser, WIDE, async page => {
    await open(page, '/play/yacht');
    await page.getByText('게임 시작하기').click();
    const bar = page.locator('.game-toolbar');
    // The ordinary desktop scorecard fits on one screen. Exercise scrolling with a taller card.
    await page.locator('.yacht-card').evaluate(card => { card.style.minHeight = '1200px'; });
    for (const top of [90, 180, 270]) {
      await page.evaluate(() => scrollTo(0, 0));
      await expect(bar).not.toHaveClass(/is-stuck/);
      // Any change on the screen has the colour read again, here in the frame it scrolls in:
      // the bar is not back at the top yet, and a card or a purple button is there instead.
      await page.evaluate(top => { scrollTo(0, top); document.querySelector('.yacht-card')!.classList.toggle('changed'); }, top);
      await expect(bar).toHaveClass(/is-stuck/);
      await expect(bar, `${top}px down`).toHaveCSS('background-color', 'rgb(232, 223, 252)');
    }
  });
});

/** Everything the key stops at, and which of it is partly under the header or
 * under what is pinned to the bottom. The focus line counts as part of it. */
async function walk(page: Page, key: 'Tab' | 'Shift+Tab') {
  const seen: string[] = [], covered: string[] = [];
  await page.evaluate(() => { Object.assign(window, { walked: new Set<Element>() }); });
  for (;;) {
    await page.keyboard.press(key);
    const stop = await page.evaluate(() => {
      const node = document.activeElement!, walked = (window as unknown as { walked: Set<Element> }).walked;
      if (node === document.body || walked.has(node)) return null;
      walked.add(node);
      const name = node.getAttribute('aria-label') ?? node.textContent!.trim().slice(0, 24);
      if (node.closest('.pc-header, .game-toolbar, .tab-header, .bottom-bar, .tabbar')) return { name, short: 0 };
      const style = getComputedStyle(node), line = style.outlineStyle === 'none' ? 0 : parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
      const edge = (selector: string, side: 'top' | 'bottom') => [...document.querySelectorAll(selector)]
        .filter(bar => bar.checkVisibility()).map(bar => bar.getBoundingClientRect()[side]);
      const { top, bottom } = node.getBoundingClientRect();
      const room = [Math.max(0, ...edge('.pc-header, .game-toolbar, .tab-header', 'bottom')), Math.min(innerHeight, ...edge('.bottom-bar, .tabbar', 'top'))] as const;
      return { name, short: Math.round(Math.max(room[0] - (top - line), bottom + line - room[1])) };
    });
    if (!stop) return { seen, covered };
    seen.push(stop.name);
    if (stop.short > 0) covered.push(`${stop.name}: ${stop.short}px`);
  }
}

test('whatever the keyboard is on shows whole, with its line, in both directions', async ({ browser }) => {
  const pages: [Size, string, number][] = [[SMALL, '/shop/lotto', 25], [WIDE, '/ranking', 8], [WIDE, '/profile', 8], [PHONE, '/stock', 8]];
  for (const [size, path, atLeast] of pages) await at(browser, size, async page => {
    await open(page, path);
    const down = await walk(page, 'Tab');
    expect(down.seen.length, path).toBeGreaterThan(atLeast);
    expect(down.covered, `${path} with Tab`).toEqual([]);
    expect((await walk(page, 'Shift+Tab')).covered, `${path} with Shift+Tab`).toEqual([]);
  });
});

test('a press on a pinned button does its own job, and a headline never opens the company next to it', async ({ browser }) => {
  await at(browser, PHONE, async page => {
    await open(page, '/play/kuji');
    const sheet = page.getByRole('dialog'), tickets = page.locator('.kuji-board button:enabled');
    const edges = (height: number) => [2, height / 2, height - 2];
    for (const part of [0, 1, 2]) {
      await tickets.first().click();
      // Right over it stands 고르기 지우기, which is easier to hit than it looks.
      const draw = await box(page.getByRole('button', { name: /^1장 뽑기/ }));
      await page.touchscreen.tap(draw.x + draw.width - 60, draw.y + edges(draw.height)[part]!);
      await expect(sheet).toHaveAccessibleName('뽑은 쿠지');
      await sheet.getByRole('button', { name: '닫기', exact: true }).click();
      await expect(sheet).toHaveCount(0);
    }

    await open(page, '/play/vault');
    const amount = page.getByLabel('얼마를 챙길까요?');
    await amount.fill('3000');
    const take = page.getByRole('button', { name: '3,000G 챙기기' }), bar = await box(take);
    await expect(page.locator('.tabbar')).toBeHidden();
    for (const y of edges(bar.height)) {
      await page.touchscreen.tap(bar.x + bar.width / 2, bar.y + y);
      await expect(sheet).toHaveAccessibleName('금액 확정');
      await sheet.getByRole('button', { name: '다시 고르기' }).click();
      await expect(sheet).toHaveCount(0);
      await expect(amount).toHaveValue('3,000');
    }

    // A tab answers anywhere in its fifth of the bar, on the bar's own line too.
    await open(page, '/games');
    const tabs = await box(page.locator('.tabbar'));
    for (const [index, name] of ['홈', '게임', '랭킹', '상점', '내 정보'].entries()) for (const y of [1, tabs.height / 2, tabs.height - 1]) {
      const x = tabs.x + 4 + (tabs.width - 8) / 5 * (index + .5);
      expect(await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.closest('button')?.textContent, [x, tabs.y + y])).toBe(name);
    }

    // Each article: the company answers within 44px of its own line, the rest opens the text.
    await open(page, '/stock/news');
    const articles = page.locator('.stock-news-item').filter({ has: page.locator('button.news-stock') });
    const taken = await articles.evaluateAll(list => list.slice(0, 3).map(item => {
      item.scrollIntoView({ block: 'center' });
      const { left, top, bottom } = item.getBoundingClientRect(), company = item.querySelector('button.news-stock')!, title = item.querySelector('h3 button')!;
      const line = title.getBoundingClientRect(), hit = (y: number) => document.elementFromPoint(left + 24, y)?.closest('button');
      let height = 0;
      for (let y = Math.ceil(top) - 20; y < bottom; y++) if (hit(y) === company) height++;
      return { height, ofTitle: [line.top + 1, line.top + line.height / 2, line.bottom - 1].every(y => hit(y) === title), end: hit(bottom - 2) === title };
    }));
    expect(taken).toHaveLength(3);
    for (const item of taken) expect(item).toEqual({ height: 44, ofTitle: true, end: true });
  });
});

/** A keyboard comes up in one of two ways: over the page (iPhone) or taking its height (Android). */
async function raiseKeyboard(page: Page, [width, height]: Size, way: 'over' | 'under') {
  if (way === 'under') return page.setViewportSize({ width, height: height - KEYBOARD });
  await page.evaluate(covered => {
    const viewport = window.visualViewport!, whole = viewport.height;
    Object.defineProperty(viewport, 'height', { configurable: true, get: () => whole - covered });
    viewport.dispatchEvent(new Event('resize'));
  }, KEYBOARD);
}

test('over the keyboard, both the field being typed in and the button that sends it stay on show', async ({ browser }) => {
  test.setTimeout(60_000);
  const manual = (page: Page) => page.getByRole('button', { name: '단어를 직접 적을래요' }).click();
  const fields: [path: string, field: string, first?: (page: Page) => Promise<void>][] = [['/play/bingo', '.bingo-field input'],
    ['/play/bingo', '.bingo-field textarea', manual], ['/play/vault', '#vault-input'], ['/play/catchmind', '.pg-answer input'], ['/game/luck', '.hint-input textarea']];
  for (const size of [SMALL, PHONE]) for (const way of ['over', 'under'] as const) await at(browser, size, async page => {
    for (const [path, selector, first] of fields) {
      await page.setViewportSize({ width: size[0], height: size[1] });
      await open(page, path);
      await page.reload(); // drops the last keyboard
      await first?.(page);
      const field = page.locator(selector), bar = page.locator('.bottom-bar');
      await field.tap();
      await raiseKeyboard(page, size, way);
      const keys = size[1] - KEYBOARD;
      await expect.poll(async () => { const { y, height } = await box(bar); return Math.round(y + height); }, `${path} ${way}`).toBe(keys);
      const typed = await box(field), send = await box(bar.locator('button').first());
      expect(typed.y, `${path} ${way}: the field under the header`).toBeGreaterThanOrEqual((await box(page.locator('.game-toolbar'))).height);
      expect(send.y + send.height, `${path} ${way}: the button`).toBeLessThanOrEqual(keys);
      if (!await bar.locator(selector).count()) expect(typed.y + typed.height, `${path} ${way}: the field over the bar`).toBeLessThanOrEqual((await box(bar)).y);
    }
  });
});

test('signing in fits over the keyboard of the smallest phone', async ({ browser }) => {
  await at(browser, [320, SMALL[1] - KEYBOARD], async page => {
    await page.route('**/api/**', route => route.fulfill({ status: 401, json: { error: { code: 'UNAUTHORIZED', message: '로그인이 필요해요.' } } }));
    await page.goto('/');
    for (const field of ['아이디', '비밀번호']) await expect(page.getByLabel(field, { exact: true })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('button', { name: '예굼방 들어가기' })).toBeInViewport({ ratio: 1 });
  });
});

/** Texts that some box cuts off, or that leave the screen. */
const cut = (page: Page, selector: string) => page.locator(selector).evaluateAll(nodes => nodes.flatMap(node => {
  if (node.closest('.sr-only')) return [];
  const range = document.createRange();
  range.selectNodeContents(node);
  const text = range.getBoundingClientRect();
  let over = Math.max(-text.left, text.right - innerWidth);
  for (let clip: Element | null = node; clip && clip !== document.body; clip = clip.parentElement) {
    const style = getComputedStyle(clip), edge = clip.getBoundingClientRect();
    if (style.overflowX !== 'visible' && style.display !== 'inline') over = Math.max(over, text.right - edge.right, edge.left - text.left);
    if (style.overflowY === 'hidden' || style.overflowY === 'clip') over = Math.max(over, text.bottom - edge.bottom, edge.top - text.top);
  }
  return over > 1.5 ? [`${node.textContent!.trim()}: ${Math.round(over)}px`] : [];
}));

test('the longest nickname and a long tag show whole on the smallest phone', async ({ browser }) => {
  const NAME = '반짝반짝빛나는토끼곰', TAG = '방구 냄새가 지독한';
  await at(browser, SMALL, async page => {
    await open(page, '/profile');
    await openEditor(page);
    await page.getByLabel('닉네임', { exact: true }).fill(NAME);
    await page.getByRole('button', { name: '닉네임 저장', exact: true }).click();
    await expect(page.locator('.profile-summary h1')).toContainText(NAME);

    await open(page, '/shop/tag');
    await page.evaluate(() => { Math.random = () => .515; }); // draws the longest tag
    await page.locator('.bottom-bar .primary-button').click();
    await page.getByRole('dialog', { name: '구매 확인' }).getByRole('button', { name: '뽑기', exact: true }).click();
    const result = page.getByRole('dialog').filter({ hasText: TAG });
    await expect(result).toContainText(NAME);
    expect(await cut(page, 'dialog[open] :is(strong, h2, .nick-tag, p)')).toEqual([]);
    await result.getByRole('button', { name: '지금 달기' }).click();
    await result.getByRole('button', { name: '닫기', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    for (const [path, names] of [['', '.room-name, .room-name *'], ['/profile', '.profile-summary h1, .profile-summary h1 *'], ['/ranking', '.podium-name']] as const) {
      await open(page, path);
      await expect(page.locator(names).filter({ hasText: NAME }).first()).toBeVisible();
      expect(await cut(page, names), path || '/').toEqual([]);
    }
    // The week's ranking at the end of home: the points stand clear of the name.
    await open(page);
    const row = page.locator('.ranking-preview-row').filter({ hasText: NAME }), points = await box(row.locator('b').last());
    expect(await cut(page, '.ranking-preview-main > span:first-child *')).toEqual([]);
    for (const part of [row.getByText(TAG), row.getByText(NAME), row.getByText('(나)')]) {
      const { x, width } = await box(part);
      expect(x + width).toBeLessThanOrEqual(points.x);
    }
    await open(page, '/profile');
    await openRecords(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(SMALL[0]);
  });
});

test('wider text spacing keeps the score, rank and every game name inside their columns', async ({ browser }) => {
  for (const size of [SMALL, PHONE]) await at(browser, size, async page => {
    await open(page);
    // The text spacing that WCAG 1.4.12 asks a page to survive.
    await page.addStyleTag({ content: '* { line-height: 1.5 !important; letter-spacing: .12em !important; word-spacing: .16em !important } p { margin-bottom: 2em !important }' });
    const room = page.locator('.room');
    await expect(room.locator('.home-points')).toContainText('점');
    await expect(room.getByText(/주간 \d+위/)).toBeVisible();
    expect(await cut(page, '.room .home-points, .room :is(p, span, button, a):not(:has(*))')).toEqual([]);
    const names = page.locator('.home-grid.five strong');
    await expect(names).toHaveCount(16);
    expect(await names.evaluateAll(labels => labels.filter(label => {
      const tile = label.parentElement!.getBoundingClientRect();
      const text = document.createRange();
      text.selectNodeContents(label);
      return Array.from(text.getClientRects()).some(r => r.left < tile.left - 0.5 || r.right > tile.right + 0.5 || r.bottom > tile.bottom);
    }).map(label => label.textContent))).toEqual([]);
    const { y, height } = await box(room), rank = await box(room.getByText(/주간 \d+위/));
    expect(rank.y + rank.height).toBeLessThanOrEqual(y + height);
  });
});

test('on a phone every yacht cell keeps its name and its whole rule clear of the points', async ({ browser }) => {
  for (const size of [SMALL, [360, 780], PHONE] as const) await at(browser, size, async page => {
    await open(page, '/play/yacht');
    await page.getByText('게임 시작하기').click();
    // Fixed dice, so every rule gets its two digits in one of the rolls.
    for (const dice of [[1, 2, 3, 4, 5], [6, 6, 6, 6, 6], [6, 6, 6, 5, 5]]) {
      await page.evaluate(values => { let next = 0; Math.random = () => (values[next++ % values.length]! - .5) / 6; }, dice);
      await page.locator('.yacht-roll').click();
      const cells = page.locator('.yacht-cell');
      await expect(cells.filter({ hasText: '초이스' })).toContainText(`+${dice.reduce((sum, value) => sum + value, 0)}`);
      await page.evaluate(() => document.fonts.ready);
      expect(await cells.evaluateAll(all => all.filter(cell => {
        const rule = cell.querySelector('small')!, room = rule.getBoundingClientRect(), points = cell.querySelector('.yacht-points')!.getBoundingClientRect();
        const text = document.createRange();
        text.selectNodeContents(cell.querySelector('.yacht-cell-label')!);
        const parts = [...text.getClientRects()];
        // Letters come out a pixel wider on some devices, so two must be left.
        return room.height > 31 || parts.some(part => part.bottom > room.bottom + 1 || part.right > points.left - 2);
      }).map(cell => cell.getAttribute('aria-label'))), dice.join('')).toEqual([]);
    }
  });
});

test('ticket outcomes move together below the five numbers only when space runs out', async ({ browser }) => {
  for (const size of [SMALL, [360, 780], PHONE] as const) await at(browser, size, async page => {
    await open(page, '/shop/lotto');
    await page.locator('summary.record-row').first().click();
    const list = page.locator('.ticket-list').first();
    const row = list.locator('.lotto-ticket').first();
    const balls = row.locator('.ticket-balls i');
    await expect(balls).toHaveCount(5);
    await expect(row.locator('.ticket-result')).toHaveText('2등 · +3,000G');
    const tray = await box(list), first = await box(balls.first()), last = await box(balls.last());
    const result = await box(row.locator('.ticket-result'));
    expect(first.y).toBeCloseTo(last.y, 0);
    expect(tray.x + tray.width - result.x - result.width).toBeCloseTo(14, 0);
    if (size[0] === 320) expect(result.y).toBeGreaterThan(first.y + first.height);
    else {
      expect(result.x).toBeGreaterThan(last.x + last.width);
      expect(result.y).toBeLessThan(first.y + first.height);
    }
  });
});

test('game art is centred at 80%, except for the 104% 방탈출 grid tile', async ({ browser }) => {
  const escapeArt = '.home-tile > .home-icon > img[src*="/escape/art/tile.webp"]';
  for (const size of [SMALL, PHONE]) await at(browser, size, async page => {
    for (const [path, selector] of [
      ['', '.home-icon'], ['/games', '.game-row-icon, .waiting-icon, .home-icon'],
      ['/shop', '.shop-icon'], ['/notifications', '.notification-icon'], ['/play/freethrow', '.set-lobby-art'],
    ] as const) {
      await open(page, path);
      const icons = page.locator(`:is(${selector}) > img`);
      await expect(icons.first()).toBeVisible();
      if (path === '' || path === '/games') await expect(page.locator(escapeArt)).toHaveCount(1);
      const mismatches = await icons.evaluateAll((images, escape) => images.filter(img => {
        const art = img.getBoundingClientRect(), tile = img.parentElement!.getBoundingClientRect();
        const scale = img.matches(escape) ? 1.04 : .8;
        return Math.abs(art.width - tile.width * scale) > .1 || Math.abs(art.height - tile.height * scale) > .1
          || Math.abs((art.left - tile.left) - (tile.right - art.right)) > 1
          || Math.abs((art.top - tile.top) - (tile.bottom - art.bottom)) > 1
          || getComputedStyle(img).objectFit !== 'contain';
      }).map(img => img.getAttribute('src')), escapeArt);
      expect(mismatches, path || '/').toEqual([]);
    }
  });
});

test('the line under a game’s name has the whole column to itself, whatever its words measure', async ({ browser }) => {
  for (const size of [SMALL, PHONE]) await at(browser, size, async page => {
    for (const [path, selector] of [['/play/freethrow', '.set-lobby-text'], ['/play/curling', '.set-lobby-text'], ['/olympics/shooting', '.set-lobby-text'], ['/olympics', '.olympic-hero-head > div']] as const) {
      await open(page, path);
      const column = page.locator(selector);
      await expect(column.locator('p')).toBeVisible();
      const widths = await column.evaluate(node => [node, ...node.querySelectorAll(':scope > :is(h2, p)')].map(part => Math.round(part.getBoundingClientRect().width)));
      expect(widths, path).toEqual([widths[0], widths[0], widths[0]]);
    }
  });
});

test('home and games grids leave exactly 8px from each icon to the game name', async ({ browser }) => {
  for (const size of [SMALL, PHONE]) await at(browser, size, async page => {
    for (const path of ['', '/games']) {
      await open(page, path);
      const tiles = page.locator('.home-grid .home-tile');
      await expect(tiles.first()).toBeVisible();
      const gaps = await tiles.evaluateAll(nodes => nodes.map(tile => {
        const icon = tile.querySelector(':scope > .home-icon')!, name = tile.querySelector(':scope > strong')!;
        return { name: name.textContent, gap: name.getBoundingClientRect().top - icon.getBoundingClientRect().bottom };
      }));
      for (const { name, gap } of gaps) expect(gap, `${path || '/'} ${name}`).toBe(8);
    }
  });
});
