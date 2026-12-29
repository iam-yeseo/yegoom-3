import { expect, test, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, hasTouch: true });

const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).tap();
const layer = (page: Page, part: 'wear' | 'head') => page.locator(`[data-piece=girl] img[src*="/${part}-"]:not(.mr-blink)`);
const panel = (page: Page) => page.getByRole('region', { name: '캐릭터 고르기' });
const cabinet = (page: Page) => page.getByRole('dialog', { name: '가구함' });

async function preview(page: Page) {
  await page.route('**/api/**', route => route.abort());
  await page.goto('/#/preview/myroom');
  await expect(page.getByRole('button', { name: '꾸미기', exact: true })).toBeVisible();
}
async function looks(page: Page, head: string, wear: string, heading = 's') {
  await expect(layer(page, 'head')).toHaveAttribute('src', new RegExp(`/head-${head}-${heading}(@2x)?\\.webp`));
  await expect(layer(page, 'wear')).toHaveAttribute('src', new RegExp(`/wear-${wear}-${heading}(@2x)?\\.webp`));
}
async function takeOut(page: Page, name: string, theme?: string) {
  await press(page, '가구함');
  if (theme) await cabinet(page).getByRole('button', { name: theme, exact: true }).tap();
  await cabinet(page).getByRole('button', { name }).tap();
  await expect(cabinet(page)).toHaveCount(0);
}

test('a character is put together part by part, and each choice leaves the others as they were', async ({ page }) => {
  await preview(page);
  const asked = new Set<string>();
  page.on('request', request => { const name = /\/((?:head|wear)-[a-z]+(?:-[a-z]+)?)-(?:s|se|sw|n|ne|nw|e|w|sit\w)(?:@2x)?\.webp/.exec(request.url())?.[1]; if (name) asked.add(name); });
  await press(page, '꾸미기');
  await press(page, '캐릭터');
  await panel(page).getByRole('button', { name: '머리', exact: true }).tap();
  await expect(panel(page).locator('[data-part]')).toHaveCount(4);
  await panel(page).getByRole('button', { name: '포니테일' }).tap();
  await looks(page, 'pony-none', 'sailor');
  await panel(page).getByRole('button', { name: '옷', exact: true }).tap();
  await expect(panel(page).getByRole('button', { name: '세일러 셔츠' })).toHaveAttribute('aria-pressed', 'true');
  await panel(page).getByRole('button', { name: '데님 재킷' }).tap();
  await looks(page, 'pony-none', 'denim');
  await panel(page).getByRole('button', { name: '액세서리', exact: true }).tap();
  await panel(page).getByRole('button', { name: '동그란 안경' }).tap();
  await looks(page, 'pony-glasses', 'denim');
  await expect(panel(page)).toContainText('포니테일 · 데님 재킷 · 동그란 안경');
  await press(page, '실행 취소');
  await looks(page, 'pony-none', 'denim');
  await press(page, '다시 실행');
  await looks(page, 'pony-glasses', 'denim');
  // Of sixty-four characters only the ones that were looked at have been fetched.
  expect([...asked].sort()).toEqual(['head-pony-glasses', 'head-pony-none', 'wear-denim', 'wear-sailor']);
  await press(page, '고르기 닫기');
  await press(page, '완료');
  await page.reload();
  await looks(page, 'pony-glasses', 'denim');
  // The panel opens where they are made of parts now.
  await press(page, '꾸미기');
  await press(page, '캐릭터');
  await expect(panel(page).getByRole('button', { name: '포니테일' })).toHaveAttribute('aria-pressed', 'true');
});

