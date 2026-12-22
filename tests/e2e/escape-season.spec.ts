import { test, expect, type Page } from '@playwright/test';
import { chapterNumber, episodes, grade, grades, type EscapeState } from '../../shared/escape';
import { scenes, machineFor } from '../../shared/season';
import { move, type Device } from '../../shared/machines';
import { demos } from '../../worker/demos';
import { travel } from './escape-travel';
import { clearEarlierEpisodes } from './escape-progress';

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
async function input(page: Page, d: Device, operations: number[], touch: boolean) {
  const root = page.locator('.ws-machine');
  const tap = async (selector: string, index = 0) => {
    const el = root.locator(selector).nth(index);
    if (touch) await el.tap();
    else await el.click();
  };
  const choose = (i: number) => tap('[data-tile="' + i + '"]');
  let s = d.start;
  for (const a of operations) {
    const index = Math.floor(a / 10),
      dest = a % 10;
    switch (d.kind) {
      case 'sort':
      case 'hanoi':
      case 'pour':
        await choose(index);
        await choose(dest);
        break;
      case 'scale':
        for (let i = 0; i < dest; i++) await choose(index);
        break;
      case 'yard':
        await tap('.ws-yard button', index);
        await tap('.ws-row button', dest);
        break;
      case 'clock': {
        const hand = Math.floor(a / 12),
          n = a % 12;
        for (let i = 0; i < Math.min(n, 12 - n); i++) await tap('.ws-step button', hand * 2 + Number(n <= 6));
        break;
      }
      case 'radio':
      case 'light': {
        const k = d.kind === 'radio' && a < 9 ? 1 : 0;
        const slider = root.locator('input').nth(k);
        const left = a - s[k];
        for (let i = 0; i < Math.abs(left); i++) await slider.press(left < 0 ? 'ArrowLeft' : 'ArrowRight');
        break;
      }
      case 'pulse':
        await tap('.ws-row button', a ? 2 : 0);
        break;
      case 'pump':
        for (let i = 0; i < a; i++) await tap('.ws-hold');
        break;
      case 'mirror':
        await tap('[data-cell="' + d.values[a] + '"]');
        break;
      case 'path':
      case 'lamps':
      case 'dew':
        await tap('[data-cell="' + a + '"]');
        break;
      case 'pipe':
        await button(page, a + 1 + '번 돌리기').click();
        break;
      default:
        await tap('.ws-row button', a);
    }
    s = move(d, s, a)!;
  }
}
test.describe.configure({ mode: 'parallel' });
for (const ep of episodes)
  test('season one EP' + chapterNumber(ep) + ' plays through its devices and ending', async ({ browser }, info) => {
    test.setTimeout(155000);
    const touch = ep % 2 === 0;
    const page = await browser.newPage({
      hasTouch: touch,
      isMobile: touch,
      viewport: touch ? { width: 390, height: 844 } : { width: 1280, height: 800 },
      serviceWorkers: 'block',
    });
    page.setDefaultTimeout(9000);
    const failures: string[] = [];
    const hit = async (name: string) => {
      if (touch) await button(page, name).tap();
      else await button(page, name).click();
    };
    const api = '/api/escape/public?episode=' + ep;
    const get = async () => (await (await page.request.get(api)).json()) as EscapeState;
    const snap = async (name: string) =>
      page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' });
    page.on('pageerror', (e) => failures.push(e.message));
    page.on('response', (res) => {
      if (res.status() >= 400) failures.push(new URL(res.url()).pathname + ' ' + res.status());
    });
    try {
      await page.goto('/escape/');
      await expect(page.locator('.eg-shelf button:enabled')).toHaveCount(10);
      await expect(page.locator('.eg-locked, .eg-unlock-note')).toHaveCount(0);
      await page.getByRole('button', { name: new RegExp('^EP. ' + chapterNumber(ep) + ' ') }).click();
      await expect(page.locator('.eg-diff')).toContainText(grades[grade(ep)]);
      await hit('게임 시작');
      await hit('이야기 건너뛰기');
      await page.getByRole('textbox').fill('여행자' + ep);
      await hit('탐색 시작');
      await expect(page.locator('.eg-courier')).toBeVisible();
      await expect(page.locator('.eg-time')).toHaveText(/^\d{2}:\d{2}$/);
      const w = (await get()).run!.workshop!;
      expect(w).toBeTruthy();
      let room = 'front';
      const go = async (label: string, x: number, y: number) => {
        await travel(page, Math.min(81, Math.max(19, x)), y < 32 ? 45 : Math.min(91, y + (y < 65 ? 9 : 0)), touch);
        await hit(label);
      };
      for (const p of scenes[ep]) {
        if (room !== p.room) {
          if (room === 'back') {
            await travel(page, 50, 89, touch);
            await page.locator('.eg-spot.return').click();
            await expect(page.locator('.eg-spot.return')).toHaveCount(0);
          } else {
            const door = scenes[ep].find((a) => a.kind === 'door')!;
            await go(door.label, door.x, door.y);
            await expect(page.locator('.eg-spot.return')).toBeVisible();
          }
          room = p.room;
        }
        await go(p.label, p.x, p.y);
        if (p.kind === 'door') {
          room = 'back';
          await expect(page.locator('.eg-spot.return')).toBeVisible();
          continue;
        }
        const d = machineFor(ep, w, p);
        if (d) {
          await expect(page.locator('.ws-machine')).toBeVisible();
          if (p.kind === 'shadow') await expect(page.locator('.ws-row button .ws-mask i').first()).toBeVisible();
          await snap(p.kind);
          if (ep === 2 && p.id === 'B') {
            await hit('장치 힌트');
            for (const label of ['1단계 힌트 보기', '2단계 힌트 보기', '정답 보기'])
              await page.getByRole('button', { name: new RegExp(label) }).tap();
            await hit('정답 시범 재생');
          } else {
            await input(page, d, demos[d.kind + ep][d.v], touch);
          }
          await expect(page.locator('.ws-machine .good')).toBeEnabled();
          await hit(p.action);
        }
        if (p !== scenes[ep].at(-1)) {
          await expect(page.locator('.eg-saved')).toBeVisible();
          await hit('계속하기');
        }
      }
      await hit('탈출 기록 보기');
      await expect(page.locator('.eg-final-time')).toHaveText(/^\d{2}:\d{2}\.\d{3}$/);
      await hit('랭킹 보기');
      await expect(page.locator('.eg-ranks .mine')).toBeVisible();
      const final = await get();
      expect(final.run?.phase).toBe('done');
      expect(final.run?.hints).toBe(ep === 2 ? 3 : 0);
      expect(final.best?.rank).toBeGreaterThan(0);
      expect(failures).toEqual([]);
      expect(await page.content()).not.toMatch(/예굼|yegoom|시원|민지|예서/i);
    } catch (error) {
      await snap('error');
      throw error;
    } finally {
      await page.close();
    }
  });

