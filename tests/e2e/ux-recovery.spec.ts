import { expect, test, type Locator, type Page } from '@playwright/test';
import type { NicknameTag, NotificationsResponse, TagResponse } from '../../shared/types';
import type { StockNewsPage } from '../../shared/stock-types';

const now = '2026-10-30T00:00:00Z';
const failure = { status: 503, json: { error: { code: 'UNAVAILABLE', message: '연결이 끊겼어요.' } } };
test.use({ hasTouch: true, isMobile: true, serviceWorkers: 'block', reducedMotion: 'reduce' });
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(now));
});

async function login(page: Page, origin: string) {
  const response = await page.request.post('/api/auth/login', {
    headers: { Origin: origin, 'CF-Connecting-IP': '192.0.2.181' },
    data: { username: 'siwon', password: 'e2e-only-password-2026' },
  });
  expect(response.status()).toBe(200);
}

function news(headline: string, nextBefore: string | null = null): StockNewsPage {
  return { nextBefore, serverTime: now, news: [
    { id: headline, ticker: null, kind: 'disclosure', headline, body: '공시 본문', publishAt: now, source: 'template', effectBp: null },
  ] };
}

test('changing stock filters retries a failed first page and lets the player retry holdings separately', async ({ page, baseURL }) => {
  await login(page, baseURL!);
  let reads = 0, holdings = 0;
  await page.route('**/api/stock/news**', route => route.fulfill(++reads === 1 ? failure : { json: news('오늘의 공시') }));
  await page.route('**/api/stock', route => route.fulfill(++holdings === 1 ? failure : { json: { stocks: [] } }));
  await page.goto('/#/stock/news');
  await expect(page.getByRole('button', { name: '뉴스 다시 불러오기' })).toBeVisible();
  const disclosure = page.getByRole('radio', { name: '공시' });
  await disclosure.tap();
  await expect(disclosure).toBeChecked();
  await expect(page.getByText('오늘의 공시')).toBeVisible();
  await disclosure.press('ArrowLeft');
  await expect(page.getByRole('radio', { name: '내 주식' })).toBeChecked();
  await page.getByRole('button', { name: '내 주식 다시 불러오기' }).tap();
  await expect(page.getByText('아직 가진 주식이 없어요.')).toBeVisible();
  expect([reads, holdings]).toEqual([2, 2]);
});

test('news retry keeps the visible articles and requests the same page after pagination fails', async ({ page, baseURL }) => {
  await login(page, baseURL!);
  const cursors: (string | null)[] = [];
  await page.route('**/api/stock/news**', route => {
    cursors.push(new URL(route.request().url()).searchParams.get('before'));
    return route.fulfill(cursors.length % 2 ? failure : { json: cursors.length === 2 ? news('첫 공시', 'old') : news('이전 공시') });
  });
  await page.goto('/#/stock/news');
  await page.getByRole('button', { name: '뉴스 다시 불러오기' }).tap();
  await page.getByRole('button', { name: '지난 뉴스 더 보기' }).tap();
  await expect(page.getByRole('alert')).toContainText('연결이 끊겼어요.');
  await expect(page.getByText('첫 공시')).toBeVisible();
  await page.getByRole('button', { name: '지난 뉴스 다시 불러오기' }).tap();
  await expect(page.getByText('이전 공시')).toBeVisible();
  await expect(page.getByText('첫 공시')).toBeVisible();
  expect(cursors).toEqual([null, null, 'old', 'old']);
});

test('alarms retry once on return, support manual retries and retain the earlier list and cursor', async ({ page, baseURL }) => {
  await login(page, baseURL!);
  const cursors: (string | null)[] = [];
  await page.route(/\/api\/notifications(?:\?before=.*)?$/, route => {
    const before = new URL(route.request().url()).searchParams.get('before');
    cursors.push(before);
    if ([1, 2, 4].includes(cursors.length)) return route.fulfill(failure);
    const json: NotificationsResponse = { nextBefore: before ? null : 'old', unread: 0, serverTime: now, notifications: [
      { id: before ? 1 : 2, actorId: null, payload: { kind: 'admin', title: before ? '이전 알림' : '새로운 소식', body: '알림 내용' }, createdAt: now, unread: false },
    ] };
    return route.fulfill({ json });
  });
  await page.goto('/#/notifications');
  const retry = page.getByRole('button', { name: '알림 다시 불러오기' });
  const switchBack = async () => {
    await page.getByRole('tab', { name: '공지' }).tap();
    await page.getByRole('tab', { name: '알림', exact: true }).tap();
  };
  await expect(retry).toBeVisible();
  await switchBack();
  await expect(retry).toBeVisible();
  expect(cursors).toHaveLength(2);
  await retry.tap();
  await expect(page.getByText('새로운 소식')).toBeVisible();
  await switchBack();
  await page.getByRole('button', { name: '더 보기', exact: true }).tap();
  await expect(retry).toBeVisible();
  await expect(page.getByText('새로운 소식')).toBeVisible();
  await retry.tap();
  await expect(page.getByText('이전 알림')).toBeVisible();
  await expect(page.getByText('새로운 소식')).toBeVisible();
  expect(cursors).toEqual([null, null, null, 'old', 'old']);
});

