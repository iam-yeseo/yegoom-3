import { test, expect, type Page } from '@playwright/test';
// For the repository's local E2E worker only. Each case has its own simulated room service.
test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' });
const key = 'yegoom:myroom:user:e2e-min';
const levels = [8, 9, 10, 11, 12].map(tiles => ({ tiles, gold: tiles === 8 ? 0 : null }));
type Room = {
  layout: {
    size: number;
    [k: string]: unknown;
  } | null;
  dolls: {
    dolls: (number | null)[];
    chosen: boolean;
  } | null;
  frame: string | null;
};
type Version = {
  revision: number;
  savedAt: string;
  room: Room;
};
const version = (revision: number, layout: Room['layout'], frame: string | null = null): Version => ({ revision, savedAt: new Date().toISOString(), room: { layout, dolls: null, frame } });

function latch() {
  let release!: () => void;
  const ready = new Promise<void>(resolve => { release = resolve; });
  return { release, ready };
}
const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
const ask = (p: Page) => p.getByRole('alertdialog', { name: '어느 방을 남길까요?' });

async function resize(p: Page, size: number) {
  for (const name of ['꾸미기', '방', '크기'])
    await btn(p, name).tap();
  await p.locator('.mr-sizes button').nth(size - 8).tap();
  await expect(p.locator('[data-room-stage]').first()).toHaveAttribute('data-size', String(size));
  await btn(p, '이 크기로 꾸미기').tap();
}

async function setup(p: Page, url: string) {
  expect(['localhost', '127.0.0.1']).toContain(new URL(url).hostname);
  const login = await p.request.post('/api/auth/login', { headers: { Origin: new URL(url).origin, 'CF-Connecting-IP': '192.0.2.241' },
    data: { username: 'min', password: 'e2e-only-password-2026' } });
  expect(login.status()).toBe(200);
  const s = { saved: null as Version | null, delay: false, started: latch(), hold: latch(), offline: false, writes: 0 };
  await p.route('**/api/myroom', async (route) => {
    const json = structuredClone({ lab: true, level: 1, levels, saved: s.saved });
    if (s.delay) {
      s.delay = false;
      s.started.release();
      await s.hold.ready;
    }
    await route.fulfill({ json });
  });
  await p.route('**/api/myroom/save', async (route) => {
    s.writes++;
    if (s.offline)
      return route.abort();
    const data = route.request().postDataJSON();
    if (data.revision !== (s.saved?.revision ?? 0))
      return route.fulfill({ status: 409, json: { error: { code: 'ROOM_CONFLICT', message: '다른 기기에서 먼저 저장한 방이 있어요.' } } });
    s.saved = { revision: data.revision + 1, savedAt: new Date().toISOString(), room: data.room };
    await route.fulfill({ json: { lab: true, level: 1, levels, saved: s.saved } });
  });
  await p.goto('/#/myroom');
  await expect(btn(p, '꾸미기')).toBeVisible();
  return s;
}

test('첫 저장에서 다른 기기의 액자와 이 기기의 배치가 함께 남는다', async ({ page: p, baseURL }) => {
  const s = await setup(p, baseURL!);
  await resize(p, 12);
  s.saved = version(1, null, 'fixture-gallery-1');
  await btn(p, '완료').tap();
  await expect(ask(p).or(btn(p, '꾸미기'))).toBeVisible();
  // If a conflict appears, record what is actually left after the player keeps the new layout.
  const conflict = await ask(p).isVisible();
  if (conflict) {
    await ask(p).locator('.mr-rooms button').last().tap();
    await btn(p, '이 방 남기기').tap();
  }
  await expect(btn(p, '꾸미기')).toBeVisible();
  expect({ conflict, size: s.saved?.room.layout?.size, frame: s.saved?.room.frame }).toEqual({ conflict: false, size: 12, frame: 'fixture-gallery-1' });
});

