import { expect, test } from '@playwright/test';
import { previewGame } from '../../src/sample';

test.use({ serviceWorkers: 'block', reducedMotion: 'reduce', viewport: { width: 320, height: 740 } });

test('only a device location failure enables manual arrival, which sends no coordinates or time', async ({ page }) => {
  const roundDate = '2026-11-03';
  const user = { id: 'author', username: 'soeun', displayName: '소은', role: 'player', gold: 100, weeklyScore: 0, character: 'sheep' };
  let game = { ...previewGame('commute', undefined, 'author'), roundDate };
  const receipts: unknown[] = [];
  await page.addInitScript(() => {
    let attempt = 0;
    Object.defineProperty(navigator, 'geolocation', { value: {
      getCurrentPosition(ok: PositionCallback, denied: PositionErrorCallback) {
        if (attempt++ === 0) ok({ coords: { latitude: 0, longitude: 0 } } as GeolocationPosition);
        else denied({ code: 1 } as GeolocationPositionError);
      },
    } });
  });
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/bootstrap') return route.fulfill({ json: {
      user, players: [user], games: [game], ledger: [], noticesRead: [], posts: [], settings: [], notifications: { recent: [], unread: 0 },
      attendance: { today: roundDate, monthCount: 1 }, serverTime: roundDate + 'T08:30:12+09:00',
    } });
    if (path.endsWith('/history')) return route.fulfill({ json: { history: [] } });
    if (path.endsWith('/location')) return route.fulfill({ status: 409, json: { error: { message: '회사 위치 미등록' } } });
    if (!path.endsWith('/arrive')) return route.fulfill({ status: 404, body: '{}' });
    receipts.push(route.request().postDataJSON());
    game = { ...game, answer: '08:30:12', answerEntered: true, arrivalMethod: 'manual', canEditAnswer: false, canTakeLeave: false, canReveal: true };
    return route.fulfill({ json: { game } });
  });
  await page.goto('/#/game/commute');
  await expect(page.getByText('회사 위치 미등록')).toBeVisible();
  const manual = page.getByRole('button', { name: '수동 출근', exact: true });
  await expect(manual).toHaveCount(0);
  await page.getByRole('button', { name: '위치 다시 확인' }).click();
  await manual.click();
  await page.getByRole('dialog').getByRole('button', { name: '취소' }).click();
  expect(receipts).toEqual([]);
  await manual.click();
  await page.getByRole('button', { name: '수동 출근 확정' }).click();
  await expect(page.getByText('수동 확정', { exact: true })).toBeVisible();
  await expect(page.getByText('비공개', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /오늘은 쉬어요/ })).toHaveCount(0);
  expect(receipts).toEqual([{ roundDate, method: 'manual' }]);
});

test('preview leave requires confirmation and keeps previous rounds accessible', async ({ page }) => {
  await page.goto('/#/preview/game/commute/author');
  const leave = page.getByRole('button', { name: /오늘은 쉬어요.*연차/ });
  await leave.click();
  const dialog = page.getByRole('dialog', { name: '오늘은 쉬어 갈까요?' });
  await dialog.getByRole('button', { name: '취소' }).click();
  await expect(page.getByRole('button', { name: '출근했어요' })).toBeEnabled();
  await leave.click();
  await dialog.getByRole('button', { name: '오늘은 쉬어요' }).click();
  await expect(page.getByRole('region', { name: '휴무' })).toContainText('이미 받은 참여 보상은 그대로예요');
  await expect(page.getByRole('button', { name: '출근했어요' })).toHaveCount(0);
  await expect(page.getByText('다음 게임까지', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '지난 결과 더 펼치기' }).click();
  await expect(page.getByRole('region', { name: '지난 결과' })).toContainText('수동 확정');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
});

test('an open commute screen fetches the result at 18:00 without a reload', async ({ page }) => {
  const user = { id: 'viewer', username: 'min', displayName: '민', role: 'player', gold: 100, weeklyScore: 0, character: 'moon' };
  const result = previewGame('commute', undefined, 'result');
  // The result preview uses the next working day on weekends and holidays.
  // Serve that same round before 18:00, too.
  const game = { ...previewGame('commute'), roundDate: result.roundDate, dayOff: null };
  let ready = false;
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/history')) return route.fulfill({ json: { history: [] } });
    if (!path.startsWith('/api/bootstrap')) return route.fulfill({ status: 404, body: '{}' });
    return route.fulfill({ json: {
      user, players: [user], noticesRead: [], posts: [], settings: [], ledger: [], notifications: { recent: [], unread: 0 },
      attendance: { today: game.roundDate, monthCount: 1 },
      games: [ready ? result : { ...game, phase: 'closed', canPredict: false }],
      serverTime: game.roundDate + (ready ? 'T18:00:00+09:00' : 'T17:59:58+09:00'),
    } });
  });
  await page.goto('/#/game/commute');
  await expect(page.getByText('정답 공개까지', { exact: true })).toBeVisible();
  ready = true;
  await expect(page.getByText('결과 공개', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('GPS 확인', { exact: true }).first()).toBeVisible();
});