test('signed-in season saves the private cast and accepts mouse drags', async ({ page, baseURL }) => {
  test.setTimeout(60000);
  const api = '/api/escape/arcade?episode=10';
  const login = await page.request.post('/api/auth/login', {
    headers: { Origin: new URL(baseURL!).origin, 'CF-Connecting-IP': '192.0.2.61' },
    data: { username: 'min', password: 'e2e-only-password-2026' },
  });
  expect(login.status()).toBe(200);
  await clearEarlierEpisodes(page, 'min', 10);
  await page.goto('/#/play/escape');
  await expect(page.locator('.eg-shelf button:enabled')).toHaveCount(10);
  await expect(page.locator('.eg-unlock-note')).toContainText('모든 에피소드가 열렸어요');
  await page.getByRole('button', { name: /^EP. 10 / }).click();
  await expect(page.locator('.eg-actions .primary-button')).toBeEnabled();
  if (await button(page, '처음부터 시작').isVisible()) {
    await button(page, '처음부터 시작').click();
    await page.locator('dialog .primary-button').click();
  } else await button(page, '게임 시작').click();
  await button(page, '이야기 건너뛰기').click();
  await expect(page.getByRole('textbox')).toHaveCount(0);
  await button(page, '탐색 시작').click();
  await travel(page, 19, 55, false);
  await button(page, '배달 원장').click();
  await expect(page.locator('.ws-note')).toContainText('시원 · 민지 · 예서');
  await expect(page.locator('.eg-saved')).toBeVisible();
  await page.reload();
  await button(page, '이어하기').click();
  const { run } = (await (await page.request.get(api)).json()) as EscapeState;
  expect(run!.workshop!.completed).toEqual(['A']);
  await travel(page, 80, 45, false);
  await button(page, '금빛 보관함').click();
  const d = machineFor(10, run!.workshop!, scenes[10][1])!;
  const tile = (i: number) => page.locator('[data-tile="' + i + '"]');
  for (const a of demos.sort10[d.v]) await tile(Math.floor(a / 10)).dragTo(tile(a % 10));
  await expect(page.locator('.ws-machine .good')).toBeEnabled();
  await button(page, '서랍 열기').click();
  await expect(page.locator('.eg-saved')).toBeVisible();
  await expect(page.getByRole('dialog')).not.toContainText(/하린|준호|다온/);
});

