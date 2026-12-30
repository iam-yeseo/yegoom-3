import { mkdir } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

const court = (page: Page) => page.locator('.freethrow-court');
const canvas = (page: Page) => page.locator('.freethrow-court canvas');
test.use({ serviceWorkers: 'block' });

/** A finger path sampled at 16ms intervals. Give each pointer sample its own
 * timestamp so a busy renderer can't change the requested swipe velocity.
 * The game clock, releases, moving hoop and flights still run in real time. */
async function flick(page: Page, speed: number, slope = 0, { rise = 10 } = {}) {
  const box = (await canvas(page).boundingBox())!;
  await page.evaluate(({ x, y, height, speed, slope, rise }) => new Promise<void>(resolve => {
    const target = document.querySelector('.freethrow-court canvas')!;
    const step = 16, pull = 6, perStep = speed * height * step / 1000, start = performance.now();
    let i = 0;
    const fire = (type: string, px: number, py: number) => {
      const event = new PointerEvent(type, { clientX: px, clientY: py, pointerId: 7, isPrimary: true, bubbles: true, button: 0 });
      Object.defineProperty(event, 'timeStamp', { value: start + step * i });
      target.dispatchEvent(event);
    };
    fire('pointerdown', x, y);
    const tick = () => {
      i++;
      if (i <= pull) fire('pointermove', x, y + i * 9);
      else {
        const k = i - pull, px = x + slope * perStep * k, py = y + pull * 9 - perStep * k;
        if (k < rise) fire('pointermove', px, py); else { fire('pointerup', px, py); resolve(); return; }
      }
      setTimeout(tick, step);
    };
    setTimeout(tick, step);
  }), { x: box.x + box.width / 2, y: box.y + box.height * (423 / 560), height: box.height, speed, slope, rise });
}
const idle = (page: Page) => expect(court(page)).toHaveAttribute('data-mode', 'idle', { timeout: 6000 });
/** Balls whose result is known (data-decided) and balls that have left the hand (data-thrown). */
const count = async (page: Page, name: 'thrown' | 'decided') => Number(await court(page).getAttribute(`data-${name}`));
/** Throws for a whole official set: the 30 seconds start with the first ball
 * and every ball let go in time counts, however many are still in the air.
 * Returns how many balls left the hand and how many went in. */
async function throwSet(page: Page, speed: (i: number) => number) {
  const over = page.locator('.freethrow-lock');
  for (let i = 0; !(await over.isVisible()); i++) {
    await flick(page, speed(i));
    // The next ball is in the hand a moment after a release, while the last one is still flying.
    await expect(court(page)).toHaveAttribute('data-mode', 'idle', { timeout: 3000 });
  }
  // Balls already in the air when the time ran out are still judged.
  await expect(over).toContainText('시간 끝!', { timeout: 8000 });
  await expect.poll(async () => await count(page, 'decided') === await count(page, 'thrown'), { timeout: 8000 }).toBe(true);
  const thrown = await count(page, 'thrown');
  const goals = Number((await page.locator('.freethrow-clock-goals').innerText()).replace(/\D/g, ''));
  return { thrown, goals };
}

