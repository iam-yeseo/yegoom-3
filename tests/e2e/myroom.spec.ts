import { expect, test, type Locator, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, hasTouch: true });

async function box(locator: Locator) {
  const rect = await locator.boundingBox();
  if (!rect) throw new Error(`Missing room element: ${locator}`);
  return rect;
}

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', route => route.abort());
  await page.goto('/#/preview/myroom');
  await page.getByRole('button', { name: '꾸미기', exact: true }).tap();
  const stage = page.locator('[data-room-stage]');
  for (const id of ['sofa', 'desk', 'computer', 'window']) {
    const image = stage.locator(`img[data-piece="${id}"]`);
    await expect(image).toBeVisible();
    await image.evaluate(img => (img as HTMLImageElement).decode());
  }
  // Closing the lab notice slides the whole room into its editing position.
  // Measure furniture only after that transition, without waiting on the avatar.
  await page.locator('.mr-stand-area').evaluate(node => Promise.all(node.getAnimations().map(a => a.finished)));
  const room = await box(stage);
  expect(Math.abs(room.width - room.height)).toBeLessThan(1);
});

/** Picks a piece in the open cabinet. The same name also belongs to the piece in the room. */
const pick = (page: Page, name: string) => page.getByRole('dialog', { name: '가구함' }).getByRole('button', { name }).tap();

test('my room: tap to rotate the sofa, undo, redo and reopen the saved room', async ({ page }) => {
  const sofa = page.locator('[data-room-stage] img[data-piece="sofa"]');
  await expect(sofa).toHaveAttribute('data-turn', '0');
  const rect = await box(sofa);
  await page.touchscreen.tap(rect.x + rect.width / 2, rect.y + rect.height / 2);
  await page.getByRole('button', { name: /회전/ }).tap();
  await expect(sofa).toHaveAttribute('data-turn', '1');
  await page.getByRole('button', { name: '실행 취소' }).tap();
  await expect(sofa).toHaveAttribute('data-turn', '0');
  await page.getByRole('button', { name: '다시 실행' }).tap();
  await expect(sofa).toHaveAttribute('data-turn', '1');
  // Nothing is kept until 완료.
  await page.getByRole('button', { name: '완료' }).tap();
  await expect(page.getByRole('status')).toContainText('꾸민 방을 저장했어요.');
  await page.reload();
  await expect(sofa).toHaveAttribute('data-turn', '1');
});

test('my room: 취소 asks only when something changed, and puts everything back at once', async ({ page }) => {
  const press = (name: string) => page.getByRole('button', { name, exact: true }).tap();
  const sofa = page.locator('img[data-piece="sofa"]');
  await press('취소');
  await expect(page.locator('dialog')).toHaveCount(0);
  await press('꾸미기');
  await press('가구함');
  await pick(page, '딸기우유 소파');
  await press('회전');
  await press('보관');
  await expect(sofa).toHaveCount(0);
  await press('취소');
  const ask = page.getByRole('alertdialog', { name: '바꾼 배치를 되돌릴까요?' });
  await ask.getByRole('button', { name: '계속 꾸미기' }).tap();
  await expect(ask).toHaveCount(0);
  await expect(sofa).toHaveCount(0);
  // The phone's back button asks the same question instead of leaving the room.
  await page.goBack();
  await ask.getByRole('button', { name: '되돌리기' }).tap();
  await expect(sofa).toHaveAttribute('data-turn', '0');
  await expect(page.getByRole('heading', { name: '내 방', exact: true })).toBeVisible();
  await page.reload();
  await expect(sofa).toHaveAttribute('data-turn', '0');
});

test('my room: a window that opens while the one before is still closing does not lead out of the room', async ({ page }) => {
  // Faster than the browser goes back in its history. Saving a room and then asking about a doll does this as well.
  await page.evaluate(async () => {
    const press = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('.myroom button')].find(button => button.textContent === name)!.click();
    press('취소');
    await Promise.resolve();
    press('꾸미기');
  });
  await expect(page.locator('main.myroom')).toHaveAttribute('data-edit', 'true');
  await page.waitForTimeout(300);
  await page.getByRole('button', { name: '취소', exact: true }).tap();
  await expect(page.locator('main.myroom')).toHaveAttribute('data-edit', 'false');
  await page.waitForTimeout(300);
  await expect(page.locator('main.myroom')).toHaveAttribute('data-edit', 'false');
  expect(new URL(page.url()).hash).toBe('#/preview/myroom');
  // The phone's back button still closes what is open first.
  await page.getByRole('button', { name: '꾸미기', exact: true }).tap();
  await expect(page.locator('main.myroom')).toHaveAttribute('data-edit', 'true');
  await page.goBack();
  await expect(page.locator('main.myroom')).toHaveAttribute('data-edit', 'false');
});

/** Two fingers on the glass. Playwright itself has only one. */
async function fingers(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  return (type: 'touchStart' | 'touchMove' | 'touchEnd', ...at: [number, number][]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at.map(([x, y], id) => ({ x, y, id })) });
}

