import { expect, type Page } from '@playwright/test';

// Steps shared by the 예굼탐정단 browser tests: the preview (mystery.spec.ts) and
// signed-in play against the server (mystery-server.spec.ts) use the same screens.
export const dialog = (page: Page) => page.locator('dialog.mystery-dialog[open]');
export const target = (page: Page, label: string) => page.locator('.mystery-targets li button').filter({ hasText: label });
export const tool = (page: Page, name: string) => page.locator('.mystery-tools button').filter({ hasText: name });

/** Opens the game at `route`, starts a new investigation and reads the intro. */
export async function begin(page: Page, route: string) {
  await page.goto(route);
  await page.getByRole('button', { name: '조사 시작' }).click();
  await dialog(page).getByRole('button', { name: '다음' }).click();
  await dialog(page).getByRole('button', { name: '조사 시작' }).click();
  await expect(dialog(page)).toHaveCount(0);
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
