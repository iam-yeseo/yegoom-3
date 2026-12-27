import { expect, test, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, hasTouch: true });

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', route => route.abort());
  await page.goto('/#/preview/myroom');
  await expect(page.getByRole('button', { name: '꾸미기' })).toBeVisible();
  await expect(page.locator('[data-shadow=girl]')).toBeVisible();
});

// A shadow is anchored at the feet, independent of which way the head is facing.
async function feet(page: Page) {
  return page.locator('[data-shadow=girl]').evaluate(el => {
    const { x, y } = (el as HTMLElement).dataset;
    return { x: Number(x), y: Number(y) };
  });
}

async function tap(page: Page, x: number, y: number) {
  const box = (await page.locator('[data-room-stage]').boundingBox())!;
  await page.touchscreen.tap(box.x + x / 1254 * box.width, box.y + y / 1254 * box.height);
}

test('tap to walk, change destination mid-step and restore the arrival position on reload', async ({ page }) => {
  const walker = page.locator('[data-walking=true]');
  const start = await feet(page);
  await tap(page, 925, 910);
  await expect(walker).toBeVisible();
  await expect.poll(async () => (await feet(page)).x).toBeGreaterThan(start.x + 10);
  await tap(page, 686, 1019);
  await expect(walker).toHaveCount(0);
  const end = await feet(page);
  expect(Math.abs(end.x - 686)).toBeLessThan(5);
  expect(Math.abs(end.y - 1019)).toBeLessThan(5);
  await page.reload();
  expect(await feet(page)).toEqual(end);
  await page.getByRole('button', { name: '꾸미기' }).tap();
  await expect(page.getByRole('button', { name: '실행 취소' })).toBeDisabled();
});

test('held direction keys move continuously, release stops and editing interrupts a walk', async ({ page }) => {
  const start = await feet(page);
  await page.keyboard.down('ArrowRight');
  await expect.poll(async () => (await feet(page)).x).toBeGreaterThan(start.x + 50);
  await page.keyboard.up('ArrowRight');
  const first = await feet(page);
  await page.keyboard.down('w');
  await expect.poll(async () => (await feet(page)).y).toBeLessThan(first.y - 8);
  await page.keyboard.up('w');
  await tap(page, 636, 1080);
  await expect(page.locator('.mr-waypoint')).toBeVisible();
  await page.getByRole('button', { name: '꾸미기' }).tap();
  await expect(page.locator('.mr-waypoint')).toHaveCount(0);
  const stopped = await feet(page);
  await page.keyboard.press('d');
  await page.keyboard.press('ArrowRight');
  expect(await feet(page)).toEqual(stopped);
  await page.getByRole('button', { name: '완료' }).tap();
  await page.keyboard.down('ArrowDown');
  await expect.poll(async () => (await feet(page)).y).toBeGreaterThan(stopped.y + 8);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(page.locator('[data-walking=true]')).toHaveCount(0);
  await page.keyboard.up('ArrowDown');
});

test('dragging the joystick steers the character without moving furniture', async ({ page }) => {
  const start = await feet(page);
  const stick = (await page.getByLabel('캐릭터 이동').boundingBox())!;
  const desk = page.locator('[data-piece=desk]');
  const before = await desk.boundingBox();
  const center = { x: stick.x + stick.width / 2, y: stick.y + stick.height / 2 };
  await page.mouse.move(center.x, center.y);
  await page.mouse.down();
  await page.mouse.move(center.x + stick.width * .7, center.y);
  await expect.poll(async () => (await feet(page)).x).toBeGreaterThan(start.x + 30);
  await page.mouse.up();
  await expect(page.locator('[data-walking=true]')).toHaveCount(0);
  expect(await desk.boundingBox()).toEqual(before);
  const end = await feet(page);
  expect(end.y).toBeCloseTo(start.y, 1);
  await page.getByRole('button', { name: '확대', exact: true }).tap();
  await tap(page, 725, 960);
  await expect.poll(async () => Math.abs((await feet(page)).y - 960)).toBeLessThan(5);
});

