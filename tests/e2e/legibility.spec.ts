import { expect, test, type Page } from '@playwright/test';
import { FEATURES } from '../../shared/balance';
import { begin } from './mystery-steps';

// Text that stands out from what is behind it, controls a thumb can hit and nothing written under 12px, on every screen of the preview.
const SCREENS = ['', '/chat', '/games', '/games/achievements', '/ranking', '/shop', '/profile', '/attendance', '/notifications', '/notifications/notices', '/stock', '/stock/news', '/stock/YKHX',
  '/shop/lotto', '/shop/speetto', '/shop/slot', '/shop/tag', '/shop/tag/inventory', '/game/wake', '/game/offwork', '/game/luck', '/play/bingo', '/play/yacht', '/play/yacht-single',
  '/play/vault', '/play/vault/2026-10-30:1', '/play/quiz', '/play/quiz/2026-12-23:1320', '/play/toilet', '/play/kuji', '/play/catchmind', '/play/catchmind/gallery', '/play/claw', '/play/freethrow', '/play/santa', '/play/subway',
  '/play/curling', '/play/penalty', ...(FEATURES.mystery ? ['/play/mystery'] : []), '/play/escape', '/play/bungeo', '/play/snack', '/play/claw/dolls', '/myroom',
  '/olympics', '/olympics/archery', '/olympics/bowling', '/olympics/rules', '/olympics/medals', '/olympics/medals/days', '/olympics/day/2027-01-04', '/olympics/day/2027-01-04/golf'];

// The words and numbers that stand on the solid coral, or one of its two neighbours: white, by choice, and below the
// contrast asked of everything else. Any other text on that coral is a mistake, and so is a dark one here.
const ON_CORAL = '.primary-button, .todo-action.strong, .streak-node.avail span, .calendar-day i.today, .olympic-week [data-state="now"], .bingo-cell.is-picked, .quiz-option.is-miss > i, .draw-balls i, .ticket-balls i,'
  + '.arcade-callout.is-made strong, .curling-sweep.is-on, .freethrow-callout.is-made strong, .hs-mark.talk.near i, .hs-plan .here, .hs-next, .eg-near, .c6-yes button, .kuji-ticket,'
  + '.mystery-keys .is-submit, .pg-answer button,'
  + '.mr-button'; // 마이룸's own CTA, the same coral and white as .primary-button

test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-24T00:20:00Z'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    localStorage.setItem('yegoom3:launch-gift-seen', '1');
    localStorage.setItem('yegoom3:font-size', 'small');
  });
  await page.route('**/api/**', route => route.abort());
});

/** Waits until nothing more is being written on the screen. */
const still = (page: Page) => page.evaluate(async () => {
  await document.fonts.ready;
  for (let before = '', frames = 0; frames < 10; frames = document.body.textContent === before ? frames + 1 : 0) {
    before = document.body.textContent!;
    await new Promise(requestAnimationFrame);
  }
});

