import { expect, test, type Page } from '@playwright/test';
import type { OlympicsState } from '../../shared/olympics/types';
import { ServerClock, releaseClock, startClockServers, type ClockServers } from './clock-servers';

test.use({ serviceWorkers: 'block' });
const SPORTS = ['archery', 'bowling', 'shooting', 'golf', 'sprint', 'freethrow', 'curling', 'penalty'] as const;
const go = (page: Page, path: string) => page.evaluate(to => { location.hash = to; }, path);
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const wide = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
/** Points are in the stage's own 360 × 560. */
async function gesture(page: Page, points: readonly (readonly [number, number])[], hold = 0) {
  const box = (await page.locator('.play-frame canvas').boundingBox())!, at = ([x, y]: readonly [number, number]) => [box.x + x / 360 * box.width, box.y + y / 560 * box.height] as const;
  await page.mouse.move(...at(points[0]!)); await page.mouse.down();
  for (const point of points.slice(1)) await page.mouse.move(...at(point), { steps: 4 });
  if (hold) await page.waitForTimeout(hold);
  await page.mouse.up();
}

/** Bowling and penalties read the speed of the final flick. Sample it at fixed
 * times, as in freethrow.spec.ts, independently of the 3D renderer's frame rate. */
async function flick(page: Page, points: [number, number][]) {
  await page.locator('.play-frame canvas').evaluate((canvas, path) => {
    const box = canvas.getBoundingClientRect(), start = performance.now();
    path.forEach(([x, y], i) => {
      const type = i === 0 ? 'pointerdown' : i === path.length - 1 ? 'pointerup' : 'pointermove';
      const event = new PointerEvent(type, {
        clientX: box.left + x / 360 * box.width, clientY: box.top + y / 560 * box.height,
        pointerId: 7, isPrimary: true, bubbles: true, button: 0, buttons: type === 'pointerup' ? 0 : 1,
      });
      Object.defineProperty(event, 'timeStamp', { value: start + i * 40 });
      canvas.dispatchEvent(event);
    });
  }, points);
}

