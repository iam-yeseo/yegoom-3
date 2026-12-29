import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { ROOM_FORMAT, type RoomRecord, type SavedDolls, type SavedRoom, type VisitedRoom } from '../../shared/myroom';
import { initial, point, restore, storePiece, type Layout } from '../../shared/room-layout';
import type { ClawCollection, RoomState } from '../../shared/types';
import { startClockServers, type ClockServers } from './clock-servers';
import { buildGraded } from './doll-machine';
import { workerStartupTimeout } from './fixture-timeouts';
import { signIn } from './room-account';

// 인형 진열장, 유리 진열대 and what visitors see of them (승인한 시안 D05~D07), with the names and grades of the
// proposal. The first server is the trial, the second the game as it will be once 마이룸 is released, with a
// price that this test has brought along: neither the grades nor the price are decided.
const PORT = 8877, PRICE = 3000, NOW = '2026-10-30T00:00:00Z', base = `http://localhost:${PORT}`, live = `http://localhost:${PORT + 1}`;
let servers: ClockServers | undefined, graded: ReturnType<typeof buildGraded> | undefined;
test.beforeAll(async ({}, info) => {
  info.setTimeout(3 * workerStartupTimeout);
  graded = buildGraded();
  servers = await startClockServers('myroom-dolls', PORT, [NOW, NOW], 'doll-rooms',
    { 0: graded.env, 1: { ...graded.env, E2E_ROOM_RELEASED: '1', E2E_DOME_PRICE: String(PRICE) } });
});
test.afterAll(async () => { await servers?.stop(); graded?.remove(); });
const phone = { baseURL: base, serviceWorkers: 'block', viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' } as const;
test.use(phone);

const SIZES = [[320, 568], [390, 844], [844, 390], [1280, 800]] as const;
const LEGEND = 15, places = (...dolls: (number | null)[]) => [...dolls, ...Array<null>(6).fill(null)].slice(0, 6);
const dolls = (list: (number | null)[], dome?: number): SavedDolls => ({ dolls: list, chosen: true, ...(dome && { dome }) });
/** The case in front at the right, where nothing hides it. */
const taken = restore(initial, 'dome')!, out: Layout = { ...taken, dome: { ...taken.dome, ...point(6.5, 6.5) } };
const kept = (list: (number | null)[], dome?: number, layout: Layout = out): RoomRecord => ({ layout, dolls: dolls(list, dome), frame: null });

const button = (page: Page | Locator, name: string | RegExp) => page.getByRole('button', { name, exact: true });
const dialog = (page: Page, name?: string) => page.getByRole('dialog', { name, exact: true });
const ask = (page: Page, name: string) => page.getByRole('alertdialog', { name, exact: true });
const notice = (page: Page) => page.locator('.mr-notice');
const slots = (page: Page) => page.locator('.mr-places button');
const card = (page: Page, doll: number) => page.locator(`.mr-doll-grid [data-doll="${doll}"]`);
const glass = (page: Page) => page.locator('[data-piece=dome]');
/** What is in the glass case in the room. */
const holds = async (page: Page, doll: number | null) => {
  await expect(glass(page)).toHaveCount(1);
  if (doll) await expect(glass(page)).toHaveAttribute('data-holds', String(doll)); else await expect(glass(page)).not.toHaveAttribute('data-holds');
};
/** The dolls that stand in the cabinet in the room, whatever their places. */
const inCabinet = (page: Page) => page.locator('[data-shelf-doll]').evaluateAll(list => list.map(el => Number((el as HTMLElement).dataset.shelfDoll)).sort((a, b) => a - b));
const get = async <T>(page: Page, path: string, who = 'min', origin = base): Promise<T> => {
  const answer = await page.request.get(origin + path, { headers: { 'X-Expected-User-Id': 'e2e-' + who } });
  expect(answer.status(), path).toBe(200);
  return await answer.json() as T;
};
const saved = async (page: Page, who = 'min', origin = base): Promise<SavedRoom | null> => (await get<RoomState>(page, '/api/myroom', who, origin)).saved;
const savedDolls = async (page: Page, who = 'min', origin = base) => (await saved(page, who, origin))?.room.dolls;
/** Whether the account has the glass case in the room, and not in the cabinet. */
const stands = async (page: Page) => !((await saved(page))!.room.layout as unknown as Layout).dome.stored;
const save = (page: Page, room: RoomRecord, revision: number, { who = 'min', origin = base, lab = true } = {}) => page.request.post(origin + '/api/myroom/save',
  { headers: { Origin: origin, 'X-Expected-User-Id': 'e2e-' + who }, data: { lab, revision, format: ROOM_FORMAT, room } });
const open = async (page: Page, piece: '인형 진열장' | '유리 진열대') => { await button(page, piece + ' 보기').press('Enter'); await expect(dialog(page, piece)).toBeVisible(); };
/** Comes with a doll from the book or from the machine. */
const bring = async (page: Page, doll: number, origin = '') => { await page.goto(`${origin}/#/myroom/dolls/${doll}`); };
const saves = (page: Page) => {
  const sent: RoomRecord['dolls'][] = [];
  page.on('request', request => { if (request.url().endsWith('/api/myroom/save')) sent.push(request.postDataJSON().room.dolls); });
  return sent;
};
let address = 100;
const enter = async (page: Page, room: RoomRecord | null, username = 'min') => {
  await signIn(page, base, `198.51.100.${++address}`, { username, room });
  await expect.poll(async () => (await saved(page, username))?.room.dolls ?? null).toEqual(room?.dolls ?? null);
};

test('from the book of dolls into the first free place, and the errand is over then', async ({ page }) => {
  await enter(page, kept(places(1, 3)));
  await page.goto('/#/play/claw/dolls');
  await page.locator('.doll-cards').getByRole('button', { name: /^해달 의사/ }).tap();
  await expect(dialog(page)).toContainText('더 전시할 수 있어요');
  await button(dialog(page), '마이룸에 전시하기').tap();
  await expect(dialog(page, '어디에 전시할까요?')).toContainText('해달 의사');
  // The doll is in the hands of this visit, and not in the address that a reload or 뒤로 would open again.
  expect(new URL(page.url()).hash).toBe('#/myroom');
  await button(dialog(page), /^인형 진열장/).tap();
  await expect(card(page, LEGEND)).toHaveAttribute('aria-pressed', 'true');
  await expect(slots(page).nth(2)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.mr-doll-grid li')).toHaveCount(1);
  await button(dialog(page), '여기에 놓기').tap();
  await expect(notice(page)).toHaveText('해달 의사를 진열장에 놓았어요.');
  await expect(dialog(page)).toHaveCount(0);
  expect(await savedDolls(page)).toEqual(dolls(places(1, 3, LEGEND)));
  expect(await inCabinet(page)).toEqual([1, 3, LEGEND]);
  await page.reload();
  await expect(button(page, '꾸미기')).toBeVisible();
  expect(await inCabinet(page)).toEqual([1, 3, LEGEND]);
  await expect(dialog(page)).toHaveCount(0);
  // The book counts it as on show.
  expect((await get<ClawCollection>(page, '/api/claw/collection')).shown).toEqual({ 1: 1, 3: 1, [LEGEND]: 1 });
});

test('the glass case is placed, filled, looked at and emptied', async ({ page }) => {
  await enter(page, kept(places(1), undefined, initial));
  await bring(page, LEGEND);
  await button(dialog(page), /^유리 진열대/).tap();
  await expect(page.locator('.mr-cabinet')).toBeVisible();
  await page.locator('.mr-cabinet li button', { hasText: '유리 진열대' }).tap();
  await expect(notice(page)).toHaveText('유리 진열대를 빈자리에 꺼냈어요.');
  await holds(page, null);
  // Round as it is, nothing would be seen of a turn.
  await button(page, '회전').tap();
  await expect(notice(page)).toHaveText('유리 진열대는 돌려도 모습이 같아요.');
  await button(page, '완료').tap();
  await expect(dialog(page, '유리 진열대')).toContainText('어떤 전설 인형을 넣을까요?');
  expect(await stands(page)).toBe(true);
  expect(await savedDolls(page)).toEqual(dolls(places(1)));
  await expect(page.locator('.mr-legends button')).toHaveCount(1);
  await button(dialog(page), '전시하기').tap();
  await expect(notice(page)).toHaveText('해달 의사를 전시했어요.');
  await holds(page, LEGEND);
  expect(await savedDolls(page)).toEqual(dolls(places(1), LEGEND));

  await open(page, '유리 진열대');
  await expect(dialog(page)).toContainText('구경하는 사람에게는 그림과 이름, 등급만 보여요.');
  await button(dialog(page), '전시 해제').tap();
  await expect(notice(page)).toHaveText('전시를 해제했어요. 다시 놓을 수 있어요.');
  await holds(page, null);
  expect(await savedDolls(page)).toEqual(dolls(places(1)));
});

test('she walks up to the glass case before it opens, and is back at it when it closes', async ({ page }) => {
  await enter(page, kept(places(1), LEGEND));
  await page.goto('/#/myroom');
  await holds(page, LEGEND);
  const box = (await glass(page).boundingBox())!;
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height * .75);
  await expect(page.locator('[data-walking=true]')).toBeVisible();
  await expect(notice(page)).toHaveText('유리 진열대로 가는 중이에요.');
  await expect(dialog(page)).toHaveCount(0);
  await expect(dialog(page, '유리 진열대')).toBeVisible();
  await expect(page.locator('[data-walking=true]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await expect(button(page, '유리 진열대 보기')).toBeFocused();
});

test('the only one is moved out of the cabinet with one save, and only when that is wanted', async ({ page }) => {
  await enter(page, kept(places(1, LEGEND, 3)));
  const sent = saves(page);
  await page.goto('/#/myroom');
  await open(page, '유리 진열대');
  await expect(dialog(page)).toContainText('진열장에 있음');
  await button(dialog(page), '전시하기').tap();
  const question = ask(page, '유리 진열대로 옮길까요?');
  await expect(question).toContainText('진열장에 있는 인형을 유리 진열대로 옮길까요?');
  await expect(question).toContainText('인형은 1개라서 진열장 자리는 비게 돼요.');
  await button(question, '그대로 두기').tap();
  await expect(question).toHaveCount(0);
  expect(await inCabinet(page)).toEqual([1, 3, LEGEND]);
  await holds(page, null);
  expect(sent).toEqual([]);

  await open(page, '유리 진열대');
  await button(dialog(page), '전시하기').tap();
  await button(question, '옮기기').tap();
  await expect(notice(page)).toHaveText('해달 의사를 전시했어요.');
  // The place next to it stays as it is, and there never was a moment with two or with none.
  expect(sent).toEqual([dolls(places(1, null, 3), LEGEND)]);
  expect(await savedDolls(page)).toEqual(sent[0]);
  expect(await inCabinet(page)).toEqual([1, 3]);
});

test('a move that could not be kept is taken back whole, or sent once more', async ({ page }) => {
  await enter(page, kept(places(1, LEGEND, 3)));
  await page.goto('/#/myroom');
  await page.route('**/api/myroom/save', route => route.abort());
  const move = async () => { await open(page, '유리 진열대'); await button(dialog(page), '전시하기').tap(); await button(ask(page, '유리 진열대로 옮길까요?'), '옮기기').tap(); };
  const failed = ask(page, '진열을 저장하지 못했어요');
  await move();
  await expect(failed).toContainText('바꾼 모습은 아직 이 화면에만 보여요.');
  await expect(failed).toContainText('되돌리면 옮기기 전 자리로 돌아가요.');
  await holds(page, LEGEND);
  await button(failed, '되돌리기').tap();
  await expect(failed).toHaveCount(0);
  await holds(page, null);
  expect(await inCabinet(page)).toEqual([1, 3, LEGEND]);
  expect(await savedDolls(page)).toEqual(dolls(places(1, LEGEND, 3)));

  await move();
  await expect(failed).toBeVisible();
  await page.unroute('**/api/myroom/save');
  await button(failed, '다시 저장').tap();
  await expect(notice(page)).toHaveText('해달 의사를 전시했어요.');
  expect(await savedDolls(page)).toEqual(dolls(places(1, null, 3), LEGEND));
});

test('taking a move back holds even when the account had it, and only the answer was lost', async ({ page }) => {
  await enter(page, kept(places(1, LEGEND)));
  await page.goto('/#/myroom');
  await holds(page, null);
  // Nor can anybody say for now what the account has.
  await page.route('**/api/myroom', route => route.abort());
  await page.route('**/api/myroom/save', async route => { await route.fetch(); await route.abort(); });
  await open(page, '유리 진열대');
  await button(dialog(page), '전시하기').tap();
  await button(ask(page, '유리 진열대로 옮길까요?'), '옮기기').tap();
  const failed = ask(page, '진열을 저장하지 못했어요');
  await expect(failed).toBeVisible();
  expect(await savedDolls(page)).toEqual(dolls(places(1), LEGEND));
  await page.unroute('**/api/myroom');
  await page.unroute('**/api/myroom/save');
  await button(failed, '되돌리기').tap();
  await expect.poll(() => savedDolls(page)).toEqual(dolls(places(1, LEGEND)));
  await holds(page, null);
  expect(await inCabinet(page)).toEqual([1, LEGEND]);
});

for (const how of ['되돌리기', '뒤로']) test(`a move that was taken back (${how}) stays taken back when the room is opened again`, async ({ page }) => {
  await enter(page, kept(places(1, LEGEND)));
  await page.goto('/#/myroom');
  await holds(page, null);
  await page.route('**/api/myroom', route => route.abort());
  await page.route('**/api/myroom/save', async route => { await route.fetch().catch(() => null); await route.abort().catch(() => {}); });
  await open(page, '유리 진열대');
  await button(dialog(page), '전시하기').tap();
  await button(ask(page, '유리 진열대로 옮길까요?'), '옮기기').tap();
  const failed = ask(page, '진열을 저장하지 못했어요');
  await expect(failed).toBeVisible();
  // The account has the move, and nobody here knows. From now on nothing arrives any more.
  expect(await savedDolls(page)).toEqual(dolls(places(1), LEGEND));
  await page.unroute('**/api/myroom/save');
  await page.route('**/api/myroom/save', route => route.abort());
  if (how === '뒤로') await page.goBack(); else await button(failed, how).tap();
  await expect(failed).toHaveCount(0);
  await holds(page, null);
  expect(await inCabinet(page)).toEqual([1, LEGEND]);
  await expect(button(page, '꾸미기')).toBeVisible();
  // Also not when the app was closed in between.
  await page.goto('/#/play');
  await expect(glass(page)).toHaveCount(0);
  if (how === '뒤로') await page.reload();
  await page.unroute('**/api/myroom');
  await page.unroute('**/api/myroom/save');
  await page.goto('/#/myroom');
  await expect.poll(() => savedDolls(page)).toEqual(dolls(places(1, LEGEND)));
  await holds(page, null);
  expect(await inCabinet(page)).toEqual([1, LEGEND]);
  await expect(notice(page)).not.toContainText('다른 기기');
});

test('the case is put away and taken out again together with its doll, which still counts', async ({ page }) => {
  await enter(page, kept(places(1), LEGEND));
  await page.goto('/#/myroom');
  await button(page, '꾸미기').tap();
  await glass(page).press('Enter');
  await expect(page.locator('.mr-sheet')).toContainText('보관해도 넣어 둔 해달 의사는 그대로 있어요.');
  await button(page, '보관').tap();
  await expect(notice(page)).toHaveText('진열대와 해달 의사를 함께 넣었어요.');
  await expect(glass(page)).toHaveCount(0);
  await button(page, '실행 취소').tap();
  await holds(page, LEGEND);
  await glass(page).press('Enter');
  await button(page, '보관').tap();
  await button(page, '완료').tap();
  await expect(notice(page)).toContainText('저장했어요');
  await page.reload();
  await expect(button(page, '꾸미기')).toBeVisible();
  expect(await savedDolls(page)).toEqual(dolls(places(1), LEGEND));

  // It is not free for the cabinet in the meantime, and the window says where it is.
  await open(page, '인형 진열장');
  await expect(card(page, LEGEND)).toHaveText(/모두 전시/);
  await card(page, LEGEND).tap();
  await expect(dialog(page)).toContainText('해달 의사 1개는 유리 진열대에 있어요. 그 전시를 해제하면 여기에 놓을 수 있어요.');
  await expect(button(dialog(page), '여기에 놓기')).toBeDisabled();
  await page.keyboard.press('Escape');

  await button(page, '꾸미기').tap();
  await button(page, '가구함').tap();
  const item = page.locator('.mr-cabinet li button', { hasText: '유리 진열대' });
  await expect(item).toContainText('인형과 보관');
  await item.tap();
  await expect(dialog(page, '유리 진열대')).toContainText('해달 의사가 들어 있어요');
  await button(dialog(page), '다시 꺼내기').tap();
  await holds(page, LEGEND);
  await expect(page.locator('.mr-sheet')).toContainText('넣어 둔 해달 의사도 함께 돌아왔어요.');
  await button(page, '완료').tap();
  await expect.poll(() => stands(page)).toBe(true);
  expect(await savedDolls(page)).toEqual(dolls(places(1), LEGEND));
});

test('a doll in a case that is put away can be freed for the cabinet', async ({ page }) => {
  await enter(page, kept(places(1), LEGEND, initial));
  await page.goto('/#/myroom');
  await button(page, '꾸미기').tap();
  await button(page, '가구함').tap();
  await page.locator('.mr-cabinet li button', { hasText: '유리 진열대' }).tap();
  await button(dialog(page), '전시 해제').tap();
  await expect(page.locator('.mr-cabinet li button', { hasText: '유리 진열대' })).toContainText('보관 중');
  await page.keyboard.press('Escape');
  await button(page, '취소').tap();
  await expect.poll(() => savedDolls(page)).toEqual(dolls(places(1)));
  await bring(page, LEGEND);
  await button(dialog(page), /^인형 진열장/).tap();
  await button(dialog(page), '여기에 놓기').tap();
  await expect.poll(() => savedDolls(page)).toEqual(dolls(places(1, LEGEND)));
});

test('with the cabinet put away a doll waits until it is back, and what stood in it comes along', async ({ page }) => {
  await enter(page, kept(places(1, 3), undefined, storePiece(out, 'shelf')));
  await bring(page, 7);
  // Anything but a legendary doll has only one place to go.
  const away = ask(page, '진열장이 가구함에 있어요');
  await expect(away).toContainText('꺼내 놓으면 진열한 인형 2개도 돌아와요.');
  await button(away, '취소').tap();
  await expect(away).toHaveCount(0);
  await expect(button(page, '꾸미기')).toBeVisible();

  await bring(page, LEGEND);
  await button(dialog(page), /^인형 진열장/).tap();
  await button(away, '취소').tap();
  await expect(dialog(page, '어디에 전시할까요?')).toBeVisible();
  await button(dialog(page), /^인형 진열장/).tap();
  await button(away, '가구함 열기').tap();
  await page.locator('.mr-cabinet li button', { hasText: '인형 진열장' }).tap();
  await button(page, '완료').tap();
  await expect(dialog(page, '인형 진열장')).toBeVisible();
  await expect(card(page, LEGEND)).toHaveAttribute('aria-pressed', 'true');
  await button(dialog(page), '여기에 놓기').tap();
  await expect(notice(page)).toHaveText('해달 의사를 진열장에 놓았어요.');
  expect(await savedDolls(page)).toEqual(dolls(places(1, 3, LEGEND)));
});

test('in the cabinet dolls are picked by grade, put, moved and taken out', async ({ page }) => {
  await enter(page, kept(places(7, null, 12)));
  await page.goto('/#/myroom');
  await open(page, '인형 진열장');
  await expect(page.locator('.mr-doll-grid li')).toHaveCount(8);
  for (const [grade, count] of [['일반', 4], ['희귀', 2], ['영웅', 1], ['전설', 1], ['전체', 8]] as const) {
    await button(dialog(page), grade).tap();
    await expect(button(dialog(page), grade)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.mr-doll-grid li')).toHaveCount(count);
  }
  // What is on show and what is left are two numbers.
  await expect(card(page, 1)).toHaveAccessibleName('분홍하트 곰, 일반, 3개 중 남은 3개');
  await expect(card(page, 7)).toHaveAccessibleName('살구하트 사자, 희귀, 1개 중 모두 전시');
  await expect(slots(page).nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(button(dialog(page), '여기에 놓기')).toBeDisabled();
  await card(page, 1).tap();
  await button(dialog(page), '여기에 놓기').tap();
  await expect(card(page, 1)).toHaveText(/남은 2개/);
  await expect.poll(() => savedDolls(page)).toEqual(dolls(places(7, 1, 12)));
  // The only one changes places.
  await slots(page).nth(5).tap();
  await card(page, 7).tap();
  await expect(dialog(page)).toContainText('남은 인형이 없어서 다른 자리와 바꿔요.');
  await button(dialog(page), '여기로 옮기기').tap();
  await button(ask(page, '이 자리로 옮길까요?'), '옮기기').tap();
  await expect.poll(() => savedDolls(page)).toEqual(dolls([null, 1, 12, null, null, 7]));
  await slots(page).nth(2).tap();
  await button(dialog(page), '비우기').tap();
  await expect(dialog(page)).toContainText('저장했어요. 방문한 사람도 이 진열장을 봐요.');
  await expect.poll(() => savedDolls(page)).toEqual(dolls([null, 1, null, null, null, 7]));
});

test('no doll leaves its place in the cabinet without a question', async ({ page }) => {
  await enter(page, kept(places(7, 3, 12)));
  const sent = saves(page), cabinet = dialog(page, '인형 진열장');
  await page.goto('/#/myroom');
  await open(page, '인형 진열장');
  const choose = async (place: number, doll: number, go: string) => { await slots(page).nth(place).tap(); await card(page, doll).tap(); await button(cabinet, go).tap(); };

  // One is left, and the place is taken.
  await choose(1, 1, '여기에 놓기');
  const replace = ask(page, '이 자리의 인형을 바꿀까요?');
  await expect(replace).toContainText('노랑하트 토끼가 빠지고 분홍하트 곰이 들어가요.');
  await expect(replace.getByRole('heading')).toBeFocused();
  // Back closes the question, and neither the window behind it nor the room.
  await page.goBack();
  await expect(replace).toHaveCount(0);
  await expect(cabinet).toBeVisible();
  await expect(slots(page).nth(1)).toHaveAccessibleName('위 칸 가운데 자리, 노랑하트 토끼');
  await expect(slots(page).nth(1)).toBeFocused();
  await expect(card(page, 1)).toHaveAttribute('aria-pressed', 'true');
  await button(cabinet, '여기에 놓기').tap();
  await page.keyboard.press('Escape');
  await expect(replace).toHaveCount(0);
  await button(cabinet, '여기에 놓기').tap();
  await button(replace, '그대로 두기').tap();
  await expect(cabinet).toBeVisible();
  expect(await inCabinet(page)).toEqual([3, 7, 12]);
  expect(sent).toEqual([]);
  await button(cabinet, '여기에 놓기').tap();
  await button(replace, '바꾸기').tap();
  await expect.poll(() => savedDolls(page)).toEqual(dolls(places(7, 1, 12)));
  await expect(card(page, 3)).toHaveText(/남은 2개/);

  // None is left, and the place is free.
  await choose(4, 7, '여기로 옮기기');
  const move = ask(page, '이 자리로 옮길까요?');
  await expect(move).toContainText('살구하트 사자는 남은 인형이 없어요.');
  await expect(move).toContainText('옮기면 위 칸 왼쪽 자리는 비게 돼요.');
  await button(move, '옮기기').tap();
  await expect.poll(() => savedDolls(page)).toEqual(dolls([null, 1, 12, null, 7, null]));

  // None is left, and the place is taken: they change places.
  await choose(2, 7, '여기로 옮기기');
  const swap = ask(page, '두 인형의 자리를 바꿀까요?');
  await expect(swap).toContainText('위 칸 오른쪽의 갑옷 간호사와 자리를 바꿔요.');
  await button(swap, '바꾸기').tap();
  await expect.poll(() => savedDolls(page)).toEqual(dolls([null, 1, 7, null, 12, null]));

  // The one that somebody came here with is asked about as well.
  await page.keyboard.press('Escape');
  await bring(page, LEGEND);
  await button(dialog(page), /^인형 진열장/).tap();
  await slots(page).nth(4).tap();
  await button(cabinet, '여기에 놓기').tap();
  await expect(replace).toContainText('갑옷 간호사가 빠지고 해달 의사가 들어가요.');
  await button(replace, '바꾸기').tap();
  await expect(notice(page)).toHaveText('해달 의사를 진열장에 놓았어요.');
  await expect(dialog(page)).toHaveCount(0);
  expect(await savedDolls(page)).toEqual(dolls([null, 1, 7, null, LEGEND, null]));
});

test('a full cabinet drops its question if another device puts the only doll in the glass case', async ({ page }) => {
  const full = places(1, 2, 3, 5, 7, 8);
  await enter(page, kept(full));
  const sent = saves(page);
  await page.goto('/#/myroom');
  await open(page, '인형 진열장');
  await card(page, LEGEND).tap();
  await button(dialog(page), '여기에 놓기').tap();
  await expect(ask(page, '이 자리의 인형을 바꿀까요?')).toContainText('분홍하트 곰이 빠지고 해달 의사가 들어가요.');
  expect(sent).toEqual([]);

  expect((await save(page, kept(full, LEGEND), (await saved(page))!.revision)).status()).toBe(200);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(dialog(page, '인형 진열장')).toContainText('유리 진열대에 있어요.');
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(button(dialog(page), '여기에 놓기')).toBeDisabled();
  expect(await inCabinet(page)).toEqual(full);
  expect(sent).toEqual([]);
});

test('what was taken out of the cabinet is back with one touch', async ({ page }) => {
  await enter(page, kept(places(7, 3, 12)));
  await page.goto('/#/myroom');
  await open(page, '인형 진열장');
  const cabinet = dialog(page), undo = button(cabinet, '되돌리기');
  await slots(page).nth(2).tap();
  await button(cabinet, '비우기').tap();
  await expect(cabinet).toContainText('갑옷 간호사를 뺐어요.');
  await expect(button(cabinet, '비우기')).toHaveCount(0);
  await expect.poll(() => savedDolls(page)).toEqual(dolls(places(7, 3)));
  await undo.tap();
  await expect(slots(page).nth(2)).toHaveAccessibleName('위 칸 오른쪽 자리, 갑옷 간호사');
  await expect(cabinet).toContainText('전 자리로 되돌렸어요.');
  await expect(undo).toHaveCount(0);
  await expect.poll(() => savedDolls(page)).toEqual(dolls(places(7, 3, 12)));
  // It belongs to that place, and to what was done last.
  await button(cabinet, '비우기').tap();
  await slots(page).nth(0).tap();
  await expect(undo).toHaveCount(0);
  await slots(page).nth(2).tap();
  await expect(undo).toBeVisible();
  await card(page, 1).tap();
  await button(cabinet, '여기에 놓기').tap();
  await expect(undo).toHaveCount(0);
  await expect.poll(() => savedDolls(page)).toEqual(dolls(places(7, 3, 1)));
});

test('a cabinet that could not be kept goes back to what the account has, or is sent once more', async ({ page }) => {
  await enter(page, kept(places(7, 3)));
  await page.goto('/#/myroom');
  await page.route('**/api/myroom/save', route => route.abort());
  await open(page, '인형 진열장');
  const cabinet = dialog(page), trouble = cabinet.getByRole('alert').filter({ hasText: '아직 저장하지 못했어요' });
  const change = async () => {
    await slots(page).nth(3).tap();
    await card(page, LEGEND).tap();
    await button(cabinet, '여기에 놓기').tap();
    await slots(page).nth(0).tap();
    await button(cabinet, '비우기').tap();
  };
  await change();
  await expect(button(trouble, '다시 저장')).toBeVisible();
  await fits(page, 'cabinet that is not kept');
  await expect(button(cabinet, '되돌리기')).toHaveCount(1);
  // Both changes go back, not the last one alone.
  await button(trouble, '되돌리기').tap();
  await expect(trouble).toHaveCount(0);
  await expect(slots(page).nth(0)).toHaveAccessibleName('위 칸 왼쪽 자리, 살구하트 사자');
  await expect(slots(page).nth(3)).toHaveAccessibleName('아래 칸 왼쪽 자리, 비어 있음');
  expect(await inCabinet(page)).toEqual([3, 7]);
  expect(await savedDolls(page)).toEqual(dolls(places(7, 3)));

  await change();
  await expect(trouble).toBeVisible();
  await page.unroute('**/api/myroom/save');
  await button(trouble, '다시 저장').tap();
  await expect(cabinet).toContainText('저장했어요. 방문한 사람도 이 진열장을 봐요.');
  expect(await savedDolls(page)).toEqual(dolls([null, 3, null, LEGEND, null, null]));
});

test('a doll that the chosen grade does not show is not put anywhere', async ({ page }) => {
  await enter(page, kept(places(7)));
  await page.goto('/#/myroom');
  await open(page, '인형 진열장');
  const put = button(dialog(page), '여기에 놓기');
  await card(page, 1).tap();
  await expect(put).toBeEnabled();
  await button(dialog(page), '일반').tap();
  await expect(card(page, 1)).toHaveAttribute('aria-pressed', 'true');
  await expect(put).toBeEnabled();
  await button(dialog(page), '전설').tap();
  await expect(put).toBeDisabled();
  await button(dialog(page), '전체').tap();
  await expect(card(page, 1)).toHaveAttribute('aria-pressed', 'false');
  await expect(put).toBeDisabled();
});

test('two of a legendary doll stand in both places, one in each', async ({ page }) => {
  await enter(page, kept(places(14, 5)), 'siwon');
  await bring(page, LEGEND);
  await expect(dialog(page)).toContainText('전시할 수 있어요 2개');
  await expect(dialog(page)).toContainText('진열대 한 곳당 1개까지 전시할 수 있어요.');
  await button(dialog(page), /^유리 진열대/).tap();
  await button(dialog(page), '전시하기').tap();
  await expect(notice(page)).toHaveText('해달 의사를 전시했어요. 1개 남았어요.');
  await open(page, '유리 진열대');
  await expect(dialog(page)).toContainText('진열대 한 곳당 1개예요. 1개 남았어요.');
  await page.keyboard.press('Escape');
  await bring(page, LEGEND);
  await expect(dialog(page)).toContainText('지금 여기에 전시하고 있어요.');
  await button(dialog(page), /^인형 진열장/).tap();
  await button(dialog(page), '여기에 놓기').tap();
  await expect(notice(page)).toHaveText('해달 의사 2개를 모두 전시했어요.');
  expect(await savedDolls(page, 'siwon')).toEqual(dolls(places(14, 5, LEGEND), LEGEND));
  await open(page, '유리 진열대');
  await expect(dialog(page)).toContainText('다른 1개는 진열장에 있어요.');
});

test('without a legendary doll the case stays empty, and says where they come from', async ({ page }) => {
  await enter(page, kept(places(1, 5)), 'yeseo');
  await page.goto('/#/myroom');
  await open(page, '유리 진열대');
  await expect(dialog(page)).toContainText('아직 전설 인형이 없어요');
  await expect(page.locator('.mr-legends')).toHaveCount(0);
  expect(await savedDolls(page, 'yeseo')).toEqual(dolls(places(1, 5)));
  await button(dialog(page), '도감 보기').tap();
  await expect(page).toHaveURL(/#\/play\/claw\/dolls$/);
  await expect(page.locator('.doll-cards')).toBeVisible();
  // One that nobody has caught yet is brought by nothing but a made-up address.
  await bring(page, LEGEND);
  await expect(notice(page)).toHaveText('아직 뽑지 않은 인형이에요.');
  await expect(dialog(page)).toHaveCount(0);
});

test('two devices that both take the last one never show two of it', async ({ page, browser }) => {
  await enter(page, kept(places(1)));
  await page.goto('/#/myroom');
  await open(page, '유리 진열대');
  // Meanwhile the other device has put it into the cabinet.
  expect((await save(page, kept(places(1, null, null, LEGEND)), (await saved(page))!.revision)).status()).toBe(200);
  await button(dialog(page), '전시하기').tap();
  await expect(notice(page)).toHaveText('다른 기기에서 꾸민 방을 불러왔어요.');
  await holds(page, null);
  expect(await inCabinet(page)).toEqual([1, LEGEND]);
  expect(await savedDolls(page)).toEqual(dolls(places(1, null, null, LEGEND)));
  // Nor does the Worker take it from anything that asks for it directly.
  const { revision } = (await saved(page))!, twice = await save(page, kept(places(1, LEGEND), LEGEND), revision);
  expect([twice.status(), (await twice.json()).error.code]).toEqual([409, 'ROOM_DOLLS']);
  expect((await saved(page))!.revision).toBe(revision);
  expect(browser.isConnected()).toBe(true);
});

test('of two rooms the player chooses one, with the glass case of each', async ({ page }) => {
  await enter(page, kept(places(1, 3)));
  await page.goto('/#/myroom');
  await button(page, '꾸미기').tap();
  await glass(page).press('Enter');
  await button(page, '보관').tap();
  expect((await save(page, kept(places(1, 3, 7, 8, 5), LEGEND, storePiece(out, 'sofa')), (await saved(page))!.revision)).status()).toBe(200);
  await button(page, '완료').tap();
  const choice = page.getByRole('dialog').or(page.getByRole('alertdialog'));
  await expect(choice).toContainText('진열장 인형 2개');
  await expect(choice).toContainText('진열장 인형 5개');
  await expect(choice).toContainText('해달 의사');
  // Every line of it can be read to its end.
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => choice.locator('.mr-differ p > span:not(.sr-only)').evaluateAll(lines => lines.filter(line => line.scrollWidth > line.clientWidth).map(line => line.textContent)), { message: `${width}×${height}` }).toEqual([]);
  }
});

test('visitors see the case and the cabinet, one doll at a time, and nothing of the collection', async ({ page, browser }) => {
  await enter(page, kept(places(1, null, 12), LEGEND));
  const context = await browser.newContext(phone), guest = await context.newPage();
  try {
    await signIn(guest, base, '198.51.100.90', { username: 'siwon', room: null });
    const { roomId } = await get<RoomState>(page, '/api/myroom'), sent = saves(guest);
    const seen = await get<{ room: VisitedRoom }>(guest, '/api/myroom/visits/' + roomId, 'siwon');
    expect(Object.keys(seen.room).sort()).toEqual(['dolls', 'dome', 'layout', 'name', 'picture', 'roomId']);
    expect(seen.room.dome).toBe(LEGEND);
    await guest.goto('/#/myroom/visit/' + roomId);
    await button(guest, '진열한 인형 보기').tap();
    const list = dialog(guest, '진열한 인형');
    await expect(list.locator('.mr-cased')).toContainText('해달 의사');
    await expect(list.locator('.mr-places button')).toHaveCount(2);
    await expect(list.locator('.mr-places [role=img]')).toHaveCount(4);
    await list.locator('.mr-places button').nth(1).tap();
    await expect(dialog(guest, '민트의 인형 진열장')).toContainText('갑옷 간호사');
    await expect(dialog(guest)).toContainText('영웅');
    await button(dialog(guest), '다른 인형 보기').tap();
    await list.locator('.mr-cased').tap();
    await expect(dialog(guest, '민트의 유리 진열대')).toContainText('해달 의사');
    await expect(dialog(guest)).not.toContainText(/\d+개|전시 해제|G/);
    await button(dialog(guest), '방으로 돌아가기').tap();
    await expect(dialog(guest)).toHaveCount(0);

    // Emptied, it still stands there. Put away, neither it nor what is in it can be found.
    await save(page, kept(places(1)), (await saved(page))!.revision);
    await guest.reload();
    await button(guest, '유리 진열대 보기').press('Enter');
    await expect(notice(guest)).toHaveText('아직 비어 있는 진열대예요.');
    await save(page, kept(places(1), LEGEND, initial), (await saved(page))!.revision);
    await guest.reload();
    await expect(button(guest, '인형 진열장 보기')).toBeVisible();
    await expect(glass(guest)).toHaveCount(0);
    // A random roomId or a coordinate can also contain the digits of a doll's id.
    const hidden = await get<{ room: VisitedRoom }>(guest, '/api/myroom/visits/' + roomId, 'siwon');
    expect(Object.keys(hidden.room).sort()).toEqual(Object.keys(seen.room).sort());
    expect(hidden.room.layout).not.toHaveProperty('dome');
    expect(hidden.room.dome).toBeNull();
    expect(hidden.room.dolls).toEqual(places(1));
    expect(sent).toEqual([]);
  } finally { await context.close(); }
});

/** Everything in the window can be reached, is large enough for a finger, and says itself in one line. */
async function fits(page: Page, what: string) {
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    const window = page.locator('dialog[open]').last(), label = `${what} ${width}×${height}`;
    await expect(async () => {
      const box = (await window.boundingBox())!;
      expect(box.x, label).toBeGreaterThanOrEqual(0); expect(box.y, label).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, label).toBeLessThanOrEqual(width + .5); expect(box.y + box.height, label).toBeLessThanOrEqual(height + .5);
      expect(await window.evaluate(dialog => [...dialog.querySelectorAll<HTMLElement>('button')].flatMap(button => {
        const { width, height, left, right, bottom } = button.getBoundingClientRect(), frame = dialog.getBoundingClientRect(), name = button.innerText || button.ariaLabel;
        const list = button.closest('.mr-doll-grid, .mr-legends');
        return [Math.min(width, height) < 43.5 && `small: ${name}`, (left < frame.left || right > frame.right) && `out: ${name}`,
          !list && bottom > frame.bottom && `below: ${name}`, button.matches('.mr-button') && button.scrollHeight > button.clientHeight + 1 && `cut: ${name}`,
          button.matches('.mr-button') && document.createRange && (() => { const range = document.createRange(); range.selectNodeContents(button); return new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size > 1; })() && `two lines: ${name}`]
          .filter(Boolean);
      })), label).toEqual([]);
    }).toPass({ timeout: 5000 });
  }
  await page.setViewportSize({ width: 390, height: 844 });
}
test('every window fits four sizes of screen', async ({ page }) => {
  test.setTimeout(60_000);
  await enter(page, kept(places(1, LEGEND)));
  await bring(page, LEGEND);
  await expect(dialog(page, '어디에 전시할까요?')).toContainText('모두 전시하고 있어요');
  await fits(page, 'where');
  await button(dialog(page), /^유리 진열대/).tap();
  await fits(page, 'move');
  await button(ask(page, '유리 진열대로 옮길까요?'), '그대로 두기').tap();
  await open(page, '인형 진열장');
  await fits(page, 'cabinet');
  await button(dialog(page), '영웅').tap();
  await fits(page, 'cabinet, one grade');
  await button(dialog(page), '전체').tap();
  await slots(page).nth(0).tap();
  await card(page, LEGEND).tap();
  await button(dialog(page), '여기로 옮기기').tap();
  await expect(ask(page, '두 인형의 자리를 바꿀까요?')).toBeVisible();
  await fits(page, 'cabinet, a question');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await open(page, '유리 진열대');
  await fits(page, 'choose');
  await button(dialog(page), '전시하기').tap();
  await button(ask(page, '유리 진열대로 옮길까요?'), '옮기기').tap();
  await open(page, '유리 진열대');
  await fits(page, 'inside');
});

test.describe('once 마이룸 is released', () => {
  const start = async (page: Page, context: BrowserContext, username: string) => {
    await context.addInitScript(who => localStorage.setItem(`yegoom:myroom:open:user:e2e-${who}:opened`, '1'), username);
    const answer = await page.request.post(live + '/api/auth/login', { headers: { Origin: live, 'CF-Connecting-IP': `198.51.100.${++address}` }, data: { username, password: 'e2e-only-password-2026' } });
    expect(answer.status()).toBe(200);
  };
  const gold = async (page: Page, who: string) => (await get<{ user: { gold: number } }>(page, '/api/auth/me', who, live)).user.gold;
  const past = async (page: Page) => { const told = button(page, '알겠어요'); await told.or(dialog(page, '어디에 전시할까요?')).first().waitFor(); if (await told.count()) await told.tap(); };

  test('the case is bought once, though it is pressed twice and the answer gets lost', async ({ page, context }) => {
    await start(page, context, 'min');
    await bring(page, LEGEND, live);
    await past(page);
    const choice = button(dialog(page, '어디에 전시할까요?'), /^유리 진열대/);
    await expect(choice).toContainText('3,000G에 살 수 있어요.');
    const before = await gold(page, 'min'), orders: { requestId: string; gold: number }[] = [];
    await fits(page, 'where, with a price');
    await choice.tap();
    const offer = ask(page, '유리 진열대를 살까요?');
    await expect(offer).toContainText(`내 골드${before.toLocaleString('ko-KR')}G`);
    await expect(offer).toContainText(`사고 나면${(before - PRICE).toLocaleString('ko-KR')}G`);
    await fits(page, 'offer');
    // Nothing is bought by looking at it.
    await button(offer, '취소').tap();
    await expect(dialog(page, '어디에 전시할까요?')).toBeVisible();
    expect(await gold(page, 'min')).toBe(before);
    await choice.tap();

    let lost = true;
    await page.route('**/api/myroom/dome', async route => {
      orders.push(route.request().postDataJSON());
      const answer = await route.fetch();
      if (lost) await route.abort(); else await route.fulfill({ response: answer });
    });
    await page.route('**/api/myroom', route => lost ? route.abort() : route.continue());
    await button(offer, '구매하기').dblclick();
    const unsure = ask(page, '샀는지 확인하지 못했어요');
    await expect(unsure).toContainText('골드는 두 번 나가지 않으니 결과를 다시 확인해 주세요.');
    await fits(page, 'unsure');
    expect(orders).toHaveLength(1);
    expect(orders[0]!.gold).toBe(PRICE);
    lost = false;
    await button(unsure, '결과 확인').tap();
    const bought = ask(page, '유리 진열대를 샀어요!');
    await expect(bought).toContainText('지금 방에 놓고 해달 의사를 전시해 볼까요?');
    await fits(page, 'bought');
    expect(await gold(page, 'min')).toBe(before - PRICE);
    await expect(page.locator('.mr-top')).toContainText((before - PRICE).toLocaleString('ko-KR'));

    await button(bought, '방에 놓기').tap();
    await holds(page, null);
    await button(page, '완료').tap();
    await button(dialog(page, '유리 진열대'), '전시하기').tap();
    await expect(notice(page)).toHaveText('해달 의사를 전시했어요.');
    expect(await savedDolls(page, 'min', live)).toMatchObject({ dome: LEGEND });
    expect(orders).toHaveLength(1);
    // It stays bought: put away, it waits in the cabinet without a price.
    await page.reload();
    await holds(page, LEGEND);
    expect(await gold(page, 'min')).toBe(before - PRICE);
  });

  test('with too little gold the doll can still go into the cabinet', async ({ page, context }) => {
    await start(page, context, 'siwon');
    await bring(page, LEGEND, live);
    await past(page);
    const before = await gold(page, 'siwon');
    expect(before).toBeLessThan(PRICE);
    await button(dialog(page), /^유리 진열대/).tap();
    const short = ask(page, '골드가 조금 모자라요');
    await expect(short).toContainText(`더 필요해요${(PRICE - before).toLocaleString('ko-KR')}G`);
    await fits(page, 'short');
    await button(short, '진열장에 놓기').tap();
    await button(dialog(page, '인형 진열장'), '여기에 놓기').tap();
    await expect(notice(page)).toContainText('해달 의사');
    expect((await savedDolls(page, 'siwon', live))!.dolls).toContain(LEGEND);
    expect(await gold(page, 'siwon')).toBe(before);
  });

  test('one that another device has bought meanwhile is not paid for twice', async ({ page, context }) => {
    await start(page, context, 'yeseo');
    await page.goto(live + '/#/myroom');
    await expect(button(page, '꾸미기').or(button(page, '알겠어요')).first()).toBeVisible();
    if (await button(page, '알겠어요').count()) await button(page, '알겠어요').tap();
    await button(page, '꾸미기').tap();
    await button(page, '가구함').tap();
    const item = page.locator('.mr-cabinet li button', { hasText: '유리 진열대' });
    await expect(item).toContainText('3,000G');
    await item.tap();
    const offer = ask(page, '유리 진열대를 살까요?'), before = await gold(page, 'yeseo');
    await expect(offer).toBeVisible();
    const other = await page.request.post(live + '/api/myroom/dome', { headers: { Origin: live, 'X-Expected-User-Id': 'e2e-yeseo' }, data: { requestId: crypto.randomUUID(), gold: PRICE } });
    expect(other.status()).toBe(200);
    await button(offer, '구매하기').tap();
    const had = ask(page, '이미 가지고 있어요');
    await expect(had).toContainText('골드는 한 번만 나갔고, 진열대는 가구함에 있어요.');
    expect(await gold(page, 'yeseo')).toBe(before - PRICE);
    await button(had, '가구함 열기').tap();
    await expect(item).toContainText('보관 중');
    await item.tap();
    await holds(page, null);
    await button(page, '완료').tap();
    await expect(dialog(page, '유리 진열대')).toContainText('아직 전설 인형이 없어요');
  });
});
