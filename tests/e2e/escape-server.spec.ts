import { expect, test } from '@playwright/test';
import { HINT_MS } from '../../shared/escape';
import { advance, arcadeApi, button, escape, guestApi, investigate, login, prologue, read, say, sign, state, talk, visit } from './escape-steps';

test.use({ serviceWorkers: 'block' });
test.setTimeout(100_000);
const path = '/#/play/escape';
const cast = ['시원', '민지', '예서'] as const, guestCast = ['하린', '준호', '다온'] as const;

test('a member logs in, plays on two devices, takes a place on the board and earns no gold', async ({ page, browser }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect((await page.request.get(arcadeApi)).status()).toBe(401);
  await page.setExtraHTTPHeaders({ 'CF-Connecting-IP': '192.0.2.61' });
  await page.goto(path);
  await page.locator('input[name=username]').fill('siwon');
  await page.locator('input[name=password]').fill('e2e-only-password-2026');
  await button(page, '예굼방 들어가기').click();
  await expect(page.locator('.eg .game-toolbar h1')).toHaveText('예굼방탈출');
  await expect(page).toHaveURL(/#\/play\/escape$/);
  const gold = async () => (await (await page.request.get('/api/bootstrap')).json()).user.gold;
  const before = await gold();
  // The retired season's last choice is still remembered on this device.
  await page.evaluate(() => localStorage.setItem('escape.last.e2e-siwon', '10'));
  await page.goto('/#/games');
  const tile = page.locator('.home-tile', { hasText: '방탈출' });
  await expect(tile).toHaveCount(1);
  await expect(tile).toContainText('10편 공개');
  await tile.click();
  await expect(page.locator('.eg-season-head')).toContainText('모루 씨, 사망하셨습니다');
  await expect(page.locator('.eg-shelf button')).toHaveCount(10);
  await expect(page.locator('.eg-shelf button').first()).toHaveAttribute('aria-label', /^EP.01 고인 오셨어요\?/);
  await expect(page.locator('.eg-shelf .eg-empty')).toHaveCount(0);
  await expect(page.locator('.eg-shelf button').last()).toHaveAttribute('aria-label', /^EP.10 발인/);

  await expect(page.locator('.pc-header')).toBeVisible();
  const cover = (await page.locator('.eg-ticket').boundingBox())!;
  expect((await page.locator('.eg-actions').boundingBox())!.x).toBeGreaterThan(cover.x + cover.width);
  await button(page, '빈소 들어가기').click();
  await expect(page.getByRole('textbox')).toHaveCount(0); // The account's own name is used.
  await prologue(page);
  await expect(page.locator('.pc-header')).toBeHidden();
  const room = (await page.locator('.hs-view').boundingBox())!;
  expect((await page.locator('.hs-controls').boundingBox())!.x).toBeGreaterThan(room.x + room.width);
  await investigate(page, cast);
  await expect.poll(async () => (await state(page, arcadeApi)).run!.known.length).toBe(9);

  const laptop = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
  const errors: string[] = [];
  laptop.on('pageerror', e => errors.push(e.message));
  laptop.on('response', r => { if (r.status() >= 400) errors.push(new URL(r.url()).pathname + ' ' + r.status()); });
  await login(laptop, 'siwon');
  await laptop.goto(path);
  await expect(laptop.locator('.eg-shelf small')).toHaveText('진행 중');
  await button(laptop, '이어하기').click();
  await escape(laptop, '시원', (await state(laptop, arcadeApi)).run!.seed);
  await laptop.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await button(laptop, '기록 복사').click();
  await expect(laptop.getByRole('status')).toHaveText('기록을 복사했어요.');
  expect(await laptop.evaluate(() => navigator.clipboard.readText())).toMatch(/^예굼방탈출 · 고인 오셨어요\? \| \d\d:\d\d\.\d{3} \| 힌트 0회$/);
  await button(laptop, '랭킹 보기').click();
  await expect(laptop.getByRole('dialog').locator('.mine')).toContainText('siwon');
  await button(laptop, '닫기').click();
  await expect(laptop.locator('.eg-finale')).toContainText('안치실에서는 조용히');
  await button(laptop, '첫 화면으로').click();
  await expect(laptop.locator('.eg-shelf small')).toHaveText('완료');
  await expect(laptop.getByRole('button', { name: /^시간 랭킹/ })).toContainText('내 최고');
  expect((await state(laptop, arcadeApi)).best!.rank).toBeGreaterThan(0);

  // The first device still shows the game that has ended elsewhere: it says so, and recovers.
  await visit(page, '시원'); await say(page, '물건 보여'); await page.locator('.hs-things button', { hasText: '장화 사진' }).click();
  await page.getByRole('alert').getByRole('button', { name: '다시 불러오기' }).click();
  await expect(page.getByRole('heading', { name: '발인 거부 성공!' })).toBeVisible();
  await button(page, '첫 화면으로').click();
  await button(page, '아케이드로 돌아가기').click();
  expect(await gold()).toBe(before);
  expect(errors).toEqual([]);
  await laptop.close();
});

test('a guest signs the book, pays once per hint, resumes, finishes on a phone and never meets the private names', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce', serviceWorkers: 'block' });
  const errors: string[] = [], paths = new Set<string>();
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', r => { if (r.status() >= 400) errors.push(new URL(r.url()).pathname + ' ' + r.status()); });
  page.on('request', req => { const url = new URL(req.url()); if (url.pathname.startsWith('/api/')) paths.add(url.pathname + url.search); });
  const clean = async () => expect(await page.content()).not.toMatch(/예굼|yegoom|시원|민지|예서/i);
  await page.goto('/escape');
  await expect(page).toHaveTitle('방탈출 · 모루 씨, 사망하셨습니다');
  await expect(page.locator('.eg .game-toolbar h1')).toHaveText('방탈출');
  await expect(page.getByRole('region', { name: '방탈출', exact: true })).toBeVisible();
  await expect(button(page, '아케이드로 돌아가기')).toHaveCount(0);
  await clean();

  await button(page, '빈소 들어가기').tap();
  const start = button(page, '시작하기');
  await expect(start).toBeDisabled();
  await page.getByRole('textbox').fill('달밤 손님!');
  await expect(start).toBeDisabled();
  await page.getByRole('textbox').fill('달밤손님');
  await start.tap();
  await prologue(page);
  await button(page, '힌트').tap();
  await page.getByRole('button', { name: /친구들에게 물어보기/ }).tap();
  await expect(page.locator('.hs-tip')).toHaveCount(1);
  await button(page, '닫기').tap(); await button(page, '힌트').tap();
  await expect(page.locator('.hs-tip')).toHaveCount(1);
  await button(page, '닫기').tap();
  await investigate(page, guestCast);
  await button(page, '가방').tap(); await page.getByRole('tab', { name: '수첩' }).tap();
  await expect(page.getByRole('dialog')).toContainText('하린');
  await clean();
  await button(page, '닫기').tap();
  await expect.poll(async () => (await state(page, guestApi)).run!.known.length).toBe(9);
  await page.reload();
  await button(page, '이어하기').tap();
  await expect(page.locator('.eg-courier')).toBeVisible();
  await escape(page, '하린', (await state(page, guestApi)).run!.seed);
  await clean();
  const final = await state(page, guestApi);
  expect(final.top.filter(row => row.mine)).toEqual([{ mine: true, name: '달밤손님', ms: final.run!.played + HINT_MS, hints: 1 }]);
  expect(final.names).toEqual(guestCast);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

  // Playing again keeps the name and goes straight to the prologue.
  await button(page, '다시 도전').tap();
  await prologue(page);
  const again = await state(page, guestApi);
  expect(again.run).toMatchObject({ name: '달밤손님', hints: 0, known: [], finished: null });
  expect(again.best).toEqual(final.best);
  // Starting over from the front page asks first.
  await button(page, '설정 및 나가기').tap();
  await button(page, '첫 화면으로').tap();
  await button(page, '처음부터 시작').tap();
  await expect(page.getByRole('dialog')).toContainText('최고 기록은 그대로');
  await page.getByRole('dialog').getByRole('button', { name: '처음부터 시작' }).tap();
  await prologue(page);
  expect((await state(page, guestApi)).run!.id).not.toBe(again.run!.id);
  expect([...paths]).toEqual([guestApi]);
  expect(errors).toEqual([]);
  await page.close();
});

