import { expect, test, type Page } from '@playwright/test';
import { DEFAULT_PUSH_PREFERENCES, type PushSettingsResponse } from '../../shared/push';

test.use({ serviceWorkers: 'block' });
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

const panel = (page: Page) => page.getByRole('dialog', { name: '알림 설정', exact: true });
const toggle = (page: Page, name: string) => panel(page).getByRole('switch', { name, exact: true });
const device = (page: Page) => toggle(page, '이 기기에서 알림 받기');
const save = (page: Page) => panel(page).getByRole('button', { name: '알림 설정 저장' });
const row = (page: Page) => page.getByRole('button', { name: /^알림 설정/ }).first();
const expand = (page: Page) => row(page).click();
const fold = (page: Page) => panel(page).getByRole('button', { name: '닫기', exact: true }).click();

// No device prompt, network subscription or production endpoint in this suite.
async function mockBrowser(page: Page, mode: 'ios' | 'unsupported' | 'denied' | 'old-worker' | 'supported' = 'supported') {
  await page.addInitScript(mode => {
    let active = false;
    const subscription = {
      toJSON: () => ({ endpoint: 'https://push.example.invalid/device', keys: { auth: 'test-auth', p256dh: 'test-key' } }),
      unsubscribe: async () => { active = false; localStorage.setItem('removed', 'yes'); return true; },
    };
    const registration = {
      active: { postMessage: ({ type }: { type: string }, ports: MessagePort[]) => {
        if (type === 'push-ready' && mode !== 'old-worker') ports[0].postMessage(true);
      } },
      pushManager: {
        getSubscription: async () => active ? subscription : null,
        subscribe: async ({ userVisibleOnly }: PushSubscriptionOptionsInit) => {
          if (!userVisibleOnly) throw new Error('visible pushes only');
          active = true;
          return subscription;
        },
      },
    };
    Object.defineProperty(navigator, 'serviceWorker', { value: {
      getRegistration: async () => registration, register: async () => registration, addEventListener() {},
    } });
    if (mode === 'ios') Object.defineProperty(navigator, 'userAgent', { value: 'iPhone' });
    if (mode === 'unsupported') Object.defineProperty(window, 'PushManager', { value: undefined });
    const notification = {
      permission: mode === 'denied' ? 'denied' : 'default',
      requestPermission: async () => {
        localStorage.setItem('prompt', navigator.userActivation.isActive ? 'on tap' : 'unsolicited');
        return notification.permission = 'granted';
      },
    };
    Object.defineProperty(window, 'Notification', { value: notification });
  }, mode);
}

async function mockProfile(page: Page, defaults: Partial<PushSettingsResponse> = {}) {
  const state: PushSettingsResponse = { subscribed: false, publicKey: 'AQID', preferences: DEFAULT_PUSH_PREFERENCES, ...defaults };
  const calls: string[] = [];
  const user = { id: 'push-user', username: 'min', displayName: '민', role: 'player', gold: 100, weeklyScore: 5, character: 'cat' };
  await page.route('**/api/**', async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === '/api/bootstrap') return route.fulfill({ json: {
      user, players: [user], ledger: [], posts: [], settings: [], notifications: { recent: [], unread: 0 },
      attendance: { today: '2026-12-16', monthCount: 1 }, serverTime: new Date().toISOString(),
    } });
    if (!path.startsWith('/api/push')) return route.fulfill({ status: 404, body: '{}' });
    calls.push(path);
    expect(request.headers()['x-expected-user-id']).toBe(user.id);
    if (path === '/api/push/subscribe') {
      expect(request.postDataJSON().subscription.keys.auth).toBe('test-auth');
      state.subscribed = true;
    }
    if (path === '/api/push/unsubscribe') state.subscribed = false;
    if (path === '/api/push/settings') state.preferences = request.postDataJSON().preferences;
    await route.fulfill({ json: state });
  });
  await page.goto('/#/profile');
  await expand(page);
  await expect(device(page)).toBeVisible();
  return { state, calls };
}

