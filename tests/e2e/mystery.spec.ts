import { expect, test, type Page } from '@playwright/test';
import { FEATURES } from '../../shared/balance';
import { EP01 } from '../../src/mystery/episodes/ep01.public';
import { begin as start, close, deduce, dialog, enter, face, hearEveryone, look, openCase, openDrawer, openSafe, target, tool, useFromBag } from './mystery-steps';

// 예굼탐정단 runs entirely in the serverless preview: no sign-in, saves in this browser.
// The service worker is kept out so a test can make the pictures fail to load.
test.skip(!FEATURES.mystery, '예굼탐정단 is closed (FEATURES.mystery is off)');
test.use({ serviceWorkers: 'block' });
const ROUTE = '/#/preview/play/mystery';
const begin = (page: Page) => start(page, ROUTE);
const saved = (page: Page) => page.evaluate(() => {
  const key = Object.keys(localStorage).find(name => name.startsWith('yegoom:mystery:v1:preview:ep01:') && !name.endsWith(':records'));
  return key ? JSON.parse(localStorage.getItem(key)!) as { runId: string; sceneId: string; solvedPuzzleIds: string[]; wrongAttempts: Record<string, number>; inventoryIds: string[]; evidenceIds: string[]; status: string; ending: string | null } : null;
});
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test('예굼탐정단: the documented route reaches the normal ending, through reloads and wrong answers', async ({ page }) => {
  test.setTimeout(90000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await begin(page);
  expect(await noOverflow(page)).toBe(true);

  // A code entered before its clues are found is not judged, and is not a wrong answer.
  await face(page, '동쪽');
  await target(page, '잠긴 서랍').click();
  await enter(page, '0915');
  await expect(dialog(page).getByRole('alert')).toContainText('단서가 부족');
  await close(page);
  expect(await saved(page)).toMatchObject({ solvedPuzzleIds: [], wrongAttempts: {} });

  await look(page, '북쪽', '빈 전시함');
  await hearEveryone(page);
  // Pressing a place again never duplicates what it gave.
  await look(page, '북쪽', '빈 전시함');
  expect((await saved(page))!.evidenceIds).toEqual(['clue_inventory']);

  await look(page, '북쪽', '멈춘 시계');
  await look(page, '동쪽', '책상 메모');
  await target(page, '잠긴 서랍').click();
  await enter(page, '1509');
  await expect(dialog(page).getByRole('alert')).toContainText('맞지 않아요');
  await enter(page, '0915');
  await expect(dialog(page).locator('.mystery-gains li')).toHaveCount(2);
  await dialog(page).getByRole('button', { name: '읽기' }).click();
  await dialog(page).getByRole('button', { name: '돌아가기' }).click();
  await close(page);
  expect(await saved(page)).toMatchObject({ solvedPuzzleIds: ['p1'], wrongAttempts: { p1: 1 }, inventoryIds: ['item_battery'] });

  // Reload after the first puzzle: the lobby offers to continue where it stopped.
  await page.reload();
  await expect(page.locator('.mystery-lobby')).toContainText('마지막 저장');
  await page.getByRole('button', { name: '이어하기' }).click();
  await expect(page.locator('.mystery-nav strong')).toHaveText('동쪽');
  // Turning the room is not an action; a manual save keeps where the player stands.
  await face(page, '서쪽');
  expect((await saved(page))!.sceneId).toBe('east');
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await expect(page.locator('.mystery-status')).toContainText('저장했어요');
  expect((await saved(page))!.sceneId).toBe('west');
  await page.reload();
  await page.getByRole('button', { name: '이어하기' }).click();
  await expect(page.locator('.mystery-nav strong')).toHaveText('서쪽');
  await face(page, '동쪽');
  await expect(target(page, '잠긴 서랍')).toContainText('열림');
  await expect(tool(page, '가방')).toContainText('1');

  await openSafe(page);
  await page.reload();
  await page.getByRole('button', { name: '이어하기' }).click();
  await expect(tool(page, '가방')).toContainText('3');

  // The door stays shut until the case is closed, key or no key.
  await face(page, '북쪽');
  await useFromBag(page, '비상키');
  await target(page, '출입문').click();
  await expect(dialog(page).locator('.mystery-locked')).toHaveText('사건 정리를 먼저 마쳐 주세요');
  await expect(dialog(page).getByRole('button', { name: '확인' })).toBeDisabled();
  await close(page);

  // A wrong deduction keeps everything and can be tried again.
  await deduce(page, '모모', ['재고 카드', '이동표']);
  await expect(dialog(page).getByRole('alert')).toContainText('상자 번호와 봉인을 다시 보자');
  await dialog(page).getByRole('radio', { name: '보리' }).click();
  await dialog(page).getByRole('button', { name: '추리 제출' }).click();
  await expect(dialog(page).locator('.mystery-solved-mark')).toBeVisible();
  await close(page);
  await page.reload();
  await page.getByRole('button', { name: '이어하기' }).click();
  expect(await saved(page)).toMatchObject({ solvedPuzzleIds: ['p1', 'p2', 'p4'], wrongAttempts: { p1: 1, p4: 1 } });

  await face(page, '북쪽');
  await target(page, '출입문').click();
  await enter(page, '3142');
  await expect(page.locator('.mystery-ending')).toContainText('일반 탈출');
  await expect(page.locator('.mystery-ending')).toContainText('황금 쿠지 회수 완료');
  await expect(page.locator('.mystery-ending')).toContainText('오답2번');
  // The first clear goes on the board.
  await expect(page.locator('.mystery-registered')).toContainText('리더보드에 등록됐어요');
  expect(await noOverflow(page)).toBe(true);

  // Coming back later shows the same ending; nothing about the finished run changes.
  const finished = await saved(page);
  expect(finished).toMatchObject({ status: 'completed', ending: 'normal' });
  await page.reload();
  await expect(page.locator('.mystery-endings li.is-done')).toHaveCount(1);
  await expect(page.locator('.mystery-board li')).toHaveCount(1);
  const boardRow = await page.locator('.mystery-board li').textContent();
  await expect(page.locator('.mystery-lobby')).toContainText('리더보드와 보상에는 반영되지 않아요');
  await page.getByRole('button', { name: '결과 보기' }).click();
  await expect(page.locator('.mystery-ending')).toContainText('일반 탈출');
  await expect(page.locator('.mystery-registered')).toContainText('리더보드에 등록됐어요');
  expect(await saved(page)).toEqual(finished);

  // A new investigation starts clean and keeps the record of the old one.
  await page.getByRole('button', { name: '다시 조사하기' }).click();
  await dialog(page).getByRole('button', { name: '건너뛰기' }).click();
  expect(await saved(page)).toMatchObject({ status: 'playing', solvedPuzzleIds: [], inventoryIds: [] });
  await page.getByRole('button', { name: '나가기', exact: true }).click();
  await expect(page.locator('.mystery-endings li.is-done')).toHaveCount(1);
  // Playing again never changes the board entry of the first clear.
  await expect(page.locator('.mystery-board li')).toHaveText(boardRow!);
  expect(errors).toEqual([]);
});

test('예굼탐정단: the hidden record leads to the true ending, in a different order', async ({ page }) => {
  test.setTimeout(90000);
  await begin(page);
  // Safe first this time.
  await openSafe(page);
  await openDrawer(page);
  await look(page, '북쪽', '빈 전시함');
  await hearEveryone(page);
  await deduce(page, '보리', ['재고 카드', '이동표']);
  await close(page);
  await look(page, '동쪽', '책상 아래');
  await look(page, '남쪽', '소파');

  // A combination that does nothing keeps both items.
  await tool(page, '가방').click();
  const item = (name: string) => dialog(page).locator('.mystery-items button').filter({ hasText: name });
  await item('배터리').click();
  await dialog(page).getByRole('button', { name: '조합', exact: true }).click();
  await item('비상키').click();
  await expect(dialog(page).locator('.mystery-note')).toContainText('조합할 수 없어요');
  await expect(dialog(page).locator('.mystery-items button')).toHaveCount(4);
  await close(page);

  // Leaving with something half-found asks first; staying keeps the door unlocked.
  await face(page, '북쪽');
  await useFromBag(page, '비상키');
  await target(page, '출입문').click();
  await enter(page, '3142');
  await expect(dialog(page)).toContainText('아직 조사하지 않은 흔적이 있어요');
  await dialog(page).getByRole('button', { name: '계속 조사' }).click();
  await expect(target(page, '출입문')).toContainText('잠금 해제');
  await page.reload();
  await page.getByRole('button', { name: '이어하기' }).click();

  await tool(page, '가방').click();
  await item('UV 손전등 (꺼짐)').click();
  await dialog(page).getByRole('button', { name: '조합', exact: true }).click();
  await item('배터리').click();
  await expect(dialog(page).locator('.mystery-items button')).toHaveCount(3);
  await dialog(page).getByRole('button', { name: '이 아이템 사용하기' }).click();
  // Used where it does nothing: the item stays chosen and in the bag.
  await face(page, '남쪽');
  await target(page, '인물 카드').click();
  await expect(page.locator('.mystery-status')).toContainText('쓸 수 없어요');
  await target(page, '소파').click();
  await expect(dialog(page).locator('.mystery-gains li')).toHaveCount(1);
  await dialog(page).getByRole('button', { name: '읽기' }).click();
  await expect(dialog(page).locator('.mystery-paper')).toContainText('서프라이즈 준비표');
  await dialog(page).getByRole('button', { name: '돌아가기' }).click();
  await close(page);
  expect((await saved(page))!.inventoryIds).toContain('item_uv_ready');
  await page.reload();
  await page.getByRole('button', { name: '이어하기' }).click();

  await face(page, '북쪽');
  await target(page, '출입문').click();
  await dialog(page).getByRole('button', { name: '나가기' }).click();
  await expect(page.locator('.mystery-ending')).toContainText('트루 탈출');
  await expect(page.locator('.mystery-ending')).toContainText('서프라이즈 준비물');
  expect(await saved(page)).toMatchObject({ status: 'completed', ending: 'true', solvedPuzzleIds: ['p2', 'p1', 'p4', 'p5', 'p3'] });
});

test('예굼탐정단: hints open one level at a time and rereading is free', async ({ page }) => {
  await begin(page);
  await tool(page, '힌트').click();
  const topic = dialog(page).locator('.mystery-hints li').filter({ hasText: '숨은 흔적' });
  await topic.getByRole('button', { name: /1단계 열기/ }).click();
  await expect(topic.locator('.mystery-hint-text')).toHaveCount(1);
  await expect(dialog(page)).toContainText('1단계 열었고');
  await close(page);
  await tool(page, '힌트').click();
  await expect(topic.locator('.mystery-hint-text')).toHaveCount(1);
  await expect(dialog(page)).toContainText('1단계 열었고');
  await topic.getByRole('button', { name: /2단계 열기/ }).click();
  await expect(dialog(page)).toContainText('2단계 열었고');
  await page.reload();
  await page.getByRole('button', { name: '이어하기' }).click();
  await tool(page, '힌트').click();
  await expect(topic.locator('.mystery-hint-text')).toHaveCount(2);
});

test('예굼탐정단: keyboard, focus and every screen width', async ({ page }) => {
  test.setTimeout(60000);
  await begin(page);
  // Arrow keys turn the room; Escape closes a dialog and gives the focus back.
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.mystery-nav strong')).toHaveText('동쪽');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.mystery-nav strong')).toHaveText('북쪽');
  const clock = page.getByRole('button', { name: '멈춘 시계 조사' });
  await clock.focus();
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toContainText('09:15');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.mystery-nav strong')).toHaveText('북쪽');
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await expect(clock).toBeFocused();
  // A code can be typed.
  await face(page, '동쪽');
  await target(page, '잠긴 서랍').click();
  await dialog(page).locator('.mystery-keys button').first().focus();
  await page.keyboard.type('12');
  await page.keyboard.press('Backspace');
  await expect(dialog(page).locator('.mystery-code span.is-filled')).toHaveCount(1);
  await page.keyboard.press('Escape');

  // The picture and its hotspots share one frame at every size; nothing scrolls sideways.
  for (const size of [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 560, height: 900 }, { width: 1440, height: 900 }, { width: 195, height: 422 }]) {
    await page.setViewportSize(size);
    await face(page, '북쪽');
    expect(await noOverflow(page), `${size.width}px`).toBe(true);
    const shape = await page.evaluate(() => {
      const frame = document.querySelector('.mystery-scene')!.getBoundingClientRect();
      const door = document.querySelector('.mystery-hotspot')!.getBoundingClientRect();
      const tools = document.querySelector('.mystery-tools')!.getBoundingClientRect();
      return { ratio: frame.width / frame.height, left: (door.left - frame.left) / frame.width, width: door.width / frame.width, top: (door.top - frame.top) / frame.height,
        frameRight: frame.right, toolsBottom: tools.bottom, toolsRight: tools.right, viewport: [innerWidth, innerHeight] };
    });
    const door = EP01.hotspots.find(hotspot => hotspot.id === 'north_door')!.rect;
    expect(shape.ratio, `${size.width}px ratio`).toBeCloseTo(4 / 3, 1);
    expect(shape.left).toBeCloseTo(door.x, 2);
    expect(shape.width).toBeCloseTo(door.width, 2);
    expect(shape.top).toBeCloseTo(door.y, 2);
    // The clock's hands sit on the picture's blank clock face at every size.
    const clock = await page.evaluate(() => {
      const frame = document.querySelector('.mystery-scene')!.getBoundingClientRect(), hands = document.querySelector('.mystery-scene-clock')!.getBoundingClientRect();
      return { cx: (hands.left + hands.width / 2 - frame.left) / frame.width, cy: (hands.top + hands.height / 2 - frame.top) / frame.height, r: hands.width / 2 / frame.width, square: hands.width / hands.height };
    });
    expect(clock.cx).toBeCloseTo(EP01.clock!.cx, 2);
    expect(clock.cy).toBeCloseTo(EP01.clock!.cy, 2);
    expect(clock.r).toBeCloseTo(EP01.clock!.r, 2);
    expect(clock.square).toBeCloseTo(1, 1);
    expect(shape.frameRight).toBeLessThanOrEqual(size.width + 0.5);
    expect(shape.toolsRight).toBeLessThanOrEqual(size.width + 0.5);
    // Every target is reachable from the list even when the picture is tiny.
    await face(page, '동쪽');
    await target(page, '잠긴 서랍').scrollIntoViewIfNeeded();
    await target(page, '잠긴 서랍').click();
    await expect(dialog(page).locator('.mystery-keys button')).toHaveCount(12);
    // Once it has slid in, the dialog sits wholly inside the screen.
    await expect.poll(async () => {
      const box = (await dialog(page).boundingBox())!;
      return box.x >= 0 && box.y >= 0 && box.x + box.width <= size.width + 0.5 && box.y + box.height <= size.height + 0.5;
    }, { message: `${size.width}px dialog fits` }).toBe(true);
    // Its contents never spill sideways, and the whole keypad stays within reach.
    expect(await dialog(page).evaluate(node => node.scrollWidth <= node.clientWidth), `${size.width}px dialog contents`).toBe(true);
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);
  }
});

