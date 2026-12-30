import { expect, test, type Locator, type Page } from '@playwright/test';
import { signIn } from './room-account';

test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, hasTouch: true });

const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).tap();
const girl = (page: Page) => page.locator('[data-piece=girl] img').first();
const surface = (page: Page, part: 'floor' | 'walls') => page.locator(`.mr-room[src*="/${part}-"]`);
const stage = (page: Page) => page.locator('[data-room-stage]');

async function box(locator: Locator) {
  const rect = await locator.boundingBox();
  if (!rect) throw new Error(`Missing room element: ${locator}`);
  return rect;
}
async function preview(page: Page) {
  await page.route('**/api/**', route => route.abort());
  await page.goto('/#/preview/myroom');
  await expect(page.getByRole('button', { name: '꾸미기', exact: true })).toBeVisible();
}
const login = signIn;
async function enter(page: Page) {
  await page.goto('/#/myroom');
  await expect(page.getByRole('button', { name: '꾸미기', exact: true })).toBeVisible();
}

test('eight characters to choose from, and the chosen one is still there after a reload', async ({ page }) => {
  await preview(page);
  await expect(girl(page)).toHaveAttribute('src', /\/girl-s(@2x)?\.webp/);
  await press(page, '꾸미기');
  await press(page, '캐릭터');
  const panel = page.getByRole('region', { name: '캐릭터 고르기' });
  await expect(panel.locator('[data-who]')).toHaveCount(8);
  await expect(panel.getByRole('button', { name: '별핀 앞치마' })).toHaveAttribute('aria-pressed', 'true');
  await panel.getByRole('button', { name: '개구리 우비' }).tap();
  await expect(girl(page)).toHaveAttribute('src', /\/frog-s/);
  await press(page, '실행 취소');
  await expect(girl(page)).toHaveAttribute('src', /\/girl-s/);
  await press(page, '다시 실행');
  await expect(girl(page)).toHaveAttribute('src', /\/frog-s/);
  await press(page, '고르기 닫기');
  await press(page, '완료');
  await page.reload();
  await expect(girl(page)).toHaveAttribute('src', /\/frog-s/);
  // And it walks as itself.
  const at = await box(stage(page));
  await page.touchscreen.tap(at.x + .72 * at.width, at.y + .72 * at.height);
  await expect(page.locator('[data-walking=true] img').first()).toHaveAttribute('src', /\/frog-(se|e|ne)/);
});

test('wallpaper and floor change at once, and 취소 brings the old ones back', async ({ page }) => {
  await preview(page);
  await press(page, '꾸미기');
  await press(page, '방');
  const panel = page.getByRole('region', { name: '방 꾸미기' });
  await expect(panel.locator('[data-paper]')).toHaveCount(12);
  await panel.getByRole('button', { name: '별밤' }).tap();
  await expect(surface(page, 'walls')).toHaveAttribute('src', /walls-star-8/);
  await press(page, '바닥');
  await expect(panel.locator('[data-floor]')).toHaveCount(12);
  await panel.getByRole('button', { name: '잔디' }).tap();
  await expect(surface(page, 'floor')).toHaveAttribute('src', /floor-lawn-8/);
  await expect(stage(page).getByRole('img', { name: '별밤 벽지와 잔디 바닥이 있는 내 방' })).toHaveCount(1);
  // The phone's back button closes only the panel.
  await page.goBack();
  await expect(panel).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '꾸미기' })).toBeVisible();
  await press(page, '취소');
  await press(page, '되돌리기');
  await expect(surface(page, 'walls')).toHaveAttribute('src', /walls-cream-8/);
  await expect(surface(page, 'floor')).toHaveAttribute('src', /floor-wood-8/);
});

test('two things pressed before the first has arrived are both put on, as one step', async ({ page }) => {
  await preview(page);
  let arrive = () => {};
  const held = new Promise<void>(resolve => { arrive = resolve; });
  await page.route('**/myroom/walls-star-8*', async route => { await held; await route.continue(); });
  await press(page, '꾸미기');
  await press(page, '방');
  await page.locator('[data-paper=star]').tap();
  await expect(page.locator('[data-paper=star]')).toHaveAttribute('aria-pressed', 'true');
  await press(page, '바닥');
  await page.locator('[data-floor=choco]').tap();
  await expect(surface(page, 'walls')).toHaveAttribute('src', /walls-cream-8/);
  arrive();
  await expect(surface(page, 'walls')).toHaveAttribute('src', /walls-star-8/);
  await expect(surface(page, 'floor')).toHaveAttribute('src', /floor-choco-8/);
  await press(page, '실행 취소');
  await expect(surface(page, 'floor')).toHaveAttribute('src', /floor-wood-8/);
  await expect(page.getByRole('button', { name: '실행 취소' })).toBeDisabled();
});