test('처음 모습으로 changes the character back and nothing else in the room', async ({ page }) => {
  await preview(page);
  await press(page, '꾸미기');
  await press(page, '방');
  await page.locator('[data-paper=moonarch]').tap();
  await expect(page.locator('.mr-room[src*="/walls-"]')).toHaveAttribute('src', /walls-moonarch-8/);
  await press(page, '고르기 닫기');
  await press(page, '캐릭터');
  await panel(page).getByRole('button', { name: '머리', exact: true }).tap();
  await panel(page).getByRole('button', { name: '양갈래 땋기' }).tap();
  await looks(page, 'braids-none', 'sailor');
  await press(page, '처음 모습으로');
  await expect(page.locator('[data-piece=girl] img').first()).toHaveAttribute('src', /\/girl-s(@2x)?\.webp/);
  await expect(layer(page, 'head')).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: '캐릭터만 처음 모습으로 돌렸어요.' })).toBeVisible();
  await expect(page.locator('.mr-room[src*="/walls-"]')).toHaveAttribute('src', /walls-moonarch-8/);
  await press(page, '실행 취소');
  await looks(page, 'braids-none', 'sailor');
  await press(page, '고르기 닫기');
  await press(page, '취소');
  await press(page, '되돌리기');
  await expect(page.locator('[data-piece=girl] img').first()).toHaveAttribute('src', /\/girl-s(@2x)?\.webp/);
  await expect(page.locator('.mr-room[src*="/walls-"]')).toHaveAttribute('src', /walls-cream-8/);
});

test('head and clothes stay together while walking, waving, breathing and sitting', async ({ page }) => {
  await preview(page);
  await press(page, '꾸미기');
  await press(page, '캐릭터');
  await panel(page).getByRole('button', { name: '머리', exact: true }).tap();
  await panel(page).getByRole('button', { name: '둥근 단발' }).tap();
  await panel(page).getByRole('button', { name: '액세서리', exact: true }).tap();
  await panel(page).getByRole('button', { name: '동그란 안경' }).tap();
  await press(page, '고르기 닫기');
  await press(page, '완료');
  // How far the two are apart while standing, in the artwork's own measure. It must be the same in every frame.
  const apart = () => page.locator('[data-piece=girl]').evaluate(el => {
    const cells = [...el.querySelectorAll('.mr-cell')], [body, head] = cells.map(cell => cell.getBoundingClientRect());
    const pose = cells.map(cell => (cell.querySelector('img') as HTMLImageElement).dataset.cell), of = cells.map(cell => (cell.querySelector('img') as HTMLImageElement).src.replace(/.*-(\w+?)(@2x)?\.webp/, '$1'));
    const unit = document.querySelector('[data-room-stage]')!.getBoundingClientRect().width / 1254;
    return { x: (head!.x - body!.x) / unit, y: (head!.y - body!.y) / unit, pose, of };
  });
  await looks(page, 'bob-glasses', 'sailor');
  // The hair was put on later than the clothes, and still takes every breath together with them.
  const breaths = await page.locator('[data-piece=girl] .mr-cell').evaluateAll(cells => cells.flatMap(cell => cell.getAnimations()).map(({ startTime }) => startTime));
  expect(breaths).toHaveLength(2);
  expect(breaths[0]).toEqual(expect.any(Number));
  expect(breaths[1]).toBe(breaths[0]);
  const still = await apart();
  for (let i = 0; i < 8; i++) {
    await page.waitForTimeout(90);
    const now = await apart();
    // Breathing stretches them by less than two pixels, both from the feet.
    expect(Math.abs(now.x - still.x)).toBeLessThan(2.5);
    expect(Math.abs(now.y - still.y)).toBeLessThan(4);
  }
  const seen = new Set<string>();
  await page.keyboard.down('ArrowRight');
  for (let i = 0; i < 12; i++) {
    await page.waitForTimeout(50);
    const { pose, of } = await apart();
    // The same step from the same side, in the same frame.
    expect(of[0]).toBe(of[1]);
    seen.add(of[0]!);
    const poses = pose.map(Number);
    expect(poses[0]).toBe(poses[1]);
  }
  await page.keyboard.up('ArrowRight');
  expect([...seen].some(heading => heading !== 's')).toBe(true);
  await expect(page.locator('[data-walking=true]')).toHaveCount(0);
  await page.getByRole('button', { name: '내 캐릭터 인사하기' }).press('Enter');
  await expect(page.locator('[data-piece=girl]')).toHaveAttribute('data-greeting', 'true');
  for (let i = 0; i < 6; i++) {
    await page.waitForTimeout(120);
    const { pose, of } = await apart();
    expect(of).toEqual(['s', 's']);
    expect(pose[0]).not.toBe('0');
  }
  await page.getByRole('button', { name: '딸기우유 소파에 앉기' }).press('Enter');
  await expect(page.locator('[data-pose=seated]')).toHaveAttribute('data-seat', 'sofa');
  await looks(page, 'bob-glasses', 'sailor', 'sit0');
  // The arm of the sofa lies between the two layers.
  const order = await page.locator('[data-piece=girl]').evaluate(el => [...el.children].map(child => child instanceof HTMLImageElement ? 'front' : /head-/.test(child.querySelector('img')!.src) ? 'head' : 'body'));
  expect(order.filter(name => name !== 'front')).toEqual(['body', 'head']);
  if (order.includes('front')) expect(order).toEqual(['body', 'front', 'head']);
});