test('free-throw practice plays full screen in preview without the server and explains every shot', async ({ page }) => {
  const api: string[] = [];
  await page.route('**/api/**', route => { api.push(route.request().url()); return route.abort(); });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/preview/games');
  const tile = page.locator('.home-tile', { hasText: '자유투' });
  await expect(tile).toContainText('도전 가능');
  await tile.click();
  await expect(page).toHaveURL(/#\/preview\/play\/freethrow$/);
  await expect(page.getByRole('heading', { name: '자유투 익스트림' })).toBeVisible();
  await mkdir('docs/screenshots', { recursive: true });
  await page.screenshot({ path: 'docs/screenshots/freethrow-lobby-390.png', fullPage: true });
  await page.getByRole('button', { name: '연습', exact: true }).click();
  const shell = page.getByRole('region', { name: '자유투 연습' });
  await expect(shell).toBeVisible();
  await expect(court(page)).toHaveAttribute('data-mode', 'idle');
  await page.screenshot({ path: 'docs/screenshots/freethrow-practice-idle-390.png' });

  // A tap is not a throw: the ball goes back and the hint explains the motion.
  await flick(page, 2.4, 0, { rise: 1 });
  await expect(page.locator('.freethrow-status')).toContainText('위로 빠르게 쓸어 올리며');
  await expect(page.locator('.freethrow-practice-stats')).toContainText('0/0');

  // A straight flick at a comfortable speed lands in the scoring band.
  await flick(page, 2.45);
  await expect(page.locator('.freethrow-callout')).toHaveClass(/is-made/, { timeout: 4000 });
  await expect(page.locator('.freethrow-practice-stats')).toContainText('1/1');
  const power = Number(await page.locator('.freethrow-meter b').innerText());
  expect(power).toBeGreaterThanOrEqual(51);
  expect(power).toBeLessThanOrEqual(59);
  await expect(page.locator('.freethrow-aim b')).toHaveText('가운데');
  await page.screenshot({ path: 'docs/screenshots/freethrow-practice-made-390.png' });
  await idle(page);

  // Leaning hard to the left misses left, and the copy says so.
  await flick(page, 2.45, -0.8);
  await expect(page.locator('.freethrow-callout')).toHaveClass(/is-miss/, { timeout: 4000 });
  await expect(page.locator('.freethrow-callout strong')).toContainText('왼쪽');
  await expect(page.locator('.freethrow-aim b')).toContainText('왼쪽');
  await expect(page.locator('.freethrow-practice-stats')).toContainText('1/2');
  await idle(page);

  // Too gentle falls short.
  await flick(page, 1.0);
  await expect(page.locator('.freethrow-callout strong')).toHaveText('짧았어요', { timeout: 4000 });
  await idle(page);
  // Practice closes without asking.
  await page.getByRole('button', { name: '나가기' }).click();
  await expect(shell).toHaveCount(0);
  expect(api).toEqual([]);
});

test('practice moves the board and rim on the first grab, repeats all five stages and never locks', async ({ page }) => {
  await page.clock.install();
  await page.goto('/#/preview/play/freethrow');
  await page.getByRole('button', { name: '연습', exact: true }).click();
  await idle(page);
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 6000));
  const stage = page.locator('.freethrow-stage');
  await expect(stage).toHaveText('골대 고정');
  // Read the actual orange target and rim on the canvas, independently of the stage label.
  const centres = () => canvas(page).evaluate((element: HTMLCanvasElement) => [120, 174].map(y => {
    const pixels = element.getContext('2d')!.getImageData(0, Math.round(y * element.height / 560), element.width, 1).data;
    const xs = [];
    for (let i = 0; i < pixels.length; i += 4) if (pixels[i] - pixels[i + 1] > 60) xs.push(i / 4);
    return (xs[0] + xs[xs.length - 1] + 1) / 2 * 360 / element.width;
  }));
  const initial = await centres();
  const box = (await canvas(page).boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height * 500 / 560);
  const advance = async (ms: number, label: string) => {
    await page.clock.fastForward(ms);
    await page.clock.runFor(32);
    await expect(stage).toHaveText(label);
  };
  await advance(4000, '골대 고정');
  expect(await centres()).toEqual(initial);
  await advance(2400, '천천히 이동');
  const [board, rim] = await centres();
  expect(Math.abs(board - initial[0])).toBeGreaterThan(15);
  expect(Math.abs(board - rim)).toBeLessThan(4);
  await advance(7600, '넓게 이동');
  await advance(7000, '빠르게 이동');
  await advance(5000, '속도 변화');
  await advance(5000, '골대 고정');
  expect(await centres()).toEqual(initial);
  await expect(page.locator('.freethrow-lock')).toHaveCount(0);
  expect(await count(page, 'thrown')).toBe(0);
});

