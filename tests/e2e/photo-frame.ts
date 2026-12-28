import { expect, type Browser, type Page } from '@playwright/test';
import { savedRoom, signIn } from './room-account';

// The frame of 마이룸 with a photo in it, for whoever it belongs to and for whoever looks at it.
export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
export const press = async (page: Page, ...names: string[]) => { for (const name of names) await button(page, name).tap(); };
export const said = (page: Page, text: string) => expect(page.locator('.mr-notice')).toContainText(text);
export const pick = (page: Page, name: string) => page.getByLabel('액자에 걸 사진').setInputFiles(`tests/fixtures/${name}`);

export async function openFrame(page: Page) {
  await expect(button(page, '꾸미기')).toBeVisible();
  await button(page, '캐치마인드 액자 보기').press('Enter');
  await expect(page.getByRole('heading', { name: '액자', exact: true })).toBeVisible();
}
export async function choose(page: Page, name: string) {
  await openFrame(page);
  await press(page, '내 사진');
  await pick(page, name);
  await press(page, '방에서 보기');
}

/** The players of one server, with `owner` as the one whose room it is. Every one who signs in comes from an address of
 * their own. A player can only send so many photos a day (`ROOM_PHOTO.perDay`), and it is the same day for a whole file. */
export function players(base: string, owner = 'min', address = 40) {
  const enter = (page: Page, username = owner, room?: null) => signIn(page, base, `192.0.2.${address++}`, { username, ...(room === null && { room }) });
  const frameOf = async (page: Page) => (await savedRoom(page, base, owner))!.room.frame;
  async function hang(page: Page, name: string) {
    await choose(page, name);
    await press(page, '액자에 걸기');
    await said(page, '사진을 걸었어요.');
    return (await frameOf(page))!;
  }
  /** Somebody else, in a browser of their own. */
  async function other(browser: Browser) {
    const context = await browser.newContext({ baseURL: base, serviceWorkers: 'block' }), page = await context.newPage();
    await enter(page, 'siwon', null);
    const get = (path: string) => page.request.get('/api' + path, { headers: { 'X-Expected-User-Id': 'e2e-siwon' } });
    return { sees: async (id: string) => (await get('/myroom/photos/' + id)).status(), close: () => context.close(),
      async frame(page: Page) {
        const { roomId } = await (await page.request.get('/api/myroom', { headers: { 'X-Expected-User-Id': 'e2e-' + owner } })).json();
        return (await (await get('/myroom/visits/' + roomId)).json()).room.picture;
      } };
  }
  /** The same player hangs a photo of their own on another device. Resolves with its id. */
  async function elsewhere(browser: Browser, name: string) {
    const context = await browser.newContext({ baseURL: base, serviceWorkers: 'block', viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await enter(page, owner, null);
    await page.goto('/#/myroom');
    await openFrame(page);
    await press(page, '내 사진');
    await pick(page, name);
    await press(page, '방에서 보기', '액자에 걸기');
    await said(page, '사진을 걸었어요.');
    const id = (await frameOf(page))!;
    await context.close();
    return id;
  }
  return { enter, frameOf, hang, other, elsewhere };
}