test('a wallpaper that cannot be fetched says so and changes nothing', async ({ page }) => {
  await preview(page);
  await page.route('**/myroom/walls-sky-8*', route => route.abort());
  await press(page, '꾸미기');
  await press(page, '방');
  await page.locator('[data-paper=sky]').tap();
  await expect(page.getByRole('status')).toContainText('그림을 불러오지 못했어요. 다시 눌러 주세요.');
  await expect(surface(page, 'walls')).toHaveAttribute('src', /walls-cream-8/);
  await expect(page.locator('[data-paper=cream]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: '실행 취소' })).toBeDisabled();
  await page.unroute('**/myroom/walls-sky-8*');
  await page.locator('[data-paper=sky]').tap();
  await expect(surface(page, 'walls')).toHaveAttribute('src', /walls-sky-8/);
});

test('the preview shows all five sizes, and the largest one can be walked to its far corner', async ({ page }) => {
  await preview(page);
  await press(page, '꾸미기');
  await press(page, '방');
  await press(page, '크기');
  const sizes = page.locator('.mr-sizes button');
  await expect(sizes).toHaveCount(5);
  const small = await box(stage(page)), sofa = await box(page.locator('img[data-piece=sofa]'));
  await sizes.nth(4).tap();
  await expect(stage(page)).toHaveAttribute('data-size', '12');
  await expect(surface(page, 'floor')).toHaveAttribute('src', /floor-wood-12/);
  // The furniture becomes smaller on the screen together with the tiles it stands on.
  await page.waitForTimeout(400);
  const large = await box(stage(page)), after = await box(page.locator('img[data-piece=sofa]'));
  expect(large.width / small.width).toBeCloseTo(1254 / 1842, 2);
  expect(after.width / sofa.width).toBeCloseTo(large.width / small.width, 2);
  await press(page, '고르기 닫기');
  await press(page, '완료');
  await page.waitForTimeout(400);
  const room = await box(stage(page));
  await page.touchscreen.tap(room.x + 625 / 1254 * room.width, room.y + (484 + 85 * 11) / 1254 * room.height);
  await expect(page.locator('[data-walking=true]')).toBeVisible();
  await expect(page.locator('[data-walking=true]')).toHaveCount(0);
  const y = await page.locator('[data-shadow=girl]').evaluate(el => Number((el as HTMLElement).dataset.y));
  expect(Math.abs(y - (484 + 85 * 11))).toBeLessThan(5);
});

test('lab players can save all five sizes for free, but cannot purchase one', async ({ page, baseURL }) => {
  await login(page, baseURL!, '192.0.2.141');
  const charges: string[] = [];
  page.on('request', req => { if (req.url().endsWith('/api/myroom/expand')) charges.push(req.method()); });
  const read = page.waitForResponse('**/api/myroom');
  await enter(page);
  expect(await (await read).json()).toMatchObject({ lab: true, level: 1, levels: [{ tiles: 8 }, { tiles: 9, gold: null }, { tiles: 10 }, { tiles: 11 }, { tiles: 12, gold: null }] });
  await press(page, '꾸미기');
  await press(page, '방');
  await press(page, '크기');
  await expect(page.locator('.mr-sizes li')).toHaveCount(5);
  const sizes = page.locator('.mr-sizes button');
  await expect(sizes).toHaveCount(5);
  await expect(page.locator('.mr-sizes [data-now=true]')).toContainText('1단계');
  for (let i = 1; i <= 4; i++) {
    await sizes.nth(i).tap();
    await expect(stage(page)).toHaveAttribute('data-size', String(i + 8));
  }
  await press(page, '이 크기로 꾸미기');
  await press(page, '완료');
  const note = page.locator('.mr-lab');
  await expect(note).toContainText('실험실');
  await expect(note).toContainText('무료');
  await expect(note).toContainText('저장한 방은 다른 플레이어도 구경할 수 있어요.');
  await expect(note).toContainText('정식 출시 때 꾸민 방과 전시 사진은 초기화돼요.');
  const key = 'yegoom:myroom:user:e2e-min';
  await page.evaluate(key => {
    // This spot also fits in the smallest room. Only the change of room should reset it.
    localStorage.setItem(key + ':girl', JSON.stringify({ x: 744, y: 910, turn: 0 }));
    localStorage.setItem(key + ':dolls', JSON.stringify({ chosen: true, dolls: [null, 3, null, null, null, null] }));
    localStorage.setItem(key + ':frame', 'trial-round');
  }, key);
  await page.route('**/api/catchmind/gallery*', route => route.fulfill({ json: { nextBefore: null,
    rounds: [{ id: 'trial-round', answer: '토끼', image: '/myroom/sketch-1.svg' }] } }));
  // The Worker keeps only what this player really has. Here it is about what this browser keeps.
  await page.route('**/api/myroom/save', route => {
    const { lab, revision, room } = route.request().postDataJSON();
    return route.fulfill({ json: { lab, level: 1, levels: [], saved: { revision: revision + 1, savedAt: '2026-12-27T00:00:00.000Z', room } } });
  });
  await page.reload();
  await expect(note).toBeVisible();
  const feet = page.locator('[data-shadow=girl]');
  await expect(feet).toHaveAttribute('data-x', '744');
  await expect(page.locator('[data-shelf-doll="3"]')).toHaveCount(1);
  await expect(page.locator('.mr-picture')).toHaveAttribute('aria-label', '액자에 걸린 그림 토끼');
  await expect(stage(page)).toHaveAttribute('data-size', '12');
  await press(page, '꾸미기');
  await press(page, '방');
  await press(page, '크기');
  await sizes.first().tap();
  await expect(stage(page)).toHaveAttribute('data-size', '8');
  await press(page, '고르기 닫기');
  await press(page, '취소');
  await press(page, '되돌리기');
  await expect(stage(page)).toHaveAttribute('data-size', '12');
  expect(charges).toEqual([]);
  const headers = { Origin: new URL(baseURL!).origin, 'X-Expected-User-Id': 'e2e-min' };
  const refused = await page.request.post('/api/myroom/expand', { headers, data: { level: 2, gold: 0 } });
  expect(refused.status()).toBe(409);
  expect(await refused.json()).toMatchObject({ error: { code: 'ROOM_NOT_READY' } });
  await expect(stage(page)).toHaveAttribute('data-size', '12');
  // Release must not treat a trial as a purchase, even on this same browser and account.
  await page.route('**/api/myroom', route => route.fulfill({ json: { lab: false, level: 1,
    levels: [8, 9, 10, 11, 12].map((tiles, i) => ({ tiles, gold: i === 0 ? 0 : null })) } }));
  await page.unroute('**/api/myroom/save');
  await page.route('**/api/myroom/save', route => {
    const { lab, revision, room } = route.request().postDataJSON();
    expect(lab).toBe(false);
    return route.fulfill({ json: { lab, level: 1, levels: [], saved: { revision: revision + 1, savedAt: '2026-12-27T00:00:00.000Z', room } } });
  });
  await page.reload();
  await expect(page.locator('.myroom')).toHaveAttribute('data-lab', 'false');
  // Nothing is said of a trial any more, only of what the gold is for.
  await expect(note).toHaveText('골드로 방을 넓히고 꾸며요.저장한 방은 다른 플레이어도 구경할 수 있어요.');
  await expect(stage(page)).toHaveAttribute('data-size', '8');
  await expect(page.getByRole('button', { name: '꾸미기', exact: true })).toBeVisible();
  await expect(page.locator('[data-shelf-doll], .mr-picture')).toHaveCount(0);
  await expect(feet).toHaveAttribute('data-x', '620');
  await expect(feet).toHaveAttribute('data-y', '910');
  // The reset only isolates the old choices. The original records stay intact.
  expect(await page.evaluate(key => localStorage.getItem(key + ':frame'), key)).toBe('trial-round');
  await press(page, '꾸미기');
  await press(page, '방');
  await press(page, '크기');
  await expect(sizes).toHaveCount(0);
  await expect(page.locator('.mr-sizes li')).toHaveCount(5);
  await expect(page.locator('.mr-sizes [data-now=true]')).toContainText('1단계');
  await expect(page.getByText('방 넓히기는 준비 중이에요. 열리면 한 단계씩 넓힐 수 있어요.')).toBeVisible();
  await expect(page.getByRole('button', { name: '방 넓히기 · 준비 중' })).toBeDisabled();
  await press(page, '고르기 닫기');
  await press(page, '완료');
  const live = 'yegoom:myroom:live:user:e2e-min';
  await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? 'null')?.size, live)).toBe(8);
  await expect(page.getByRole('button', { name: '꾸미기', exact: true })).toBeVisible();
  await page.keyboard.down('ArrowRight');
  await expect(page.locator('[data-walking=true]')).toBeVisible();
  await page.keyboard.up('ArrowRight');
  await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key + ':girl') ?? 'null')?.x, live)).toBeGreaterThan(620);
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key + ':girl')!).x, key)).toBe(744);
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key + ':dolls')!).dolls, key)).toEqual([null, 3, null, null, null, null]);
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).size, key)).toBe(12);
});

