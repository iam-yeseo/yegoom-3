import { expect, type Page } from '@playwright/test';

/** 내 정보 shows the last five records and folds the rest away. */
export async function openRecords(page: Page) {
  await expect(page.locator('.ledger-card .history-row').first()).toBeVisible();
  const more = page.locator('.ledger-card').getByRole('button', { name: '기록 더 펼치기', exact: true });
  if (await more.count()) await more.click();
}
/** Opens the sheet with the photo and nickname, unless it is open already. */
export async function openEditor(page: Page) {
  const sheet = page.getByRole('dialog', { name: '프로필 사진과 닉네임', exact: true });
  if (!await sheet.count()) await page.getByRole('button', { name: /^프로필 사진과 닉네임/ }).click();
  await expect(sheet).toBeVisible();
  return sheet;
}
/** From 내 정보: the row, then the sheet that asks once more. */
export async function logOut(page: Page) {
  await page.getByRole('button', { name: '로그아웃', exact: true }).click();
  await page.getByRole('dialog', { name: '로그아웃할까요?', exact: true }).getByRole('button', { name: '로그아웃하기', exact: true }).click();
}