test('preview is local, all ten topics and overnight quiet hours fit a narrow phone', async ({ page }, info) => {
  await mockBrowser(page);
  const requests: string[] = [];
  page.on('request', request => { if (new URL(request.url()).pathname.startsWith('/api/')) requests.push(request.url()); });
  await page.goto('/#/preview/profile');
  await expand(page);
  await device(page).click();
  await expect(device(page)).toBeChecked();
  await expect(panel(page).getByRole('switch')).toHaveCount(12);
  await expect(toggle(page, '벼락퀴즈')).toBeChecked();
  await expect(panel(page)).toContainText('문제가 열릴 때와 내가 푼 문제의 결과가 나올 때 모두 알려드려요');
  await expect(toggle(page, '야추다이스')).toBeChecked();
  await expect(toggle(page, '게임 결과')).not.toBeChecked();
  await expect(page.getByLabel('방해 금지 시작')).toHaveValue('23:00');
  await expect(page.getByLabel('방해 금지 종료')).toHaveValue('08:00');
  for (const width of [320, 390, 560]) {
    await page.setViewportSize({ width, height: 970 });
    await page.evaluate(() => document.fonts.ready);
    await panel(page).evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
    expect(await panel(page).evaluate(node => node.scrollWidth <= node.clientWidth)).toBeTruthy();
    await info.attach(`push-settings-${width}`, { body: await panel(page).screenshot({ animations: 'disabled' }), contentType: 'image/png' });
  }
  await page.getByLabel('방해 금지 시작').fill('08:00');
  await expect(panel(page).getByRole('alert')).toContainText('서로 다른 시각');
  await expect(save(page)).toBeDisabled();
  await toggle(page, '방해 금지').click();
  await expect(page.getByLabel('방해 금지 시작')).toHaveCount(0);
  await save(page).click();
  await expect(panel(page)).toContainText('미리보기에만 적용했어요');
  expect(requests).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem('prompt'))).toBeNull();
});

test('only a tap registers this device, account changes save separately and survive unsubscribe', async ({ page }) => {
  await mockBrowser(page);
  const { state, calls } = await mockProfile(page);
  expect(calls).toEqual(['/api/push']);
  expect(await page.evaluate(() => localStorage.getItem('prompt'))).toBeNull();
  await device(page).click();
  await expect(device(page)).toBeChecked();
  expect(await page.evaluate(() => localStorage.getItem('prompt'))).toBe('on tap');
  await toggle(page, '야추다이스').click();
  await toggle(page, '당첨·보상').click();
  await page.getByLabel('방해 금지 시작').fill('11:30');
  await page.getByLabel('방해 금지 종료').fill('13:15');
  await save(page).click();
  await expect(panel(page)).toContainText('알림 설정을 저장했어요');
  expect(state.preferences).toMatchObject({ quietStart: '11:30', quietEnd: '13:15', categories: { yacht: false, bingo: true, rewards: true } });
  await device(page).click();
  await expect(device(page)).not.toBeChecked();
  await expect(device(page)).toBeEnabled();
  expect(await page.evaluate(() => localStorage.getItem('removed'))).toBe('yes');
  expect(calls).toEqual(['/api/push', '/api/push/subscribe', '/api/push/settings', '/api/push/unsubscribe']);
  await fold(page);
  await expect(row(page)).toHaveText('알림 설정꺼짐');
  await expand(page);
  await expect(toggle(page, '야추다이스')).not.toBeChecked();
  await expect(toggle(page, '당첨·보상')).toBeChecked();
});

test('missing local subscription detaches this session without re-enabling or asking for permission', async ({ page }) => {
  await mockBrowser(page);
  const { calls } = await mockProfile(page, { subscribed: true });
  expect(calls).toEqual(['/api/push', '/api/push/unsubscribe']);
  await expect(device(page)).not.toBeChecked();
  expect(await page.evaluate(() => localStorage.getItem('prompt'))).toBeNull();
});

test('a failed account save keeps the draft for retry, even across a device change', async ({ page }) => {
  await mockBrowser(page);
  const { state } = await mockProfile(page);
  await page.route('**/api/push/settings', route => route.fulfill({
    status: 503, json: { error: { message: '잠시 후 다시 저장해 주세요.' } },
  }), { times: 1 });
  await toggle(page, '빙고 플러스').click();
  await toggle(page, '방해 금지').click();
  await save(page).click();
  await expect(panel(page).getByRole('alert')).toContainText('다시 저장');
  await device(page).click();
  await expect(device(page)).toBeChecked();
  await expect(toggle(page, '빙고 플러스')).not.toBeChecked();
  expect(state.preferences.categories.bingo).toBe(true);
  await save(page).click();
  await expect(panel(page)).toContainText('알림 설정을 저장했어요');
  expect(state.preferences).toMatchObject({ quietEnabled: false, categories: { bingo: false } });
});

for (const [mode, message] of [
  ['ios', '홈 화면에 추가'], ['unsupported', '지원하지 않아요'], ['denied', '알림이 차단'],
  ['old-worker', '창을 모두 닫고'], ['supported', '푸시 알림을 준비 중'],
] as const) {
  test(`device guidance without a permission prompt — ${mode}`, async ({ page }) => {
    await mockBrowser(page, mode);
    const { calls } = await mockProfile(page, mode === 'supported' ? { publicKey: null } : {});
    await expect(device(page)).toBeDisabled();
    await expect(panel(page)).toContainText(message);
    await expect(toggle(page, '야추다이스')).toBeEnabled();
    expect(calls).toEqual(['/api/push']);
    expect(await page.evaluate(() => localStorage.getItem('prompt'))).toBeNull();
  });
}