test('once a level has a price, it is asked about, paid once, and the furniture stays where it was', async ({ page, baseURL }) => {
  await login(page, baseURL!, '192.0.2.144');
  // The prices are not decided yet, so the server's answers are made up here.
  const levels = [8, 9, 10, 11, 12].map((tiles, i) => ({ tiles, gold: [0, 1500, 4000, null, null][i]! }));
  const asked: unknown[] = [];
  let level = 1;
  await page.route('**/api/myroom', route => route.fulfill({ json: { lab: false, level, levels } }));
  await page.route('**/api/myroom/expand', async route => {
    asked.push(route.request().postDataJSON());
    if (asked.length === 1) return route.fulfill({ status: 409, json: { error: { code: 'NOT_ENOUGH_GOLD', message: '골드가 모자라요.' } } });
    level = 2;
    return route.fulfill({ json: { lab: false, level, levels } });
  });
  await enter(page);
  await press(page, '꾸미기');
  // Where the sofa stands is given in the artwork's own measure, whatever the size of the room.
  const spot = async () => {
    const sofa = await box(page.locator('img[data-piece=sofa]')), room = await box(stage(page));
    return { width: sofa.width, x: (sofa.x - room.x) / room.width, y: (sofa.y - room.y) / room.height };
  };
  const before = await spot();
  await press(page, '방');
  await press(page, '크기');
  await press(page, '방 넓히기 · 1,500골드');
  const ask = page.getByRole('alertdialog', { name: '방을 넓힐까요?' });
  await expect(ask).toContainText('9×9칸으로 넓어져요.');
  await expect(ask).toContainText('1,500골드를 써요. 되돌릴 수 없어요.');
  await ask.getByRole('button', { name: '그만두기' }).tap();
  expect(asked).toEqual([]);
  await press(page, '방 넓히기 · 1,500골드');
  await ask.getByRole('button', { name: '넓히기' }).tap();
  await expect(page.locator('.mr-notice')).toContainText('골드가 모자라요.');
  await expect(stage(page)).toHaveAttribute('data-size', '8');
  await press(page, '방 넓히기 · 1,500골드');
  await ask.getByRole('button', { name: '넓히기' }).tap();
  await expect(stage(page)).toHaveAttribute('data-size', '9');
  expect(asked).toEqual([{ level: 2, gold: 1500 }, { level: 2, gold: 1500 }]);
  await expect(page.getByRole('button', { name: '방 넓히기 · 4,000골드' })).toBeEnabled();
  await page.waitForTimeout(400);
  const after = await spot();
  expect(after.x).toBeCloseTo(before.x, 2);
  expect(after.y).toBeCloseTo(before.y, 2);
  expect(after.width / before.width).toBeCloseTo(1254 / 1401, 2);
  await press(page, '고르기 닫기');
  // Nothing about the furniture has changed, so leaving asks nothing, and the size stays.
  await press(page, '취소');
  await expect(page.getByRole('heading', { name: '내 방', exact: true })).toBeVisible();
  await expect(stage(page)).toHaveAttribute('data-size', '9');
  await page.reload();
  await expect(stage(page)).toHaveAttribute('data-size', '9');
});