test('예굼탐정단: another tab is never overwritten, and a damaged save is reported', async ({ page, context }) => {
  await begin(page);
  await look(page, '북쪽', '빈 전시함');
  // The same save, advanced in a second tab.
  const other = await context.newPage();
  await other.goto(ROUTE);
  await openCase(other, '사라진 황금 쿠지');
  await other.getByRole('button', { name: '이어하기' }).click();
  await look(other, '남쪽', '소파');
  const theirs = await saved(other);
  await expect(page.getByRole('dialog').filter({ hasText: '다른 곳에서 진행이 바뀌었어요' })).toBeVisible();
  expect(await saved(page)).toEqual(theirs);
  await page.getByRole('button', { name: '최신 상태 불러오기' }).click();
  await expect(tool(page, '수첩')).toContainText('2');
  await other.close();

  // A damaged save is reported, left as it is, and replaced only by a new start.
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find(name => name.startsWith('yegoom:mystery:v1:preview:ep01:') && !name.endsWith(':records'))!;
    localStorage.setItem(key, '{"schemaVersion":1,"broken":');
  });
  await page.reload();
  await expect(page.getByRole('alert')).toHaveText('진행을 읽지 못했어요. 새로 시작할 수 있어요.');
  await expect(page.getByRole('button', { name: '이어하기' })).toHaveCount(0);
  expect(await page.evaluate(() => Object.values(localStorage).some(value => value === '{"schemaVersion":1,"broken":'))).toBe(true);
  await page.getByRole('button', { name: '조사 시작' }).click();
  expect(await saved(page)).toMatchObject({ status: 'playing', evidenceIds: [] });
});

