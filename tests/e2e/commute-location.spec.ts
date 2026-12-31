import { expect, test } from '@playwright/test';

test.use({ serviceWorkers: 'block', reducedMotion: 'reduce' });

test('the office form is separate from tomorrow’s rules and validates coordinates locally in preview', async ({ page }) => {
  const requests: string[] = [];
  await page.route('**/api/**', route => { requests.push(route.request().url()); return route.abort(); });
  await page.goto('/#/preview/admin');

  const card = page.getByRole('region', { name: '출근시간 운영 설정', exact: true });
  await card.getByRole('button', { name: /규칙/ }).click();
  await expect(card.getByText('출근시간 마감은 고정이에요')).toBeVisible();
  await expect(card.getByRole('radio', { name: /오늘부터 적용/ })).toBeDisabled();
  await expect(card.getByRole('radio', { name: /내일부터 적용/ })).toBeChecked();
  const open = card.getByRole('button', { name: '회사 위치 설정' });
  await open.click();
  await expect(page).toHaveURL(/#\/preview\/admin\/commute-location$/);
  await expect(page.getByText('미등록', { exact: true })).toBeVisible();
  await expect(page.getByText('반경 150m')).toBeVisible();
  const save = page.getByRole('button', { name: '회사 위치 저장' });
  const latitude = page.getByLabel('위도', { exact: true });
  const longitude = page.getByLabel('경도', { exact: true });
  await expect(save).toBeDisabled();
  await latitude.fill('91');
  await longitude.fill('0');
  await expect(save).toBeDisabled();
  await latitude.fill('-1.25');
  await longitude.fill('181');
  await expect(save).toBeDisabled();
  await longitude.fill('0');
  await save.click();
  await expect(page.getByText('등록 완료', { exact: true })).toBeVisible();
  await expect(save).toBeDisabled();

  await page.getByRole('button', { name: /뒤로/ }).first().click();
  await open.click();
  await expect(latitude).toHaveValue('-1.25');
  await expect(longitude).toHaveValue('0');
  await page.reload();
  await expect(page.getByText('미등록', { exact: true })).toBeVisible();
  expect(requests).toEqual([]);
});