test('new furniture waits in the cabinet, and the player sits on the pudding sofa', async ({ page }) => {
  await preview(page);
  await press(page, '꾸미기');
  const pieces = page.locator('[data-room-stage] [data-piece]'), cabinet = page.getByRole('dialog', { name: '가구함' });
  await expect(pieces).toHaveCount(18);
  await press(page, '가구함');
  await expect(cabinet).toContainText('물건 54개');
  await press(page, '보관 중');
  await expect(cabinet.locator('.mr-items li')).toHaveCount(37);
  for (const [name, count] of [['별 가랜드', 19], ['잼병 조명', 20], ['푸딩 소파', 21]] as const) {
    if (await cabinet.count() === 0) await press(page, '가구함');
    await cabinet.getByRole('button', { name }).tap();
    await expect(pieces).toHaveCount(count);
  }
  await press(page, '완료');
  await page.getByRole('button', { name: '푸딩 소파에 앉기' }).press('Enter');
  await expect(page.locator('[data-pose=seated]')).toHaveAttribute('data-seat', 'pudding');
  await page.reload();
  await expect(page.locator('[data-pose=seated]')).toHaveAttribute('data-seat', 'pudding');
  await expect(pieces).toHaveCount(21);
});

test('a doll is chosen for each place in the cabinet and stands there in the room', async ({ page, baseURL }) => {
  await login(page, baseURL!, '192.0.2.142');
  await page.route('**/api/claw/collection*', route => route.fulfill({ json: { counts: { 1: 3, 5: 1, 9: 2 } } }));
  await enter(page);
  const inRoom = (doll: number) => page.locator(`[data-shelf-doll="${doll}"]`);
  await expect(page.locator('[data-shelf-doll]')).toHaveCount(0);
  await page.getByRole('button', { name: '인형 진열장 보기' }).press('Enter');
  const dialog = page.getByRole('dialog', { name: '인형 진열장' });
  const put = dialog.getByRole('button', { name: '여기에 놓기' });
  // Until something is chosen, one of each kind goes in by itself. The first place that is left free is chosen.
  await expect(dialog.getByRole('button', { name: '위 칸 왼쪽 자리, 간호사 치이카와', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await expect(dialog.getByRole('button', { name: '아래 칸 왼쪽 자리, 비어 있음' })).toHaveAttribute('aria-pressed', 'true');
  await expect(put).toBeDisabled();
  await expect(dialog.getByRole('button', { name: '위 칸 오른쪽 자리, 간호사 헌책방' })).toBeVisible();
  await dialog.getByRole('button', { name: '아래 칸 오른쪽 자리, 비어 있음' }).tap();
  await dialog.getByRole('button', { name: /^간호사 치이카와,/ }).tap();
  await expect(inRoom(1)).toHaveCount(1);
  await put.tap();
  await expect(dialog.getByRole('button', { name: '아래 칸 오른쪽 자리, 간호사 치이카와', exact: true })).toBeVisible();
  await expect(inRoom(1)).toHaveCount(2);
  // There is only one of these, so it moves.
  await dialog.getByRole('button', { name: '아래 칸 왼쪽 자리, 비어 있음' }).tap();
  await dialog.getByRole('button', { name: /^간호사 하늘다람쥐/ }).tap();
  await expect(dialog).toContainText('남은 인형이 없어서 다른 자리와 바꿔요.');
  await dialog.getByRole('button', { name: '여기로 옮기기' }).tap();
  await page.getByRole('alertdialog', { name: '이 자리로 옮길까요?' }).getByRole('button', { name: '옮기기', exact: true }).tap();
  await expect(dialog.getByRole('button', { name: '위 칸 가운데 자리, 비어 있음' })).toBeVisible();
  await expect(inRoom(5)).toHaveCount(1);
  await dialog.getByRole('button', { name: '위 칸 왼쪽 자리, 간호사 치이카와', exact: true }).tap();
  await dialog.getByRole('button', { name: '비우기' }).tap();
  await expect(dialog.getByRole('button', { name: '비우기' })).toHaveCount(0);
  await expect(inRoom(1)).toHaveCount(1);
  await expect(dialog.getByRole('button', { name: /^간호사 가르마/ })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.reload();
  await expect(page.locator('[data-shelf-doll]')).toHaveCount(3);
  await expect(page.locator('img[data-piece=shelf]')).toHaveAttribute('src', '/myroom/shelf-empty-0.webp');
});

test('a cabinet that was full before places could be chosen is full again', async ({ page, baseURL }) => {
  await login(page, baseURL!, '192.0.2.143');
  await page.route('**/api/claw/collection*', route => route.fulfill({ json: { counts: { 2: 1, 3: 1 } } }));
  await page.addInitScript(() => { if (!localStorage.getItem('yegoom:myroom:user:e2e-min:dolls')) localStorage.setItem('yegoom:myroom:user:e2e-min:dolls', '1'); });
  await enter(page);
  await expect(page.locator('[data-shelf-doll="2"]')).toHaveCount(1);
  await expect(page.locator('[data-shelf-doll="3"]')).toHaveCount(1);
});

for (const [width, height] of [[390, 844], [375, 667], [320, 568], [844, 390], [667, 280]] as const) {
  test(`the panels stay on the screen and leave the room in sight at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await preview(page);
    const lab = page.locator('.mr-lab');
    await expect(lab).toBeInViewport({ ratio: 1 });
    expect(await lab.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await press(page, '꾸미기');
    const floor = async () => { const { x, y, width: w } = await box(stage(page)); return { x: x + 625 / 1254 * w, y: y + 1164 / 1254 * w, right: x + 1213 / 1254 * w }; };
    for (const [open, tab] of [['캐릭터', null], ['캐릭터', '머리'], ['캐릭터', '옷'], ['캐릭터', '액세서리'], ['방', '벽지'], ['방', '바닥'], ['방', '크기']] as const) {
      await press(page, open);
      if (tab) await press(page, tab);
      await page.waitForTimeout(400);
      const panel = await box(page.locator('.mr-dress')), front = await floor();
      expect(panel.x).toBeGreaterThanOrEqual(0);
      expect(panel.x + panel.width).toBeLessThanOrEqual(width + .5);
      expect(panel.y).toBeGreaterThanOrEqual(0);
      expect(panel.y + panel.height).toBeLessThanOrEqual(height + .5);
      // Below the room, or beside it.
      expect(front.y <= panel.y + 1 || front.right <= panel.x + 1, `${open} ${tab}: ${JSON.stringify([front, panel])}`).toBe(true);
      const inside = await page.locator('.mr-dress').evaluate(el => {
        const { left, right } = el.getBoundingClientRect();
        return [...el.querySelectorAll('header button, .mr-expand, .mr-now button')].every(b => { const r = b.getBoundingClientRect(); return r.left >= left - .5 && r.right <= right + .5; });
      });
      expect(inside).toBe(true);
      await press(page, '고르기 닫기');
    }
  });
}

test('a piece that looks the same all round says so, and one that does not shows its other side', async ({ page }) => {
  await preview(page);
  await press(page, '꾸미기');
  const cabinet = page.getByRole('dialog', { name: '가구함' }), piece = (id: string) => page.locator(`img[data-piece=${id}]`);
  const take = async (name: string) => {
    if (await cabinet.count() === 0) await press(page, '가구함');
    await cabinet.getByRole('button', { name: new RegExp(name) }).tap();
    await expect(cabinet).toHaveCount(0);
  };
  await take('크림 카페 테이블');
  const table = piece('cafetable'), before = await table.getAttribute('src');
  await press(page, '회전');
  await expect(page.getByText('크림 카페 테이블은 돌려도 모습이 같아요.')).toBeVisible();
  await expect(page.getByText('크림 카페 테이블을 돌렸어요.')).toHaveCount(0);
  await expect(table).toHaveAttribute('data-turn', '0');
  await expect(table).toHaveAttribute('src', before!);
  // Nothing was done, so what is taken back is the table itself.
  await press(page, '실행 취소');
  await expect(table).toHaveCount(0);
  for (const [id, name, sides] of [['tulip', '튤립 스탠드', 4], ['moonlamp', '초승달 조명', 2], ['moonrug', '달무리 러그', 4], ['lemontree', '미니 레몬나무', 4]] as const) {
    await take(name);
    const seen = new Set<string>(), shadows = new Set<string>();
    for (let turn = 0; turn < sides; turn++) {
      await expect(piece(id)).toHaveAttribute('data-turn', String(turn));
      seen.add((await piece(id).getAttribute('src'))!);
      shadows.add((await page.locator(`[data-shadow=${id}]`).getAttribute('src'))!);
      await press(page, '회전');
      await expect(page.getByText(`${name}${name === '초승달 조명' ? '을' : '를'} 돌렸어요.`).or(page.getByText('벽이나 물건에 닿지 않게 조금 옮겨서 돌렸어요.')).first()).toBeVisible();
    }
    expect([seen.size, shadows.size], id).toEqual([sides, sides]);
    await press(page, '보관');
  }
});