test('the cabinet is searched by theme and by kind together', async ({ page }) => {
  await preview(page);
  await press(page, '꾸미기');
  await press(page, '가구함');
  const items = cabinet(page).locator('.mr-items li'), choose = (name: string) => cabinet(page).getByRole('button', { name, exact: true }).tap();
  await expect(items).toHaveCount(54);
  await expect(items.filter({ hasText: '유리 진열대' })).toContainText('보관 중');
  for (const theme of ['체리 다방', '한밤의 작업실', '유리 온실']) {
    await choose(theme);
    await expect(items).toHaveCount(6);
  }
  await choose('소품');
  await expect(items).toHaveCount(1);
  await expect(items).toContainText('분무기');
  await expect(items).toContainText('보관 중');
  await choose('모든 테마');
  await choose('벽 장식');
  await expect(items).toHaveCount(10);
  await expect(items.filter({ hasText: '벚꽃 창문' })).toContainText('방에 있음');
  await choose('유리 온실');
  await items.filter({ hasText: '담쟁이 벽걸이' }).getByRole('button').tap();
  await expect(cabinet(page)).toHaveCount(0);
  await expect(page.locator('img[data-piece=ivy]')).toBeVisible();
});

for (const [name, theme, id, action] of [['체리 등받이 의자', '체리 다방', 'cherrychair', '체리 등받이 의자에 앉기'],
  ['남색 독서 소파', '한밤의 작업실', 'navysofa', '남색 독서 소파에 앉기'], ['라탄 벤치', '유리 온실', 'rattanbench', '라탄 벤치에 앉기']] as const) {
  test(`the player sits on ${name}, is still there after a reload, and gets up again`, async ({ page }) => {
    await preview(page);
    await press(page, '꾸미기');
    await takeOut(page, name, theme);
    await press(page, '완료');
    await page.getByRole('button', { name: action }).press('Enter');
    const girl = page.locator('[data-pose=seated]');
    await expect(girl).toHaveAttribute('data-seat', id);
    // A ready-made character sits in two layers as well, with the seat between them.
    await expect(girl.locator('img[src*="/wear-girl-sit"]')).toHaveCount(1);
    await expect(girl.locator('img[src*="/head-girl-sit"]:not(.mr-blink)')).toHaveCount(1);
    await page.reload();
    await expect(girl).toHaveAttribute('data-seat', id);
    await girl.press('Enter');
    await expect(girl).toHaveAttribute('data-greeting', 'true');
    await page.keyboard.down('ArrowDown');
    await expect(girl).toHaveCount(0);
    await page.keyboard.up('ArrowDown');
    await expect(page.locator('[data-piece=girl] img[src*="/girl-"]').first()).toBeVisible();
  });
}