test('free-throw sound preference survives a reload and the court fits short and wide screens', async ({ page }) => {
  await page.route('**/api/**', route => route.abort());
  await page.setViewportSize({ width: 560, height: 980 });
  await page.goto('/#/preview/play/freethrow');
  await page.getByRole('button', { name: '연습', exact: true }).click();
  await expect(page.getByRole('button', { name: '소리 끄기' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '소리 끄기' }).click();
  await page.reload();
  await page.getByRole('button', { name: '연습', exact: true }).click();
  await expect(page.getByRole('button', { name: '소리 켜기' })).toHaveAttribute('aria-pressed', 'false');
  for (const [width, height] of [[560, 980], [390, 600], [1024, 640], [1280, 720], [1440, 900]] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(150);
    const box = (await canvas(page).boundingBox())!;
    expect(box.width / box.height).toBeCloseTo(360 / 560, 2);
    // The readout stays beside the court on desktop and below it on mobile.
    expect(box.y + box.height).toBeLessThanOrEqual(height);
    const readout = (await page.locator('.freethrow-readout').boundingBox())!;
    expect(readout.y + readout.height).toBeLessThanOrEqual(height);
    if (width >= 1024) expect(readout.x).toBeGreaterThan(box.x + box.width);
    else expect(readout.y).toBeGreaterThan(box.y + box.height);
    const size = await canvas(page).evaluate((element: HTMLCanvasElement) => ({ width: element.width, css: element.getBoundingClientRect().width }));
    expect(size.width).toBeGreaterThanOrEqual(Math.round(size.css));
  }
  await page.setViewportSize({ width: 560, height: 980 });
  await flick(page, 2.45);
  await expect(page.locator('.freethrow-callout')).toHaveClass(/is-made/, { timeout: 4000 });
  await page.screenshot({ path: 'docs/screenshots/freethrow-practice-made-560.png' });
});

test('an official preview set runs for 30 seconds, counts every ball thrown in time and shows the result', async ({ page }) => {
  // The set itself lasts 30 seconds.
  test.setTimeout(90_000);
  await page.route('**/api/**', route => route.abort());
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/preview/play/freethrow');
  const gold = async () => Number((await page.locator('.game-toolbar .gold').innerText()).replace(/\D/g, ''));
  const before = await gold();
  await page.getByRole('button', { name: '세트 시작하기' }).click();
  await expect(page.getByRole('region', { name: '자유투 공식 도전' })).toBeVisible();
  // The clock waits for the first ball.
  await expect(page.locator('.freethrow-clock-time')).toHaveText('30초');
  await expect(page.locator('.freethrow-status')).toContainText('첫 공을 잡는 순간부터 30초예요.');
  // 1.3 falls short with margin above the too-slow cutoff even on a busy machine.
  const { thrown, goals } = await throwSet(page, i => (i % 2 ? 1.3 : 2.45));
  // Far more than the old ten balls fit in 30 seconds, and balls overlap in the air.
  expect(thrown).toBeGreaterThan(15);
  expect(goals).toBeGreaterThanOrEqual(1);
  expect(goals).toBeLessThan(thrown);
  const result = page.locator('.play-result-dialog');
  await expect(result).toContainText(`${goals}골 성공!`);
  // Half a point and 5G a goal.
  await expect(result).toContainText(`+${goals * 0.5}점 · +${goals * 5}G`);
  await expect(result).toContainText('기록했어요');
  await page.screenshot({ path: 'docs/screenshots/freethrow-official-result-390.png' });
  await result.getByRole('button', { name: '확인' }).click();
  await expect(page.locator('.play-shell')).toHaveCount(0);
  await expect(page.locator('.set-lobby-card')).toContainText(`${goals}골 성공!`);
  await expect(page.locator('.set-lobby-card')).toContainText(`${thrown}구를 던졌어요`);
  await expect(page.locator('.set-marks i')).toHaveCount(thrown);
  // The page behind scrolls again: nothing of the play view's lock is left.
  expect(await page.evaluate(() => [document.body.style.overflow, document.body.style.position, document.documentElement.style.overflowY, document.documentElement.dataset.playOpen ?? ''])).toEqual(['', '', '', '']);
  expect(await gold()).toBe(before + goals * 5);
  await expect(page.locator('.set-lobby-today li.is-me')).toContainText(`${goals}골`);
  await page.goto('/#/preview/games');
  await expect(page.locator('.home-tile', { hasText: '자유투' })).toContainText(/(다음|내일) \d{1,2}시/);
});

test('an official set on the server is recorded once at the end, even across a lost response and a reload', async ({ page }) => {
  // The set itself lasts 30 seconds.
  test.setTimeout(90_000);
  await page.setExtraHTTPHeaders({ 'CF-Connecting-IP': '192.0.2.72' });
  await page.setViewportSize({ width: 390, height: 844 });
  const login = await page.request.post('/api/auth/login', {
    headers: { Origin: 'http://localhost:8788', 'CF-Connecting-IP': '192.0.2.72' },
    data: { username: 'siwon', password: 'e2e-only-password-2026' },
  });
  expect(login.status()).toBe(200);
  await page.goto('/#/play/freethrow');
  const finishes: string[] = [];
  page.on('request', request => { if (request.url().includes('/api/freethrow/finish')) finishes.push(request.url()); });
  // The start commits but both the response and its automatic retry are lost. Reloading
  // must offer just that start again, under its original account and slot.
  const starts: string[] = [];
  await page.route('**/api/freethrow/sets', async route => {
    starts.push(route.request().postDataJSON().requestId);
    if (starts.length > 2) return route.continue();
    const response = await route.fetch();
    expect(response.status()).toBe(200);
    return route.abort();
  });
  await page.getByRole('button', { name: '세트 시작하기' }).click();
  await expect(page.getByRole('button', { name: '시작한 게임 열기' })).toBeEnabled();
  expect(starts).toEqual([starts[0], starts[0]]);
  await page.reload();
  await page.getByRole('button', { name: '시작한 게임 열기' }).click();
  await expect(page.getByRole('region', { name: '자유투 공식 도전' })).toBeVisible();
  expect(starts).toEqual([starts[0], starts[0], starts[0]]);
  // Gentle throws fall short: the record changes, the shared fixture balances do not.
  // Nothing is sent while the set is being thrown.
  await page.route('**/api/freethrow/finish', route => route.abort());
  // 1.3 falls short with margin above the too-slow cutoff even on a busy machine.
  const { thrown } = await throwSet(page, () => 1.3);
  const result = page.locator('.play-result-dialog');
  await expect(result).toContainText('0골 성공!');
  await expect(result).toContainText('기록을 보내지 못했어요', { timeout: 6000 });
  expect(finishes).toHaveLength(1);
  let state = await (await page.request.get('/api/freethrow')).json();
  expect(state.current).toMatchObject({ completed: false });
  expect(state.current.shots).toHaveLength(0);
  await page.unroute('**/api/freethrow/finish');
  // A reload re-sends the finished set before anything else.
  await page.reload();
  await expect(page.locator('.set-lobby-card')).toContainText('0골 성공!', { timeout: 8000 });
  state = await (await page.request.get('/api/freethrow')).json();
  expect(state.current).toMatchObject({ completed: true, made: 0 });
  expect(state.current.shots.map((shot: { kind: string }) => shot.kind)).toEqual(Array(thrown).fill('short'));
  await page.goto('/#/games');
  await expect(page.locator('.home-tile', { hasText: '자유투' })).toContainText(/(다음|내일) \d{1,2}시/);
});

test('leaving an official set midway asks first and ends it unfinished', async ({ page }) => {
  await page.route('**/api/**', route => route.abort());
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/preview/play/freethrow');
  await page.getByRole('button', { name: '세트 시작하기' }).click();
  await flick(page, 1.3);
  await expect(court(page)).toHaveAttribute('data-decided', '1', { timeout: 6000 });
  await idle(page);
  // The 30 seconds are running.
  await expect(page.locator('.freethrow-clock-time')).not.toHaveText('30초');
  await page.getByRole('button', { name: '나가기' }).click();
  await expect(page.locator('.play-quit-dialog')).toContainText('미완료로 끝나요');
  await page.getByRole('button', { name: '계속 던지기' }).click();
  await expect(page.locator('.play-shell')).toBeVisible();
  await page.getByRole('button', { name: '나가기' }).click();
  await page.getByRole('button', { name: '그만두기' }).click();
  await expect(page.locator('.play-shell')).toHaveCount(0);
  await expect(page.locator('.set-lobby-card')).toContainText('미완료로 끝났어요');
  await expect(page.getByRole('button', { name: '세트 시작하기' })).toHaveCount(0);
});
