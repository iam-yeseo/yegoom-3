import { expect, test, type Page } from '@playwright/test';
import { initial, type Layout } from '../../src/myroom/layout';
import { releaseClock, ServerClock, startClockServers, type ClockServers } from './clock-servers';
import { workerStartupTimeout } from './fixture-timeouts';
import { savedRoom, signIn } from './room-account';

// The day the trial of 마이룸 ends. Two Workers serve one local database: the app as it is now, and the
// same app with `ROOM_RULES.lab` turned off. Nothing of the kind can be switched on in production.
const PORT = 8866, NOW = '2026-10-30T00:00:00Z', INSTANTS = [NOW, NOW], base = `http://localhost:${PORT}`;
let servers: ClockServers;
test.beforeAll(async ({}, info) => {
  info.setTimeout(2 * workerStartupTimeout + 30_000);
  servers = await startClockServers('myroom-launch', PORT, INSTANTS, 'myroom', { 1: { E2E_ROOM_RELEASED: '1' } });
});
test.afterAll(() => servers?.stop());
const phone = { baseURL: base, serviceWorkers: 'block', viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' } as const;
test.use(phone);

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const stage = (page: Page) => page.locator('[data-room-stage]');
const who = (page: Page) => page.locator('[data-piece=girl] img').first();

test('the trial ends: rooms, photos and links begin anew, and everything that was played stays', async ({ page, browser }) => {
  test.setTimeout(90_000);
  const other = await browser.newContext(phone), siwon = await other.newPage();
  const clocks = [await ServerClock.attach(page, servers, INSTANTS), await ServerClock.attach(siwon, servers, INSTANTS)];
  try {
    const wide: Layout = { ...initial, size: 12, look: { ...initial.look, who: 'cat', paper: 'star' } };
    await signIn(page, base, '192.0.2.150', { room: { layout: wide, dolls: { dolls: [1, null, null, null, null, null], chosen: true }, frame: null } });
    await signIn(siwon, base, '192.0.2.151', { username: 'siwon', room: null });
    const ask = async (from: Page, id: string, path: string) =>
      from.request.get(clocks[0]!.origin + path, { headers: { 'X-Expected-User-Id': 'e2e-' + id } });
    const played = async () => Promise.all(['/api/auth/me', '/api/claw/collection', '/api/catchmind/gallery?mine=1'].map(async path => {
      const answer = await ask(page, 'min', path);
      if (!answer.ok()) return answer.status();
      // How many dolls are on show belongs to the room, and not to what was played.
      const { shown: _, ...body } = await answer.json();
      return body;
    }));
    const shown = async () => (await (await ask(page, 'min', '/api/claw/collection')).json()).shown;
    await page.goto('/#/myroom');
    await expect(stage(page)).toHaveAttribute('data-size', '12');
    // The first visit of the day settles what the fixtures left open (rounds, prizes). After that it stands still.
    let before = await played();
    await expect(async () => { const last = before; before = await played(); expect(before).toEqual(last); }).toPass({ timeout: 10_000 });
    expect(before.every(answer => typeof answer === 'object')).toBe(true);

    await button(page, '캐치마인드 액자 보기').press('Enter');
    await button(page, '내 사진').tap();
    await page.getByLabel('액자에 걸 사진').setInputFiles('tests/fixtures/photo-square.jpg');
    await button(page, '방에서 보기').tap();
    await button(page, '액자에 걸기').tap();
    await expect(page.locator('.mr-notice')).toContainText('걸었어요');
    const photo = (await savedRoom(page, base))!.room.frame!, old = (await (await ask(page, 'min', '/api/myroom')).json()).roomId as string;
    expect((await ask(siwon, 'siwon', '/api/myroom/photos/' + photo)).status()).toBe(200);
    await siwon.goto('/#/myroom/visit/' + old);
    await expect(stage(siwon)).toHaveAttribute('data-size', '12');

    expect(await shown()).toEqual({ 1: 1 });

    // The release. The app in the browser is the same one: which room there is, only the server says.
    for (const clock of clocks) await clock.moveTo(1);
    await page.reload();
    await expect(button(page, '꾸미기')).toBeVisible();
    await expect(stage(page)).toHaveAttribute('data-size', '8');
    await expect(who(page)).toHaveAttribute('src', /\/girl-s/);
    await expect(page.locator('.mr-lab')).toContainText('골드로 방을 넓히고 꾸며요.');
    await expect(page.locator('.mr-lab')).not.toContainText(/실험실|무료|초기화/);
    expect(await played()).toEqual(before);
    expect(await shown()).toEqual({});

    // The address, the photo and the room of the trial lead nowhere any more.
    expect((await ask(siwon, 'siwon', '/api/myroom/photos/' + photo)).status()).toBe(404);
    await siwon.reload();
    await expect(button(siwon, '다른 방 구경하기')).toBeVisible();
    await expect(stage(siwon)).toHaveCount(0);

    // It is another room, so they are told once more who can see it.
    await expect(page.getByRole('dialog', { name: '이제 서로의 방을 구경할 수 있어요' })).toContainText('저장한 방은 다른 플레이어가 구경할 수 있어요.');
    await button(page, '알겠어요').tap();

    // What is decorated from now on is there the next time, and is what the others see.
    await button(page, '꾸미기').tap();
    await button(page, '캐릭터').tap();
    await page.getByRole('button', { name: '개구리 우비' }).tap();
    await button(page, '고르기 닫기').tap();
    await button(page, '완료').tap();
    await expect(button(page, '꾸미기')).toBeVisible();
    await page.reload();
    await expect(button(page, '꾸미기')).toBeVisible();
    await expect(who(page)).toHaveAttribute('src', /\/frog-s/);
    await expect(stage(page)).toHaveAttribute('data-size', '8');
    await button(siwon, '다른 방 구경하기').tap();
    await siwon.getByRole('button', { name: /민트/ }).tap();
    await expect(stage(siwon)).toHaveAttribute('data-size', '8');
    await expect(who(siwon)).toHaveAttribute('src', /\/frog-s/);
    expect(await played()).toEqual(before);
  } finally {
    await Promise.all([releaseClock(page), releaseClock(siwon)]);
    await other.close();
  }
});