test('my room: two fingers zoom without choosing the piece under the first one', async ({ page }) => {
  const stool = page.locator('img[data-piece="stool"]'), sofa = page.locator('img[data-piece="sofa"]');
  const seat = await box(stool), couch = await box(sofa);
  await page.touchscreen.tap(seat.x + seat.width / 2, seat.y + seat.height / 3);
  await expect(stool).toHaveAttribute('data-selected', 'true');
  const touch = await fingers(page), x = couch.x + couch.width / 2, y = couch.y + couch.height / 2;
  await touch('touchStart', [x, y]);
  await touch('touchStart', [x, y], [x + 60, y + 60]);
  await touch('touchMove', [x, y], [x + 90, y + 90]);
  await touch('touchEnd');
  await expect(page.getByRole('button', { name: '기본 크기' })).toHaveText('150%');
  await expect(stool).toHaveAttribute('data-selected', 'true');
  await expect(sofa).toHaveAttribute('data-selected', 'false');
  // One finger alone still chooses it, and drags it in the same go.
  const large = await box(sofa), cx = large.x + large.width / 2, cy = large.y + large.height / 2;
  await touch('touchStart', [cx, cy]);
  await touch('touchMove', [cx + 30, cy + 20]);
  await expect(sofa).toHaveAttribute('data-selected', 'true');
  await touch('touchEnd');
  await expect(page.getByRole('button', { name: '실행 취소' })).toBeEnabled();
});

test('my room: the room does not slide away when it is pinched past its largest size', async ({ page }) => {
  const touch = await fingers(page), stage = page.locator('[data-room-stage]'), room = await box(stage);
  // Off the middle, where a room that keeps growing on paper would run off to one side.
  const x = room.x + room.width * .4, y = room.y + room.height * .45;
  const held = async () => { const now = await box(stage); return [(x - now.x) / now.width, (y - now.y) / now.height]; };
  await touch('touchStart', [x - 15, y]);
  await touch('touchStart', [x - 15, y], [x + 15, y]);
  await touch('touchMove', [x - 37.5, y], [x + 37.5, y]);
  await expect(page.getByRole('button', { name: '기본 크기' })).toHaveText('250%');
  const before = await held();
  await touch('touchMove', [x - 110, y], [x + 110, y]);
  await expect(page.getByRole('button', { name: '기본 크기' })).toHaveText('250%');
  const after = await held();
  await touch('touchEnd');
  for (const spot of [before, after]) {
    expect(spot[0]).toBeCloseTo(.4, 2);
    expect(spot[1]).toBeCloseTo(.45, 2);
  }
});