test.describe('the week in the preview', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('**/api/**', route => route.abort());
    await page.emulateMedia({ reducedMotion: 'reduce' });
  });

  test('home leads to the event, and each part of the week has its own first screen', async ({ page }) => {
    await page.goto('/#/preview');
    const card = page.locator('.olympics-card');
    await expect(card).toContainText('제1회 예굼 올림픽');
    await card.click();
    await expect(page).toHaveURL(/#\/preview\/olympics$/);
    const hero = page.locator('.olympic-hero'), scene = (label: string) => page.locator('.olympic-scenes').getByRole('button', { name: label, exact: true }).click();
    await scene('시작 전');
    await expect(hero).toContainText('1월 4일');
    // Nothing of a sport opens before the event, whatever address is typed.
    await expect(page.locator('.olympic-sports .home-tile')).toHaveCount(8);
    await expect(page.locator('.olympic-sports button')).toHaveCount(0);
    await go(page, '/preview/olympics/golf');
    await expect(hero).toContainText('1월 4일');
    await expect(button(page, '연습하기')).toHaveCount(0);
    await go(page, '/preview/olympics');
    await scene('경기 중');
    await expect(hero).toContainText('종목 남았어요');
    await scene('다 마친 뒤');
    await expect(hero).toContainText('22시에 시상해요');
    await scene('22시 시상');
    await button(page, '오늘 시상 보기').click();
    await expect(page.locator('.olympic-result')).toHaveCount(8);
    await page.locator('.olympic-result').first().click();
    await expect(page.getByRole('region', { name: '시상대' })).toBeVisible();
    await page.goBack(); await page.goBack();
    await scene('끝난 뒤');
    await expect(hero).toContainText('우승했어요');
    await button(page, '최종 시상 다시 보기').click();
    await expect(page).toHaveURL(/olympics\/final$/);
  });

  for (const [width, height] of [[320, 568], [390, 844], [1024, 640], [1440, 900]] as const) test(`every sport fits a ${width}x${height} screen without scrolling`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height });
    await page.goto('/#/preview/olympics');
    await expect(page.locator('.olympic-hero')).toBeVisible();
    expect(await wide(page)).toBeLessThanOrEqual(0);
    for (const sport of SPORTS) {
      await go(page, `/preview/olympics/${sport}`);
      await expect(page.locator('.set-lobby-card')).toBeVisible();
      expect(await wide(page), sport).toBeLessThanOrEqual(0);
      await button(page, /^연습(하기)?$/).click();
      const frame = page.locator('.play-frame canvas');
      await expect(frame).toBeVisible();
      await page.waitForTimeout(200);
      const box = (await frame.boundingBox())!;
      expect(box.width / box.height, sport).toBeCloseTo(360 / 560, 1);
      expect(box.y + box.height, sport).toBeLessThanOrEqual(height);
      expect(box.x + box.width, sport).toBeLessThanOrEqual(width);
      if (sport === 'sprint' && width >= 1024) {
        const panel = (await page.locator('.play-top').boundingBox())!;
        const center = (rect: { x: number; width: number }) => rect.x + rect.width / 2;
        const middle = async (selector: string) => center((await page.locator(selector).first().boundingBox())!);
        for (const selector of ['.sprint-track', '.arcade-callout']) {
          expect(await middle(selector)).toBeCloseTo(center(box), 0);
        }
        for (const selector of ['.play-panel-title', '.sprint-timing .olympic-clock', '.sprint-button']) {
          expect(await middle(selector)).toBeCloseTo(center(panel), 0);
        }
        const sound = (await page.locator('.play-top-right button').boundingBox())!;
        expect(sound.x + sound.width).toBeLessThanOrEqual(panel.x + panel.width);
      }
      // Practice is left at once: there is nothing to lose.
      await button(page, '나가기').click();
      await expect(page.locator('.play-frame')).toHaveCount(0);
    }
  });

  test('wind varies during a round, switches with the round and an X10 scores ten', async ({ page }) => {
    await page.goto('/#/preview/olympics/archery');
    // This preview morning has rightward wind in round 1, then leftward in round 2.
    await button(page, '오전 경기 시작하기').click();
    const wind = page.locator('.archery-wind');
    await expect(wind).toHaveAccessibleName(/초속/);
    const initial = await wind.textContent();
    await expect(wind).not.toHaveText(initial!, { timeout: 8_000 });
    await expect(page.locator('.archery-marks')).toHaveAccessibleName(/없음/);
    // Each m/s moves the arrow by 40 mm. The target radius of 610 mm now
    // spans 66 stage pixels, and the horizontal drag follows the sight 1:1.
    const force = await wind.evaluate(node => Number.parseFloat(node.querySelector('span')!.innerText)
      * (node.querySelector('b')!.textContent === '←' ? -1 : 1));
    await gesture(page, [[180, 265], [180 + force * 40 * 66 / 610, 401]]);
    await expect(page.locator('.archery-marks i').first()).toHaveText('X10');
    await expect(page.locator('.archery-round strong')).toHaveText('1');
    await expect(page.locator('.olympic-stats')).toContainText('10점');
    const ready = page.locator('.is-archery[data-state="ready"]');
    for (let shot = 2; shot <= 3; shot++) {
      await expect(ready).toBeVisible();
      await gesture(page, [[180, 265], [180, 401]]);
      await expect(page.locator('.archery-marks i[data-hit]')).toHaveCount(shot);
    }
    await expect(page.locator('.olympic-stats')).toContainText('1/5');
    await expect(wind).toHaveAccessibleName(/오른쪽/);
    await expect(ready).toBeVisible();
    await expect(page.locator('.olympic-stats')).toContainText('2/5');
    await expect(wind).toHaveAccessibleName(/왼쪽/);
  });

  test('shooting keeps each full sheet visible until the next phase and resets on replay', async ({ page }) => {
    await page.clock.install();
    await page.goto('/#/preview/olympics/shooting');
    await button(page, /^연습(하기)?$/).click();
    const fire = button(page, '쏘기!'), sheet = page.locator('.shooting-shots');
    const hits = sheet.locator('li[data-state="done"], li[data-state="ten"]');
    await expect(fire).toBeVisible({ timeout: 20_000 });
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 2_000));
    for (let phase = 1; phase <= 3; phase++) {
      const label = `${phase}페이즈에서 쏜 점수`;
      await expect(sheet).toHaveAccessibleName(label);
      await expect(hits).toHaveCount(0);
      for (let shot = 1; shot <= 8; shot++) {
        await fire.dispatchEvent('pointerdown', { button: 0 });
        await expect(hits).toHaveCount(shot);
        await page.clock.fastForward(1_100);
      }
      await expect(sheet).toHaveAccessibleName(label);
      await expect(hits).toHaveCount(8);
      await page.clock.fastForward(4_300);
    }
    await expect(page.locator('.arcade-again strong')).toHaveText(/^\d+\.\d점이에요!$/);
    await button(page, '한 번 더 연습하기').click();
    await expect(sheet).toHaveAccessibleName('1페이즈에서 쏜 점수');
    await expect(hits).toHaveCount(0);
  });

  test('a false start costs nothing: the runner lines up again', async ({ page }) => {
    await page.clock.install();
    await page.goto('/#/preview/olympics/sprint');
    const start = button(page, '오전 경기 시작하기');
    await expect(start).toBeVisible();
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 5_000));
    await start.click();
    const stage = page.locator('.is-sprint');
    const cue = stage.locator('.arcade-callout .sprint-cue');
    const progress = stage.locator('.sprint-track i');
    const run = page.locator('.sprint-button');
    const expectCue = async (phase: 'ready' | 'set' | 'go') => {
      await expect(stage).toHaveAttribute('data-state', phase === 'go' ? 'running' : phase);
      await expect(cue).toBeVisible();
      await expect(cue).toHaveAttribute('data-cue', phase);
      await expect(cue).toHaveText(phase === 'go' ? 'GO!' : phase.toUpperCase());
      await expect(progress).toHaveCSS('width', '0px');
      if (phase !== 'go') await expect(run).not.toHaveText('달리기!');
    };
    // The gun is random. Step through the wait without missing the brief GO! callout.
    const advancePast = async (phase: 'ready' | 'set') => {
      for (let ms = 0; ms < 9_000 && await stage.getAttribute('data-state') === phase; ms += 100) {
        await page.clock.runFor(100);
        await expect(progress).toHaveCSS('width', '0px');
      }
    };
    await expect(run).toBeVisible();
    await page.clock.runFor(600);
    await expectCue('ready');
    await run.dispatchEvent('pointerdown', { button: 0 });
    await expect(page.locator('.olympic-dialog')).toContainText('너무 빨리 눌렀어요');
    await expect(stage).toHaveAttribute('data-state', 'false');
    await expect(progress).toHaveCSS('width', '0px');
    await button(page, '다시 준비하기').click();
    await expect(page.locator('.olympic-dialog')).toHaveCount(0);
    await expectCue('ready');
    await advancePast('ready');
    await expectCue('set');
    await advancePast('set');
    await expectCue('go');
    await expect(run).toHaveText('달리기!', { timeout: 9_000 });
    await run.dispatchEvent('pointerdown', { button: 0 });
    await page.clock.runFor(160);
    await expect(progress).not.toHaveCSS('width', '0px');
    await page.clock.resume();
    for (let taps = 0; taps < 400 && !await page.locator('.olympic-result-dialog').count(); taps++) {
      await run.dispatchEvent('pointerdown', { button: 0 }, { timeout: 1_000 }).catch(() => {});
      await page.waitForTimeout(30);
    }
    await expect(page.locator('.olympic-result-dialog')).toContainText('초');
    await expect(page.locator('.olympic-result-dialog')).toContainText('오전 기록으로 남겼어요');
  });
});