test('예굼탐정단: a device that cannot store still plays, and says so', async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => { throw new DOMException('blocked', 'QuotaExceededError'); };
  });
  await begin(page);
  await expect(page.locator('.mystery-top-chip')).toHaveText('저장 안 됨');
  await look(page, '북쪽', '빈 전시함');
  await expect(tool(page, '수첩')).toContainText('1');
});

test('예굼탐정단: only the first clear is recorded; a replay changes nothing on the board', async ({ page }) => {
  test.setTimeout(90000);
  await begin(page);
  await expect(page.locator('.mystery-top')).toContainText('자동 저장');
  await page.getByRole('button', { name: '나가기', exact: true }).click();
  await expect(page.locator('.mystery-board')).toContainText('아직 클리어한 탐정이 없어요');
  await expect(page.locator('.mystery-lobby')).toContainText('처음 시작');
  await page.getByRole('button', { name: '이어하기' }).click();
  const route = async () => {
    await openSafe(page);
    await openDrawer(page);
    await look(page, '북쪽', '빈 전시함');
    await hearEveryone(page);
    await deduce(page, '보리', ['재고 카드', '이동표']);
    await close(page);
    await face(page, '북쪽');
    await useFromBag(page, '비상키');
    await target(page, '출입문').click();
    await enter(page, '3142');
  };
  await route();
  await expect(page.locator('.mystery-registered')).toContainText('리더보드에 등록됐어요');
  const first = (await saved(page))!;
  const record = await page.evaluate(() => localStorage.getItem(Object.keys(localStorage).find(name => name.endsWith(':ep01:records'))!));
  expect(JSON.parse(record!)).toMatchObject({ firstClear: { runId: first.runId, ending: 'normal' }, endingsSeen: ['normal'] });

  // Second play-through: allowed, shown as a replay, and the record stays as it was.
  await page.getByRole('button', { name: '다시 조사하기' }).click();
  await dialog(page).getByRole('button', { name: '건너뛰기' }).click();
  await route();
  await expect(page.locator('.mystery-registered')).toContainText('다시 플레이한 기록이에요');
  await expect(page.locator('.mystery-registered')).toContainText('리더보드와 보상에는 반영되지 않아요');
  expect((await saved(page))!.runId).not.toBe(first.runId);
  expect(await page.evaluate(() => localStorage.getItem(Object.keys(localStorage).find(name => name.endsWith(':ep01:records'))!))).toBe(record);
  await page.getByRole('button', { name: '에피소드 로비로' }).click();
  await expect(page.locator('.mystery-board li')).toHaveCount(1);
  await expect(page.locator('.mystery-board li')).toHaveClass(/is-me/);
});

