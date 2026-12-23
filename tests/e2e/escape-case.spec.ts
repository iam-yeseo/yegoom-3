import { expect, test, type Page } from '@playwright/test';
import type { EscapeState } from '../../shared/escape';
import { wiring } from '../../worker/case';

test.use({ serviceWorkers: 'block' });
test.setTimeout(100_000);
const api = '/api/escape/arcade';

async function login(page: Page, username: string) {
  const response = await page.request.post('/api/auth/login', {
    headers: { Origin: new URL(test.info().project.use.baseURL!).origin, 'CF-Connecting-IP': '192.0.2.62' },
    data: { username, password: 'e2e-only-password-2026' },
  });
  expect(response.status()).toBe(200);
}

for (const touch of [true, false]) test('an operator plays the new first episode to the end, ' + (touch ? 'phone' : 'desktop'), async ({ browser }) => {
  const page = await browser.newPage({ viewport: touch ? { width: 390, height: 844 } : { width: 1280, height: 800 }, hasTouch: touch, isMobile: touch, reducedMotion: 'reduce', serviceWorkers: 'block' });
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', r => { if (r.status() >= 400) errors.push(new URL(r.url()).pathname + ' ' + r.status()); });

  const talk = page.locator('.hs-talk'), next = page.locator('.hs-next');
  /** Read on until there is something to choose, or nothing left to read. */
  const read = async () => {
    for (let i = 0; i < 80 && await talk.count() && !await page.locator('.hs-choices').count(); i++) await next.click({ timeout: 2_000 }).catch(() => {});
  };
  const say = async (text: string) => { await page.locator('.hs-choices button', { hasText: text }).first().click(); await read(); };
  /** Anything on the map can be pressed from anywhere: the courier walks there first. */
  const visit = async (name: string) => { await page.locator(`.hs-mark[aria-label="${name}"]`).evaluate(e => (e as HTMLElement).click()); await expect(talk).toBeVisible({ timeout: 15_000 }); await read(); };
  const saved = async () => (await (await page.request.get(api + '?episode=101')).json() as EscapeState).run!;
  const enter = async (name: RegExp) => {
    await page.goto('/#/play/escape');
    const card = page.getByRole('button', { name: /새 시즌 1편 미리 보기/ });
    // The card's own styles must be there before the new season's files are fetched.
    expect((await card.locator('img').boundingBox())!.width).toBeLessThan(90);
    await card.click();
    await page.getByRole('button', { name }).click();
  };

  await login(page, 'admin');
  await enter(/^(빈소 들어가기|다시 도전|처음부터 시작)$/);
  const restart = page.getByRole('dialog').getByRole('button', { name: '처음부터 시작' });
  await expect(talk.or(restart)).toBeVisible();
  if (await restart.isVisible()) await restart.click();
  await expect(talk).toBeVisible(); await read();
  await expect(page.locator('.hs-view')).toBeVisible();

  await visit('현관문'); await visit('소파'); await visit('라디오'); await visit('벽시계');
  for (const who of ['시원', '민지', '예서']) { await visit(who); await say('누가 제일 먼저'); await say('그만'); }
  await visit('민지'); await say('상주가 되면'); await say('그만');
  await visit('방명록'); await say('500원 내기'); await visit('신발장');

  // Leaving halfway keeps everything found so far.
  await expect.poll(async () => (await saved()).workshop!.completed.length).toBe(9);
  await page.reload();
  await enter(/이어/);

  await visit('시원'); await page.locator('.hs-choices button', { hasText: '물건 보여' }).click();
  await page.locator('.hs-things button', { hasText: '장화 사진' }).click();
  await expect(talk).toContainText('11시 20분'); await read(); await say('그만');

  await page.locator('.hs-mark[aria-label="배전반"]').evaluate(e => (e as HTMLElement).click());
  await expect(talk).toBeVisible({ timeout: 15_000 }); await read();
  const board = page.locator('.hs-wires'), box = (await board.boundingBox())!;
  const at = (cell: number) => [box.x + (cell % 5 + .5) * box.width / 5, box.y + (Math.floor(cell / 5) + .5) * box.height / 5] as const;
  for (const wire of wiring((await saved()).workshop!.seed)) {
    await page.mouse.move(...at(wire[0]!)); await page.mouse.down();
    for (const cell of wire.slice(1)) await page.mouse.move(...at(cell), { steps: 3 });
    await page.mouse.up();
  }
  await expect(talk).toBeVisible(); await read();

  await visit('벽시계');
  const set = page.getByRole('button', { name: '이 시각으로 맞추기' });
  await set.click(); await expect(talk).toBeVisible(); await read(); // Midnight is not the answer.
  await expect(set).toBeVisible();
  for (let i = 0; i < 6; i++) await page.getByRole('button', { name: '시 앞으로' }).click();
  await set.click(); await expect(talk).toBeVisible(); await read();
  await visit('현관문');
  await visit('지하 계단');
  await expect(page.getByRole('heading', { name: '발인 거부 성공!' })).toBeVisible();

  const end = await (await page.request.get(api + '?episode=101')).json() as EscapeState;
  expect(end.run!.phase).toBe('done');
  expect(end.top).toEqual([]); // An operator never takes a place on the board.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
  await page.close();
});

test('nobody else sees or reaches the new season', async ({ page }) => {
  await login(page, 'min');
  await page.goto('/#/play/escape');
  await expect(page.locator('.eg-season-head')).toBeVisible();
  await expect(page.locator('.eg-shelf button:enabled').first()).toBeVisible();
  await expect(page.locator('.eg-actions .primary-button')).toBeEnabled();
  await expect(page.getByText('새 시즌')).toHaveCount(0);
  expect((await page.request.get(api + '?episode=101')).status()).toBe(404);
  expect((await page.request.get('/api/escape/public?episode=101')).status()).toBe(404);
});