for (const quantity of [1, 2]) test(`equip retry after drawing ${quantity} tag(s) never buys again`, async ({ page, baseURL }) => {
  await login(page, baseURL!);
  const base: TagResponse = await (await page.request.get('/api/shop/tag')).json();
  const draws: NicknameTag[] = ['빛나는', '행복한'].slice(0, quantity).map((text, i) => ({
    text, id: String(i + 1), grade: 'B', payment: 'free', createdAt: now, equipped: false,
  }));
  const purchases: number[] = [], equips: string[] = [];
  const state = (tags: NicknameTag[]): TagResponse => ({
    ...base, free: { ...base.free!, tag: 3 - tags.length },
    tags: { ...base.tags, tags, drawsToday: tags.length, equipped: tags.find(tag => tag.equipped) ?? null },
  });
  await page.route('**/api/shop/tag', route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: state([]) });
    purchases.push(route.request().postDataJSON().quantity ?? 1);
    return route.fulfill({ json: { ...state(draws), draw: draws[0], draws } });
  });
  await page.route('**/api/me/nickname-tag', route => {
    const { tagId } = route.request().postDataJSON();
    equips.push(tagId);
    return route.fulfill(equips.length === 1 ? failure : { json: state(draws.map(tag => ({ ...tag, equipped: tagId === tag.id }))) });
  });
  await page.goto('/#/shop/tag');
  if (quantity === 2) await page.getByRole('button', { name: '수량 늘리기' }).tap();
  await page.getByRole('button', { name: /^뽑기 · 뽑기권/ }).tap();
  await page.getByRole('dialog', { name: '구매 확인' }).getByRole('button', { name: '뽑기', exact: true }).tap();
  const dialog = page.getByRole('dialog', { name: quantity === 1 ? '새 별명 태그를 뽑았어요' : '별명 태그 뽑기 결과' });
  const wear = dialog.getByRole('button', { name: quantity === 1 ? '지금 달기' : /행복한 달기$/ });
  await wear.tap();
  await expect(dialog.getByRole('alert')).toContainText('태그는 보관했어요. 장착을 다시 시도해 주세요.');
  await wear.tap();
  await expect(dialog).toContainText(quantity === 1 ? '지금 달고 있어요.' : '사용 중');
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  expect(purchases).toEqual([quantity]);
  expect(equips).toEqual([String(quantity), String(quantity)]);
});

async function visibleFocus(button: Locator) {
  await expect(button).toBeFocused();
  await expect.poll(() => button.evaluate(node => {
    const rect = node.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
    return rect.width >= 44 && rect.height >= 44 && node.contains(hit) && getComputedStyle(node).outlineStyle !== 'none';
  })).toBe(true);
}

test('a keyboard on a touch device reveals chat controls in both tab directions and Enter activates them', async ({ page }) => {
  await page.goto('/#/preview/chat');
  const line = page.locator('.chat-line', { hasText: '점심에' });
  const react = line.getByRole('button', { name: '반응 남기기' });
  const reply = line.getByRole('button', { name: '답장하기' });
  await react.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await visibleFocus(react);
  await page.keyboard.press('Tab');
  await visibleFocus(reply);
  await page.keyboard.press('Shift+Tab');
  await visibleFocus(react);
  await page.keyboard.press('Enter');
  await expect(page.locator('.chat-menu')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.chat-menu')).not.toBeVisible();
  await react.focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.locator('.chat-replying')).toBeVisible();
  await expect(page.locator('.chat textarea')).toBeFocused();
});