test('예굼탐정단: pictures load, and the game plays on with labelled boxes when they do not', async ({ page }) => {
  await begin(page);
  for (const scene of ['북쪽', '동쪽', '남쪽', '서쪽'] as const) {
    await face(page, scene);
    await expect.poll(() => page.locator('.mystery-scene-image').evaluate(image => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0), { message: `${scene} picture` }).toBe(true);
    await expect(page.locator('.mystery-hotspot')).toHaveCount(3);
  }
  // Every hotspot stays inside the picture and none overlaps another.
  for (const sceneId of ['north', 'east', 'south', 'west'] as const) {
    const rects = EP01.hotspots.filter(hotspot => hotspot.sceneId === sceneId).map(hotspot => hotspot.rect);
    for (const [index, a] of rects.entries()) {
      expect(a.x >= 0 && a.y >= 0 && a.x + a.width <= 1 && a.y + a.height <= 1).toBe(true);
      for (const b of rects.slice(index + 1)) expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y, `${sceneId} overlap`).toBe(true);
    }
  }
  // Now every picture fails: the walls become plain, the hotspots labelled boxes, and nothing blocks play.
  await page.route('**/mystery/**/*.webp', route => route.abort());
  await page.reload();
  await page.getByRole('button', { name: '이어하기' }).click();
  await expect(page.locator('.mystery-scene.is-plain')).toBeVisible();
  await expect(page.locator('.mystery-hotspot-label').first()).toBeVisible();
  await face(page, '북쪽');
  await page.getByRole('button', { name: '멈춘 시계 조사' }).click();
  await expect(dialog(page)).toContainText('09:15');
  await close(page);
  await openSafe(page);
  await tool(page, '가방').click();
  await expect(dialog(page).locator('.mystery-items svg')).toHaveCount(2);
  await expect(dialog(page).locator('.mystery-items img')).toHaveCount(0);
});