test.describe('a day on the server', () => {
  // 09:05, a minute and two minutes later, 12:10 and 22:05 on the first day, KST: a
  // record cannot come in sooner than its game takes to play.
  const INSTANTS = ['2027-01-04T00:05:00Z', '2027-01-04T00:06:00Z', '2027-01-04T00:07:00Z', '2027-01-04T03:10:00Z', '2027-01-04T13:05:00Z'] as const;
  let servers: ClockServers;
  test.beforeAll(async ({}, info) => { info.setTimeout(240_000); servers = await startClockServers('olympics', 8941, INSTANTS); });
  test.afterAll(async () => { await servers?.stop(); });
  test.afterEach(async ({ page }) => { await releaseClock(page); });

  // Both tests play the same January 4 on one database: the medals are given in the last one.
  test('a start answered after its player walked away waits for them, and home knows of a record that was not sent', async ({ page }) => {
    test.setTimeout(90_000);
    await page.setExtraHTTPHeaders({ 'CF-Connecting-IP': '192.0.2.90' });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const clock = await ServerClock.attach(page, servers, INSTANTS);
    await page.goto(`${servers.origins[0]}/`);
    await page.getByLabel('아이디', { exact: true }).fill('siwon');
    await page.getByLabel('비밀번호', { exact: true }).fill('e2e-only-password-2026');
    await button(page, '예굼방 들어가기').click();
    await expect(page.locator('.olympics-card')).toBeVisible();
    let answer = () => {};
    const held = new Promise<void>(resolve => { answer = resolve; });
    await page.route('**/api/olympics/start', async route => { await held; await route.fallback(); }, { times: 1 });
    await go(page, '/olympics/freethrow');
    await button(page, '오전 경기 시작하기').click();
    await expect(button(page, '준비 중…')).toBeDisabled();
    await go(page, '/olympics');
    await expect(page.locator('.olympic-hero')).toBeVisible();
    const started = page.waitForResponse('**/api/olympics/start');
    answer(); await started;
    await page.waitForTimeout(400);
    await expect(page.locator('.play-frame')).toHaveCount(0);
    await go(page, '/olympics/freethrow');
    await button(page, '오전 경기 시작하기').click();
    await expect(page.locator('.play-frame canvas')).toBeVisible();
    // Out before the first throw: the chance is gone and there is no record.
    await button(page, '나가기').click();
    await expect(page.locator('.olympic-dialog')).toContainText('지금 나가면 기록이 없어요');
    await page.locator('.olympic-dialog').getByRole('button', { name: '나가기' }).click();
    await expect(page.locator('.olympic-result-dialog')).toContainText('이번 경기는 기록이 없어요');
    await button(page, '확인').click();
    await expect(page.locator('.olympic-mine')).toContainText('기록 없음');

    // A kick is taken and the network is gone: the record stays here, home says so, and the event sends it.
    await go(page, '/olympics/penalty');
    await button(page, '오전 경기 시작하기').click();
    await expect(page.locator('.olympic-stage[data-state="aiming"]')).toBeVisible();
    await flick(page, [[180, 440], [180, 500], [150, 380]]);
    await expect(page.locator('.arcade-practice-stats')).toContainText('2/20', { timeout: 8_000 });
    await clock.moveTo(1);
    await page.route('**/api/olympics/finish', route => route.abort());
    await button(page, '나가기').click();
    await page.locator('.olympic-dialog').getByRole('button', { name: '나가기' }).click();
    await expect(page.locator('.olympic-result-dialog')).toContainText('기록을 보내지 못했어요');
    await button(page, '확인').click();
    await go(page, '/');
    await expect(page.locator('.olympics-card')).toContainText('아직 보내지 못한 기록이 있어요');
    await page.unroute('**/api/olympics/finish');
    await page.locator('.olympics-card').click();
    await expect.poll(async () => (await clock.get<OlympicsState>('/api/olympics')).mine.find(row => row.sport === 'penalty')?.finished).toBe(true);
    await go(page, '/');
    await expect(page.locator('.olympics-card')).toContainText('6종목');
  });

  test('one game a session is kept, bowling waits for its player, and the medals come at 22:00', async ({ page }) => {
    test.setTimeout(120_000);
    await page.setExtraHTTPHeaders({ 'CF-Connecting-IP': '192.0.2.89' });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const clock = await ServerClock.attach(page, servers, INSTANTS);
    await page.goto(`${servers.origins[0]}/`);
    await page.getByLabel('아이디', { exact: true }).fill('min');
    await page.getByLabel('비밀번호', { exact: true }).fill('e2e-only-password-2026');
    await button(page, '예굼방 들어가기').click();
    await expect(page.locator('.olympics-card')).toContainText('낮 12시까지 8종목');
    await page.locator('.olympics-card').click();
    await expect(page.locator('.olympic-hero')).toContainText('8종목 남았어요');

    // Shooting: three shots, then out. What was hit counts and the turn is used.
    await go(page, '/olympics/shooting');
    await button(page, '오전 경기 시작하기').click();
    await expect(page.locator('.play-frame canvas')).toBeVisible();
    // The 3D range is fetched when the game opens; the gun is loaded a second after every shot.
    const fire = button(page, '쏘기!'), breath = page.locator('.shooting-breath');
    for (let shot = 1; shot <= 3; shot++) {
      await expect(fire).toBeVisible({ timeout: 20_000 });
      // The breath is held once, and has to be caught before it can be held again.
      if (shot === 1) { await breath.click(); await expect(breath).toHaveText('참는 중'); }
      await fire.click();
      await expect(page.locator('.shooting-shots li[data-state="done"], .shooting-shots li[data-state="ten"]')).toHaveCount(shot);
    }
    await clock.moveTo(1);
    await button(page, '나가기').click();
    await expect(page.locator('.olympic-dialog')).toContainText('이어서 할 수 없어요');
    await page.locator('.olympic-dialog').getByRole('button', { name: '나가기' }).click();
    await expect(page.locator('.olympic-result-dialog')).toContainText('오전 기록으로 남겼어요');
    await button(page, '확인').click();
    await expect(page.locator('.olympic-mine')).toBeVisible();
    expect((await clock.get<OlympicsState>('/api/olympics')).mine.find(row => row.sport === 'shooting')?.finished).toBe(true);
    await expect(button(page, '오후 경기 대기')).toBeDisabled();
    await expect(button(page, '오전 경기 시작하기')).toHaveCount(0);

    // Bowling: one ball, out, and back in on the same game.
    await go(page, '/olympics/bowling');
    await button(page, '오전 경기 시작하기').click();
    // The 3D alley is fetched when the game opens.
    await expect(page.locator('.olympic-stage[data-state="ready"]')).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(700);
    await clock.moveTo(2);
    await flick(page, [[180, 480], [180, 440], [181, 330]]);
    await expect.poll(async () => (await clock.get<OlympicsState>('/api/olympics')).mine.find(row => row.sport === 'bowling')?.inputs.length, { timeout: 12_000 }).toBe(1);
    await button(page, '나가기').click();
    await expect(page.locator('.olympic-dialog')).toContainText('여기까지 저장했어요');
    await page.locator('.olympic-dialog').getByRole('button', { name: '나가기' }).click();
    await expect(button(page, /이어하기$/)).toBeEnabled();
    await page.reload();
    await expect(button(page, /이어하기$/)).toBeEnabled();
    await go(page, '/olympics');
    await expect(page.locator('.olympic-hero')).toContainText('7종목 남았어요');

    // Noon: all eight are open once more.
    await clock.moveTo(3);
    await page.reload();
    await expect(page.locator('.olympic-hero')).toContainText('8종목 남았어요');

    // 22:00: the only record of the day takes the gold medal.
    await clock.moveTo(4);
    await page.reload();
    await expect(page.locator('.olympic-hero')).toContainText('금메달 1개를');
    await button(page, '오늘 시상 보기').click();
    await expect(page.locator('.olympic-day-hero')).toContainText('+4점');
    await expect(page.locator('.olympic-result', { hasText: '사격' })).toContainText('내가 금메달');
    await expect(page.locator('.olympic-result', { hasText: '볼링' })).toContainText('참가한 사람이 없어요');
    await go(page, '/olympics/shooting');
    await button(page, '연습하기').click();
    await expect(page.locator('.play-frame canvas')).toBeVisible();
  });
});
