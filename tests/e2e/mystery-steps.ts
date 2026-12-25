import { expect, type Page } from '@playwright/test';

// Steps shared by the 예굼탐정단 browser tests: the preview (mystery.spec.ts) and
// signed-in play against the server (mystery-server.spec.ts) use the same screens.
export const dialog = (page: Page) => page.locator('dialog.mystery-dialog[open]');
export const target = (page: Page, label: string) => page.locator('.mystery-targets li button').filter({ hasText: label });
export const tool = (page: Page, name: string) => page.locator('.mystery-tools button').filter({ hasText: name });

/** Opens a case from the season list by a part of its name. What opens the first case is laid over its card once the progress has been read, so wait for that. */
export const openCase = (page: Page, name: string) => page.getByRole('button', { name }).click();
/** From an episode lobby: starts a new investigation and reads the intro. */
export async function startRun(page: Page) {
  await page.getByRole('button', { name: '조사 시작' }).click();
  await expect(dialog(page)).toBeVisible();
  while (await dialog(page).getByRole('button', { name: '다음' }).count()) await dialog(page).getByRole('button', { name: '다음' }).click();
  await dialog(page).getByRole('button', { name: '조사 시작' }).click();
  await expect(dialog(page)).toHaveCount(0);
}
/** Opens the game at `route`, picks an episode from the season list, starts a new investigation and reads the intro. */
export async function begin(page: Page, route: string, title = '사라진 황금 쿠지') {
  await page.goto(route);
  await openCase(page, title);
  await startRun(page);
}
/** Opens a thing from the target list and leaves its dialog open. */
export async function open(page: Page, scene: '북쪽' | '동쪽' | '남쪽' | '서쪽', label: string) {
  await face(page, scene);
  await target(page, label).click();
  await expect(dialog(page)).toBeVisible();
}
/** Picks one option of a named field in the open dialog. */
export async function choose(page: Page, field: string, option: string) {
  await dialog(page).locator('.mystery-field').filter({ hasText: field }).getByRole('radio', { name: option, exact: true }).click();
}
/** Puts the cards of an order puzzle into the given order with the up buttons, then confirms. */
export async function arrange(page: Page, labels: string[], submit = '순서 확인') {
  for (const [index, label] of labels.entries()) {
    const at = async () => (await dialog(page).locator('.mystery-order li strong').allTextContents()).indexOf(label);
    for (let position = await at(); position > index; position = await at()) await dialog(page).getByRole('button', { name: `${label} 위로` }).click();
  }
  await dialog(page).getByRole('button', { name: submit }).click();
}
/** Reads every record in the notebook that has not been read yet. */
export async function readAll(page: Page) {
  await tool(page, '수첩').click();
  while (await dialog(page).locator('.mystery-records li').filter({ hasText: '안 읽음' }).count()) {
    await dialog(page).locator('.mystery-records li').filter({ hasText: '안 읽음' }).first().getByRole('button').click();
    await dialog(page).getByRole('button', { name: '돌아가기' }).click();
  }
  await close(page);
}
/** Hears all three statements at the statements card of the south wall. */
export async function hearAll(page: Page) {
  await open(page, '남쪽', '진술 카드');
  for (let heard = 0; heard < 3; heard++) await dialog(page).getByRole('button', { name: '진술 듣기' }).first().click();
  await expect(dialog(page).locator('q')).toHaveCount(3);
  await close(page);
}
/** Combines two bag items, starting from the first. */
export async function combine(page: Page, first: string, second: string) {
  await tool(page, '가방').click();
  const item = (name: string) => dialog(page).locator('.mystery-items button').filter({ hasText: name });
  await item(first).click();
  await dialog(page).getByRole('button', { name: '조합', exact: true }).click();
  await item(second).click();
}
/** Fills in the final deduction and submits it. */
export async function accuse(page: Page, person: string, records: string[], reason?: string) {
  await tool(page, '추리').click();
  await dialog(page).getByRole('radio', { name: person }).click();
  for (const record of records) await dialog(page).getByRole('checkbox', { name: record }).click();
  if (reason) await dialog(page).getByRole('radio', { name: reason, exact: true }).click();
  await dialog(page).getByRole('button', { name: '추리 제출' }).click();
}
export async function face(page: Page, scene: '북쪽' | '동쪽' | '남쪽' | '서쪽') {
  for (let turns = 0; turns < 4 && (await page.locator('.mystery-nav strong').textContent()) !== scene; turns++)
    await page.getByRole('button', { name: /오른쪽으로 돌기/ }).click();
  await expect(page.locator('.mystery-nav strong')).toHaveText(scene);
}
export async function close(page: Page) {
  await dialog(page).getByRole('button', { name: /^(닫기|계속 조사하기)$/ }).last().click();
  await expect(dialog(page)).toHaveCount(0);
}
/** Opens a thing from the target list and closes it again. */
export async function look(page: Page, scene: Parameters<typeof face>[1], label: string) {
  await face(page, scene);
  await target(page, label).click();
  await expect(dialog(page)).toBeVisible();
  await close(page);
}
export async function enter(page: Page, code: string) {
  for (const digit of code) await dialog(page).locator('.mystery-keys').getByRole('button', { name: digit, exact: true }).click();
  await dialog(page).getByRole('button', { name: '확인' }).click();
}
export async function hearEveryone(page: Page) {
  await face(page, '남쪽');
  await target(page, '인물 카드').click();
  for (let heard = 0; heard < 3; heard++) await dialog(page).getByRole('button', { name: '진술 듣기' }).first().click();
  await expect(dialog(page).locator('q')).toHaveCount(3);
  await close(page);
}
export async function openDrawer(page: Page) {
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
export async function openSafe(page: Page) {
  await look(page, '서쪽', '기호 책');
  await look(page, '서쪽', '벽 쪽 메모');
  await target(page, '금고').click();
  await enter(page, '427');
  await expect(dialog(page).locator('.mystery-gains li')).toHaveCount(3);
  await close(page);
}
export async function deduce(page: Page, person: string, records: string[]) {
  await tool(page, '추리').click();
  await dialog(page).getByRole('radio', { name: person }).click();
  for (const record of records) await dialog(page).getByRole('checkbox', { name: record }).click();
  await dialog(page).getByRole('button', { name: '추리 제출' }).click();
}
export async function useFromBag(page: Page, item: string) {
  await tool(page, '가방').click();
  await dialog(page).locator('.mystery-items button').filter({ hasText: item }).click();
  await dialog(page).getByRole('button', { name: '이 아이템 사용하기' }).click();
  await expect(page.locator('.mystery-using')).toContainText(item);
}