/** What is hard to read or to hit on the page as it stands, with 글자 크기 at 작게. A game or a dialog covers the rest of the page: look `within` it. */
const problems = (page: Page, within = 'body') => page.evaluate(async ([within, onCoral]) => {
  const found = new Set<string>(), root = document.documentElement, scope = document.querySelector(within!)!;
  // What is still fading in counts as hidden, so let it arrive first.
  await Promise.all(scope.getAnimations({ subtree: true }).filter(({ playState, effect }) => playState === 'running' && effect!.getComputedTiming().endTime !== Infinity)
    .map(({ finished }) => finished.catch(() => null)));
  const label = (node: Element) => `${node.tagName.toLowerCase()}.${node.getAttribute('class') ?? ''} "${(node.getAttribute('aria-label') ?? node.textContent!).trim().slice(0, 20)}"`;
  const shown = (node: Element) => node.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !node.closest('.sr-only, [aria-hidden="true"]');

  // Controls: 44px from top to bottom through the middle, with the touch area drawn around the small ones.
  // The rows of the time wheel, the tickets and the days stand in a grid of their own.
  const CONTROL = 'button, a[href], input, textarea, select, summary', GRID = '.wheel-active, .kuji-board, .calendar-grid, .drawing-tools';
  for (const node of scope.querySelectorAll<HTMLElement>(`:is(${CONTROL}):enabled, a[href], summary`)) {
    if (!shown(node) || node.closest(GRID) || node.matches('[type="checkbox"], [type="file"]')) continue;
    node.scrollIntoView({ block: 'center', behavior: 'instant' });
    const { left, width, top, bottom } = node.getBoundingClientRect(), x = left + width / 2;
    const hit = (y: number) => document.elementFromPoint(x, y)?.closest(CONTROL) === node;
    let from = top, to = bottom;
    while (to - from < 44 && hit(from - 1)) from--;
    while (to - from < 44 && hit(to)) to++;
    if (to - from < 43.5) found.add(`${label(node)}: ${Math.round(to - from)}px to hit`);
  }

  const texts: Element[] = [], walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const parent = walker.currentNode.parentElement!;
    if (walker.currentNode.textContent!.trim() && shown(parent)) texts.push(parent);
  }
  if (!texts.length) found.add('nothing to read');
  // Size: 작게 stops at 12px. The few labels drawn smaller than that keep their size; a tag goes by the name beside it.
  const size = (node: Element) => parseFloat(getComputedStyle(node).fontSize), scale = root.style.getPropertyValue('--font-scale');
  const small = texts.filter(node => size(node) < 12 && !node.matches('.nick-tag')).map(node => [node, size(node)] as const);
  root.style.setProperty('--font-scale', '1');
  for (const [node, px] of small) if (px < size(node)) found.add(`${label(node)}: ${px}px, and ${size(node)}px at 크게`);
  root.style.setProperty('--font-scale', scale);

  // Contrast: only where the text stands on one plain colour. The sign over the claw machine is drawn, not written.
  const parts = (color: string) => color.match(/[\d.]+/g)!.map(Number);
  const light = (color: number[]) => color.slice(0, 3).map(part => part / 255).map(part => part <= .03928 ? part / 12.92 : ((part + .055) / 1.055) ** 2.4)
    .reduce((sum, part, index) => sum + part * [.2126, .7152, .0722][index]!, 0);
  for (const node of texts) {
    if (node.closest(':disabled, .claw-sign')) continue;
    const style = getComputedStyle(node);
    let behind: number[] | null = null;
    for (let box: Element | null = node; box && !behind; box = box.parentElement) {
      const { backgroundImage, backgroundColor, opacity } = getComputedStyle(box), color = parts(backgroundColor);
      if (backgroundImage !== 'none' || +opacity < 1 || (color[3] ?? 1) > 0 && (color[3] ?? 1) < 1) break;
      if ((color[3] ?? 1) === 1) behind = color;
    }
    if (!behind) continue;
    if (['244,124,102', '255,142,122', '240,127,108'].includes(behind.slice(0, 3).join())) {
      if (!node.closest(onCoral!)) found.add(`${label(node)}: on coral, but not one of ON_CORAL`);
      if (parts(style.color).slice(0, 3).join() !== '255,255,255') found.add(`${label(node)}: ${style.color} on coral`);
      continue;
    }
    const [less, more] = [light(parts(style.color)), light(behind)].sort((a, b) => a - b), ratio = (more! + .05) / (less! + .05);
    // 3 is enough for large text (24px, or 18.66px in bold) and for the stars, which count as a picture.
    const px = parseFloat(style.fontSize), large = px >= 24 || px >= 18.66 && +style.fontWeight >= 700 || node.matches('.mystery-stars');
    if (node.matches('.mystery-stars i')) continue; // the stars a case does not have
    if (ratio < (large ? 3 : 4.5) - .02) found.add(`${label(node)}: ${ratio.toFixed(2)} to 1`);
  }
  return [...found];
}, [within, ON_CORAL]);

test('on every screen the text is dark enough and 12px or more at 작게, and a control takes a touch in 44px', async ({ page }) => {
  test.setTimeout(120_000);
  for (const path of SCREENS) await test.step(path || '/', async () => {
    await page.goto(`/#/preview${path}`);
    await expect(page.locator('.screen')).toHaveAttribute('data-route', `/preview${path}`);
    // The escape room is drawn over the app, in a layer of its own, and so is 마이룸.
    await expect(page.locator('.screen :is(.game-toolbar, .tab-header, .room), .eg, .myroom').first()).toBeVisible();
    await expect(page.locator('html[data-passage]')).toHaveCount(0);
    await still(page);
    expect.soft(await problems(page), path || '/').toEqual([]);
  });
});