for (const [width, height] of [[874, 292], [667, 375], [568, 320]] as const) {
  test(`my room: nothing lies on another button while decorating at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.locator('img[data-piece="sofa"]').press('Enter');
    const parts = ['.mr-menu', '.mr-zoom', '.mr-history', '.mr-top > .mr-icon', '.mr-sheet'];
    const rects = await Promise.all(parts.map(part => box(page.locator(part))));
    rects.forEach((a, i) => {
      expect(a.y, parts[i]).toBeGreaterThanOrEqual(0);
      rects.slice(i + 1).forEach((b, j) => {
        const over = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
        const deep = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
        expect(Math.min(over, deep), `${parts[i]} on ${parts[i + 1 + j]}`).toBeLessThanOrEqual(0);
      });
    });
  });
}

test('my room: a piece that does not fit says why, blocks 완료, and goes back to its own place', async ({ page }) => {
  const press = (name: string) => page.getByRole('button', { name, exact: true }).tap();
  const stool = page.locator('img[data-piece="stool"]');
  const start = await box(stool), sofa = await box(page.locator('img[data-piece="sofa"]'));
  const x = start.x + start.width / 2, y = start.y + start.height / 3;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(sofa.x + sofa.width / 2, sofa.y + sofa.height * .6, { steps: 8 });
  await expect(stool).toHaveAttribute('data-valid', 'false');
  await page.mouse.up();
  await expect(page.getByText('여긴 자리가 좁아요. 조금 옮겨 볼까요?')).toBeVisible();
  await expect(page.getByRole('button', { name: '완료' })).toBeDisabled();
  await press('제자리로');
  await expect(page.getByRole('button', { name: '완료' })).toBeEnabled();
  const back = await box(stool);
  expect(Math.hypot(back.x - start.x, back.y - start.y)).toBeLessThan(1);
  await expect(page.getByRole('button', { name: '제자리로' })).toBeDisabled();
});

test('my room: a desk goes into the cabinet with what is on it and one undo brings everything back', async ({ page }) => {
  const press = (name: string) => page.getByRole('button', { name, exact: true }).tap();
  const pieces = page.locator('[data-room-stage] [data-piece]');
  await expect(pieces).toHaveCount(18);
  await press('가구함');
  await pick(page, '민트 책상');
  await expect(page.getByText('위에 둔 물건 3개도 함께 움직여요.')).toBeVisible();
  await press('보관');
  await expect(pieces).toHaveCount(14);
  await expect(page.getByRole('status')).toContainText('민트 책상과 위에 둔 물건 3개를 넣었어요.');
  await press('실행 취소');
  await expect(pieces).toHaveCount(18);
  await expect(page.locator('img[data-piece=computer]')).toHaveAttribute('data-parent', 'desk');
});

test('my room: everything a finger does in 꾸미기 can be done with the keyboard', async ({ page }) => {
  const sofa = page.getByRole('button', { name: '딸기우유 소파 고르기' });
  await sofa.focus();
  await page.keyboard.press('Enter');
  await expect(sofa).toHaveAttribute('aria-pressed', 'true');
  const start = await box(sofa);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await box(sofa)).x).toBeGreaterThan(start.x + 5);
  await page.keyboard.press('r');
  await expect(sofa).toHaveAttribute('data-turn', '1');
  // One step back for every key above, down to where it all began.
  for (let i = 0; i < 3; i++) await page.keyboard.press('Control+z');
  await expect(sofa).toHaveAttribute('data-turn', '0');
  expect(Math.abs((await box(sofa)).x - start.x)).toBeLessThan(1);
  await page.keyboard.press('Escape');
  await expect(sofa).toHaveAttribute('aria-pressed', 'false');
});

test('my room: dragging the desk also moves the computer by the same distance', async ({ page }) => {
  const stage = page.locator('[data-room-stage]');
  const desk = stage.locator('img[data-piece="desk"]');
  const computer = stage.locator('img[data-piece="computer"]');
  const { width } = await box(stage);
  const before = await box(desk);
  const screen = await box(computer);
  // Grab the drawer below the tabletop, away from the computer.
  const x = before.x + before.width * 0.75;
  const y = before.y + before.height * 0.72;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + width * 0.01, y + width * 0.17, { steps: 10 });
  await page.mouse.up();

  await expect.poll(async () => (await box(desk)).y - before.y).toBeGreaterThan(width * 0.08);
  await expect.poll(async () => {
    const moved = await box(desk);
    const carried = await box(computer);
    return Math.hypot((moved.x - before.x) - (carried.x - screen.x),
      (moved.y - before.y) - (carried.y - screen.y));
  }).toBeLessThan(2);
});

test('my room: hidden pieces are selectable from the drawer and can be restored', async ({ page }) => {
  const press = (name: string) => page.getByRole('button', { name, exact: true }).tap();
  await press('가구함');
  await press('벽 장식');
  await pick(page, '벚꽃 창문');
  await press('회전');
  await expect(page.locator('[data-piece=window]')).toHaveAttribute('data-turn', '1');
  await press('보관');
  await expect(page.locator('[data-piece=window]')).toHaveCount(0);
  await press('가구함');
  await press('보관 중');
  await pick(page, '벚꽃 창문');
  await expect(page.locator('[data-piece=window]')).toBeVisible();
  await press('제자리로');
  await expect(page.locator('[data-piece=window]')).toHaveAttribute('data-turn', '0');
  await press('완료');
  await press('꾸미기');
  await expect(page.locator('[data-piece]')).toHaveCount(18);
});

test('my room: all four desk views keep their geometry and the stool stays in front', async ({ page }) => {
  const press = (name: string) => page.getByRole('button', { name, exact: true }).tap();
  const stage = page.locator('[data-room-stage]');
  await press('가구함');
  await pick(page, '민트 책상');
  for (const turn of [1, 2, 3, 0]) {
    await press('회전');
    for (const id of ['desk', 'computer']) {
      const image = stage.locator(`img[data-piece="${id}"]`);
      await expect(image).toHaveAttribute('data-turn', String(turn));
      const ratio = await image.evaluate(async element => {
        const img = element as HTMLImageElement;
        await img.decode();
        return img.naturalWidth / img.naturalHeight;
      });
      const bounds = await box(image);
      expect(Math.abs(bounds.width - bounds.height * ratio)).toBeLessThan(1);
    }
    if (turn % 2 === 0) {
      const order = await stage.locator('img[data-piece]').evaluateAll(images =>
        images.map(img => img.getAttribute('data-piece')));
      expect(order.indexOf('stool')).toBeGreaterThan(order.indexOf('desk'));
    }
  }
});

test('my room: a room that cannot be fetched says so, keeps the furniture and opens on a retry', async ({ page }) => {
  await page.getByRole('button', { name: '취소', exact: true }).tap();
  await page.route('**/myroom/*.webp', route => route.abort());
  await page.reload();
  await expect(page.getByRole('heading', { name: '방을 불러오지 못했어요' })).toBeVisible();
  await expect(page.getByRole('button', { name: '꾸미기' })).toHaveCount(0);
  await expect(page.locator('[data-piece=girl]')).toHaveCount(0);
  await page.unroute('**/myroom/*.webp');
  await page.getByRole('button', { name: '다시 불러오기' }).tap();
  await expect(page.getByRole('button', { name: '꾸미기' })).toBeVisible();
  await expect(page.locator('[data-room-stage] [data-piece]')).toHaveCount(18);
});