test('저장 전에 시작된 늦은 조회가 저장한 방을 되돌리지 않는다', async ({ page: p, baseURL }) => {
  const s = await setup(p, baseURL!);
  await resize(p, 9);
  await btn(p, '완료').tap();
  await expect(btn(p, '꾸미기')).toBeVisible();
  s.delay = true;
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await s.started.ready;
  await resize(p, 12);
  await btn(p, '완료').tap();
  await expect(btn(p, '꾸미기')).toBeVisible();
  const response = p.waitForResponse('**/api/myroom');
  s.hold.release();
  await (await response).finished();
  await p.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  const local = await p.evaluate(k => ({ rev: JSON.parse(localStorage.getItem(k + ':account')!).revision, size: JSON.parse(localStorage.getItem(k)!).size }), key);
  expect({ server: s.saved?.room.layout?.size, ...local }).toEqual({ server: 12, rev: 2, size: 12 });
});

test('방을 고르는 사이 계정이 또 바뀌면 먼저 저장한 방 선택도 다시 확인한다', async ({ page: p, baseURL }) => {
  const s = await setup(p, baseURL!);
  await resize(p, 9);
  await btn(p, '완료').tap();
  await expect(btn(p, '꾸미기')).toBeVisible();
  await resize(p, 12);
  s.saved = version(2, { ...s.saved!.room.layout!, size: 10 });
  await btn(p, '완료').tap();
  const card = ask(p).locator('.mr-rooms button').first();
  await expect(card).toContainText('10×10');
  await card.tap();
  s.saved = version(3, { ...s.saved.room.layout!, size: 11 });
  await btn(p, '이 방 남기기').tap();
  await expect(card).toContainText('11×11');
  await expect(btn(p, '이 방 남기기')).toBeDisabled();
});

test('인형 전시를 기기와 계정 모두에 저장하지 못하면 실패를 알린다', async ({ page: p, baseURL }) => {
  const s = await setup(p, baseURL!);
  await p.route('**/api/claw/collection*', r => r.fulfill({ json: { counts: { 1: 3, 5: 4 } } }));
  await btn(p, '인형 진열장 보기').press('Enter');
  await expect(p.locator('.mr-places button').first()).toHaveAttribute('aria-label', /자리, 간호사 치이카와$/);
  await p.evaluate(k => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === k)
        throw new DOMException('full', 'QuotaExceededError');
      set.call(this, name, value);
    };
  }, key + ':dolls');
  s.offline = true;
  const writes = s.writes;
  await p.locator('.mr-places button').first().tap();
  await btn(p, '비우기').tap();
  await p.keyboard.press('Escape');
  await expect.poll(() => s.writes).toBeGreaterThan(writes);
  await expect(p.locator('main.myroom')).toContainText(/다시 저장|저장하지 못|저장에 실패|저장되지 않|저장할 수 없|저장 공간이 부족/);
});

test('작년에 저장한 방의 날짜와 시간이 320px 화면 카드 안에 들어간다', async ({ page: p, baseURL }) => {
  await p.setViewportSize({ width: 320, height: 568 });
  await p.clock.setFixedTime(new Date('2027-01-03T09:18:00+09:00'));
  const s = await setup(p, baseURL!);
  await resize(p, 9);
  await btn(p, '완료').tap();
  await expect(btn(p, '꾸미기')).toBeVisible();
  await resize(p, 12);
  s.saved = version(2, { ...s.saved!.room.layout!, size: 10 });
  s.saved.savedAt = '2026-12-28T17:54:12+09:00';
  await btn(p, '완료').tap();
  const card = ask(p).locator('.mr-rooms button').first();
  await expect(card).toContainText('10×10');
  await p.evaluate(() => document.fonts.ready);
  const overflow = await card.evaluate(el => {
    const parent = el.getBoundingClientRect();
    const text = el.querySelector('small span')!.getBoundingClientRect();
    return Math.max(0, parent.left - text.left, text.right - parent.right);
  });
  expect(overflow).toBeLessThanOrEqual(1);
});