test('walk to either cushion, resume in the same seat and switch to the stool before walking away', async ({ page }) => {
  const seated = page.locator('[data-pose=seated]');
  await tap(page, 252, 702);
  await expect(page.locator('[data-walking=true]')).toBeVisible();
  await expect(seated).toHaveAttribute('data-seat', 'sofa');
  await expect(seated).toHaveAttribute('data-slot', '0');
  // The sofa hides what is behind it: she is one picture with the cushion under her.
  await expect(page.locator('.mr-seated')).toBeVisible();
  await tap(page, 335, 681);
  await expect(seated).toHaveAttribute('data-slot', '1');
  await page.reload();
  await expect(seated).toHaveAttribute('data-slot', '1');
  await tap(page, 790, 665);
  await expect(seated).toHaveAttribute('data-seat', 'stool');
  await tap(page, 676, 989);
  await expect(seated).toHaveCount(0);
  await expect.poll(async () => Math.abs((await feet(page)).y - 989)).toBeLessThan(5);
});

test('interrupt an approach, stand with the button or direction keys, and clear the seat before editing', async ({ page }) => {
  const pose = page.locator('[data-pose]');
  const stool = page.getByRole('button', { name: '체크 스툴에 앉기' });
  await tap(page, 252, 702);
  await expect(page.locator('[data-walking=true]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-walking=true]')).toHaveCount(0);
  await expect(pose).toHaveCount(0);
  await stool.press('Enter');
  await expect(pose).toHaveAttribute('data-pose', 'seated');
  await page.getByRole('button', { name: '일어나기', exact: true }).tap();
  await expect(pose).toHaveCount(0);
  const approach = await feet(page);
  await tap(page, 790, 665);
  await expect(pose).toHaveAttribute('data-pose', 'seated');
  await page.keyboard.down('ArrowRight');
  // The seated shadow follows the stool. Walk clear of it before tapping again
  // so the tap can't land on the character and trigger a greeting instead.
  await expect.poll(async () => (await feet(page)).x).toBeGreaterThan(approach.x + 60);
  await page.keyboard.up('ArrowRight');
  await expect(pose).toHaveCount(0);
  await tap(page, 790, 665);
  await expect(pose).toHaveAttribute('data-pose', 'seated');
  // While she sits, the big button gets her up. Decorating starts from there.
  await expect(page.getByRole('button', { name: '꾸미기' })).toHaveCount(0);
  await page.getByRole('button', { name: '일어나기', exact: true }).tap();
  await page.getByRole('button', { name: '꾸미기' }).tap();
  await expect(pose).toHaveCount(0);
  await page.getByRole('button', { name: '완료' }).tap();
  await page.reload();
  await expect(page.locator('[data-piece=girl] [data-breathing=true]')).toBeVisible();
  await expect(pose).toHaveCount(0);
});

test('tap the character to wave without moving, then leave the greeting by walking or editing', async ({ page }) => {
  const avatar = page.locator('[data-piece=girl]');
  const greeting = page.locator('[data-piece=girl][data-greeting=true]');
  const original = await feet(page);
  // She only breathes and blinks until someone touches her.
  await expect(avatar.locator('[data-breathing=true]')).toBeVisible();
  await tap(page, 620, 735);
  await expect(greeting).toBeVisible();
  await expect(page.getByRole('status')).toContainText('안녕! 손을 흔들었어요.');
  await expect(greeting).toHaveCount(0);
  expect(await feet(page)).toEqual(original);
  await avatar.press('Enter');
  await expect(greeting).toBeVisible();
  await tap(page, 925, 910);
  await expect(avatar).toHaveAttribute('data-walking', 'true');
  await expect(greeting).toHaveCount(0);
  await page.keyboard.press('Escape');
  await avatar.press('Space');
  await expect(greeting).toBeVisible();
  await page.getByRole('button', { name: '꾸미기' }).tap();
  await expect(greeting).toHaveCount(0);
  const { x, width, y, height } = (await avatar.boundingBox())!;
  await page.touchscreen.tap(x + width / 2, y + height / 2);
  await expect(avatar).toHaveAttribute('data-selected', 'true');
  await expect(greeting).toHaveCount(0);
});

test('a seated character greets without leaving the cushion and respects reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await tap(page, 252, 702);
  const avatar = page.locator('[data-pose=seated]');
  await expect(avatar).toHaveAttribute('data-seat', 'sofa');
  const bounds = (await avatar.boundingBox())!;
  await page.touchscreen.tap(bounds.x + bounds.width / 2, bounds.y + bounds.height * .32);
  await expect(avatar).toHaveAttribute('data-greeting', 'true');
  await expect(avatar.locator('.mr-cell')).toHaveCSS('animation-name', 'none');
  await expect(avatar).toHaveAttribute('data-slot', '0');
  await page.getByRole('button', { name: '일어나기', exact: true }).tap();
  await expect(avatar).toHaveCount(0);
  await expect(page.locator('[data-greeting=true]')).toHaveCount(0);
});
