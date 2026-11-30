import { expect, test, type Page } from '@playwright/test';

// 예굼탐정단 runs entirely in the serverless preview: no sign-in, saves in this browser.
const ROUTE = '/#/preview/play/mystery';
const dialog = (page: Page) => page.locator('dialog.mystery-dialog[open]');
const target = (page: Page, label: string) => page.locator('.mystery-targets li button').filter({ hasText: label });
const tool = (page: Page, name: string) => page.locator('.mystery-tools button').filter({ hasText: name });

async function begin(page: Page) {
  await page.goto(ROUTE);
  await page.getByRole('button', { name: '조사 시작' }).click();
  await dialog(page).getByRole('button', { name: '다음' }).click();
  await dialog(page).getByRole('button', { name: '조사 시작' }).click();
  await expect(dialog(page)).toHaveCount(0);
}
async function face(page: Page, scene: '북쪽' | '동쪽' | '남쪽' | '서쪽') {
  for (let turns = 0; turns < 4 && (await page.locator('.mystery-nav strong').textContent()) !== scene; turns++)
    await page.getByRole('button', { name: /오른쪽으로 돌기/ }).click();
  await expect(page.locator('.mystery-nav strong')).toHaveText(scene);
}
async function close(page: Page) {
  await dialog(page).getByRole('button', { name: /^(닫기|계속 조사하기)$/ }).last().click();
  await expect(dialog(page)).toHaveCount(0);
}
/** Opens a thing from the target list and closes it again. */
async function look(page: Page, scene: Parameters<typeof face>[1], label: string) {
  await face(page, scene);
  await target(page, label).click();
  await expect(dialog(page)).toBeVisible();
  await close(page);
}
async function enter(page: Page, code: string) {
  for (const digit of code) await dialog(page).locator('.mystery-keys').getByRole('button', { name: digit, exact: true }).click();
  await dialog(page).getByRole('button', { name: '확인' }).click();
}
async function hearEveryone(page: Page) {
  await face(page, '남쪽');
  await target(page, '인물 카드').click();
  for (let heard = 0; heard < 3; heard++) await dialog(page).getByRole('button', { name: '진술 듣기' }).first().click();
  await expect(dialog(page).locator('q')).toHaveCount(3);
  await close(page);
}
async function openDrawer(page: Page) {
  await look(page, '북쪽', '멈춘 시계');
  await look(page, '동쪽', '책상 메모');
  await target(page, '잠긴 서랍').click();
  await enter(page, '0915');
  await expect(dialog(page).locator('.mystery-gains li')).toHaveCount(2);
  await dialog(page).getByRole('button', { name: '읽기' }).click();
  await expect(dialog(page).locator('.mystery-paper')).toContainText('북 3 / 동 1 / 남 4 / 서 2');
  await dialog(page).getByRole('button', { name: '돌아가기' }).click();
  await close(page);
}
async function openSafe(page: Page) {
  await look(page, '서쪽', '기호 책');
  await look(page, '서쪽', '벽 쪽 메모');
  await target(page, '금고').click();
  await enter(page, '427');
  await expect(dialog(page).locator('.mystery-gains li')).toHaveCount(3);
  await close(page);
}
async function deduce(page: Page, person: string, records: string[]) {
  await tool(page, '추리').click();
  await dialog(page).getByRole('radio', { name: person }).click();
  for (const record of records) await dialog(page).getByRole('checkbox', { name: record }).click();
  await dialog(page).getByRole('button', { name: '추리 제출' }).click();
}
async function useFromBag(page: Page, item: string) {
  await tool(page, '가방').click();
  await dialog(page).locator('.mystery-items button').filter({ hasText: item }).click();
  await dialog(page).getByRole('button', { name: '이 아이템 사용하기' }).click();
  await expect(page.locator('.mystery-using')).toContainText(item);
}
const saved = (page: Page) => page.evaluate(() => {
  const key = Object.keys(localStorage).find(name => name.startsWith('yegoom:mystery:v1:preview:ep01:') && !name.endsWith(':records'));
  return key ? JSON.parse(localStorage.getItem(key)!) as { solvedPuzzleIds: string[]; wrongAttempts: Record<string, number>; inventoryIds: string[]; evidenceIds: string[]; status: string; ending: string | null } : null;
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
  await page.getByRole('button', { name: '이어하기' }).click();
  await expect(page.locator('.mystery-nav strong')).toHaveText('동쪽');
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
  expect(await noOverflow(page)).toBe(true);

  // Coming back later shows the same ending; nothing about the finished run changes.
  const finished = await saved(page);
  expect(finished).toMatchObject({ status: 'completed', ending: 'normal' });
  await page.reload();
  await expect(page.locator('.mystery-endings li.is-done')).toHaveCount(1);
  await page.getByRole('button', { name: '결과 보기' }).click();
  await expect(page.locator('.mystery-ending')).toContainText('일반 탈출');
  expect(await saved(page)).toEqual(finished);

  // A new investigation starts clean and keeps the record of the old one.
  await page.getByRole('button', { name: '다시 조사하기' }).click();
  await dialog(page).getByRole('button', { name: '건너뛰기' }).click();
  expect(await saved(page)).toMatchObject({ status: 'playing', solvedPuzzleIds: [], inventoryIds: [] });
  await page.getByRole('button', { name: '나가기', exact: true }).click();
  await expect(page.locator('.mystery-endings li.is-done')).toHaveCount(1);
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
    expect(shape.ratio, `${size.width}px ratio`).toBeCloseTo(4 / 3, 1);
    expect(shape.left).toBeCloseTo(0.4, 2);
    expect(shape.width).toBeCloseTo(0.2, 2);
    expect(shape.top).toBeCloseTo(0.22, 2);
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
    const key = Object.keys(localStorage).find(name => name.startsWith('yegoom:mystery:v1:preview:ep01:'))!;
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