test('and so it is while a game is on, and in the colour picker', async ({ page }) => {
  test.setTimeout(60_000);
  const check = async (what: string, within: string) => {
    await expect(page.locator(within)).toBeVisible();
    await expect(page.locator('html[data-passage]')).toHaveCount(0);
    expect.soft(await problems(page, within), what).toEqual([]);
  };
  await page.goto('/#/preview/play/subway');
  await page.getByRole('button', { name: /출발하기/ }).click();
  await expect(page.locator('.subway-notch').first()).toBeVisible();
  // The train leaves once its cab is drawn, and a run under way asks before it is left.
  await expect(page.locator('.subway-banner')).toContainText('이번 역은', { timeout: 20_000 });
  await check('the train', '.play-shell');
  await page.goto('/#/preview/play/penalty');
  await check('the question before leaving', '.play-quit-dialog');
  await page.getByRole('button', { name: '그만두기' }).click();
  await expect(page.locator('.play-shell')).toHaveCount(0);

  await page.goto('/#/preview/play/penalty');
  await page.getByRole('button', { name: /연습/ }).click();
  await expect(page.locator('.arcade-practice-stats')).toBeVisible();
  await check('the kicks', '.play-shell');

  for (const sport of ['archery', 'bowling', 'golf', 'sprint', 'freethrow', 'curling']) {
    await page.goto(`/#/preview/olympics/${sport}`);
    await page.getByRole('button', { name: /^연습(하기)?$/ }).click();
    await expect(page.locator('.olympic-practice')).toBeVisible();
    // Golf hides both controls until the 3D course is ready.
    if (sport === 'golf') {
      await expect(page.locator('.golf-pin')).toBeVisible({ timeout: 20_000 });
      await expect(page.locator('.golf-view')).toBeVisible();
    }
    await check(`olympic ${sport}`, '.play-shell');
    await page.getByRole('button', { name: '나가기' }).click();
  }

  if (FEATURES.mystery) {
    await begin(page, '/#/preview/play/mystery');
    await check('the case', '.play-shell');
  }

  await page.goto('/#/preview/chat');
  await page.locator('.chat-line', { hasText: '점심에' }).getByRole('button', { name: '반응 남기기' }).press('Enter');
  await check('the menu of a message', '.chat-menu');

  await page.goto('/#/preview/play/catchmind');
  await page.locator('.pg-answer input').fill('선인장');
  await page.locator('.pg-answer button').click();
  await page.getByRole('button', { name: '다음 그림 그리기' }).click();
  await page.getByRole('button', { name: '색상 고르기' }).click();
  await check('the colours', '.color-picker-dialog');
});

// The PC layout has rules of its own for the same screens: a pointer needs the same 44px, and the text the same contrast.
test.describe('on a PC', () => {
  test.use({ viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false });
  const PC_SCREENS = ['', '/games', '/games/achievements', '/ranking', '/shop', '/profile', '/chat', '/notifications', '/notifications/notices', '/attendance',
    '/game/wake', '/shop/lotto', '/shop/tag', '/play/kuji', '/play/snack', '/play/quiz', '/play/claw', '/play/subway', '/stock', '/olympics', '/olympics/archery', '/olympics/day/2027-01-04'];

  // The widest layout, and the smallest window that still gets it, where the columns and their controls are at their tightest.
  for (const [width, height] of [[1440, 900], [1024, 540]] as const) test(`at ${width} × ${height} the text is as dark, nothing is under 12px at 작게, and a control takes a pointer in 44px`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height });
    for (const path of PC_SCREENS) await test.step(path || '/', async () => {
      await page.goto(`/#/preview${path}`);
      await expect(page.locator('.pc-shell .screen')).toHaveAttribute('data-route', `/preview${path}`);
      await expect(page.locator('.pc-header nav')).toBeVisible();
      await expect(page.locator('html[data-passage]')).toHaveCount(0);
      await still(page);
      expect.soft(await problems(page), path || '/').toEqual([]);
    });
  });

  test('and in what opens over the page: the alerts under the bell', async ({ page }) => {
    await page.goto('/#/preview');
    await page.locator('.pc-bell > button').click();
    await expect(page.locator('.pc-alerts .notification-row').first()).toBeVisible();
    await still(page);
    expect.soft(await problems(page, '.pc-alerts')).toEqual([]);
  });
});