test('touch drag, undo, press and hold, and restore an unfinished device', async ({ browser }) => {
  test.setTimeout(60000);
  const page = await browser.newPage({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 640 } });
  const touch = await page.context().newCDPSession(page);
  const press = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) =>
    touch.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  try {
    await page.goto('/escape/');
    await page.getByRole('button', { name: /^EP. 02 / }).tap();
    await button(page, '게임 시작').tap();
    await button(page, '이야기 건너뛰기').tap();
    await page.getByRole('textbox').fill('손끝');
    await button(page, '탐색 시작').tap();
    await button(page, '관찰 일지').tap();
    await expect(page.locator('.eg-saved')).toBeVisible();
    await button(page, '닫기').tap();
    await travel(page, 19, 60, true);
    await button(page, '물뿌리개').tap();
    const held = page.locator('.ws-hold');
    await expect(held).toBeVisible();
    const rect = (await held.boundingBox())!;
    await press('touchStart', rect.x + rect.width / 2, rect.y + rect.height / 2);
    await expect(page.locator('.ws-meter .on').nth(2)).toBeVisible();
    await press('touchEnd');
    await expect(page.locator('.ws-meter .on').nth(2)).toBeVisible();
    await button(page, '닫기').tap();
    await button(page, '물뿌리개').tap();
    await expect(page.locator('.ws-meter .on').nth(2)).toBeVisible();
    await button(page, '↶ 한 수 뒤로').tap();
    await expect(page.locator('.ws-meter .on')).toHaveCount(0);
    await button(page, '닫기').tap();
    await travel(page, 81, 62, true);
    await button(page, '씨앗 상자').tap();
    const tiles = page.locator('[data-tile]');
    await expect(tiles).toHaveCount(3);
    await tiles.first().scrollIntoViewIfNeeded();
    await page.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          .filter((a) => a.effect?.getTiming().iterations === 1)
          .map((a) => a.finished.catch(() => {})),
      ),
    );
    const original = await tiles.first().getAttribute('aria-label');
    const points = await tiles.evaluateAll((nodes) =>
      nodes.map((node) => {
        const r = node.getBoundingClientRect();
        return [r.x + r.width / 2, r.y + r.height / 2];
      }),
    );
    await press('touchStart', points[0][0], points[0][1]);
    for (const [x, y] of points.slice(1)) await press('touchMove', x, y);
    await press('touchEnd');
    await expect(tiles.first()).not.toHaveAttribute('aria-label', original!);
    await button(page, '↶ 한 수 뒤로').tap();
    await expect(tiles.first()).toHaveAttribute('aria-label', original!);
  } finally {
    await page.close();
  }
});