test('an operator can try the episode out, but takes no place on the board', async ({ page }) => {
  await login(page, 'admin');
  await advance(page, arcadeApi, 'chase', undefined, 'e2e-admin');
  await page.goto(path);
  await button(page, '이어하기').click();
  await expect(page.locator('.hs-person.goi')).toBeVisible();
  await visit(page, '지하 계단');
  await expect(page.getByRole('heading', { name: '발인 거부 성공!' })).toBeVisible();
  await button(page, '랭킹 보기').click();
  await expect(page.getByRole('dialog')).toContainText('운영자의 기록은 랭킹에 올라가지 않아요.');
  await expect(page.getByRole('dialog').locator('.mine')).toHaveCount(0);
  expect(await state(page, arcadeApi)).toMatchObject({ ranked: false, best: null, run: { finished: expect.any(Number) } });
});

test('members and guests have separate boards, and a tab from the retired season is told to reload', async ({ page }) => {
  await login(page, 'yeseo');
  await advance(page, arcadeApi, 'end', undefined, 'e2e-yeseo');
  await state(page, guestApi);
  await advance(page, guestApi, 'end', '같은기기');
  expect((await state(page, arcadeApi)).top.filter(r => r.mine).map(r => r.name)).toEqual(['yeseo']);
  expect((await state(page, guestApi)).top.filter(r => r.mine).map(r => r.name)).toEqual(['같은기기']);
  expect((await state(page, guestApi)).top.some(r => r.name === 'yeseo')).toBe(false);
  for (const old of ['/api/escape/public', '/api/escape/arcade', '/api/escape/public?episode=3']) {
    const response = await page.request.get(old);
    expect(response.status(), old).toBe(410);
    expect((await response.json()).error.message).toContain('새로고침');
  }
  await page.goto('/escape/');
  await expect(button(page, '다시 도전')).toBeEnabled();
  await page.getByRole('button', { name: /^시간 랭킹/ }).click();
  await expect(page.getByRole('dialog').locator('.mine')).toContainText('같은기기');
  await expect(talk(page)).toHaveCount(0);
  await read(page);
});
