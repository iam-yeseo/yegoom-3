import { mkdir, readFile } from 'node:fs/promises';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import type { BootstrapResponse, Player } from '../../shared/types';

const MORNING = '2026-10-30T00:00:00Z';
const EVENING = '2026-10-30T09:00:00Z';
const ORIGIN = 'http://localhost:8788';
test.use({ serviceWorkers: 'block' });
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(MORNING));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setExtraHTTPHeaders({ 'CF-Connecting-IP': '192.0.2.25' });
});

async function navigate(page: Page, path: string) {
  await page.evaluate(value => { location.hash = value; }, path);
}
async function signedInSnapshot(page: Page): Promise<BootstrapResponse> {
  const response = await page.request.post('/api/auth/login', {
    // page.setExtraHTTPHeaders applies to the browser page; APIRequestContext
    // must identify its own fixture IP to avoid another suite's login bucket.
    headers: { Origin: ORIGIN, 'CF-Connecting-IP': '192.0.2.25' },
    data: { username: 'yeseo', password: 'e2e-only-password-2026' },
  });
  expect(response.status(), 'isolated fixture login').toBe(200);
  const bootstrap = await page.request.get('/api/bootstrap');
  expect(bootstrap.ok()).toBe(true);
  return bootstrap.json();
}
async function capture(page: Page, name: string, info: TestInfo) {
  await mkdir('docs/screenshots', { recursive: true });
  for (const width of [390, 560]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(() => document.fonts.ready);
    await expect.poll(() => page.locator('img').evaluateAll(images => images
      .filter(image => image.getBoundingClientRect().height > 0)
      .every(image => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0))).toBe(true);
    await page.evaluate(() => Promise.all(document.getAnimations()
      .filter(animation => animation.effect?.getTiming().iterations !== Infinity)
      .map(animation => animation.finished.catch(() => {}))));
    if (await page.locator('.ranking-preview').count()) await page.locator('.ranking-preview').scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
    await page.evaluate(() => {
      scrollTo(0, 0);
      return new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    });
    const path = `docs/screenshots/update-pr3-${name}-${width}.png`;
    await page.screenshot({ path, fullPage: true, animations: 'disabled' });
    await info.attach(`${name}-${width}`, { path, contentType: 'image/png' });
  }
}

type Person = readonly [username: string, displayName: string, weeklyScore: number];
function withPlayers(snapshot: BootstrapResponse, people: readonly Person[]): BootstrapResponse {
  const players = people.map(([username, displayName, weeklyScore]): Player => ({
    id: snapshot.players.find(player => player.username === username)?.id ?? `fixture-${username}`,
    username, displayName, weeklyScore,
    character: snapshot.players.find(player => player.username === username)?.character ?? 'cat', photoVersion: null, tag: null,
  }));
  const me = players.find(player => player.username === snapshot.user.username)!;
  return { ...snapshot, notifications: { unread: 0, recent: [] }, players, dailyScores: [me.weeklyScore, 0, 0, 0, 0, 0, 0],
    user: { ...snapshot.user, displayName: me.displayName, weeklyScore: me.weeklyScore, photoVersion: null } };
}

test('the home rank chip covers every tie case and share competition ranks with ranking labels', async ({ page }, info) => {
  test.setTimeout(60000);
  const snapshot = await signedInSnapshot(page);
  const cases: { name: string; people: Person[]; chip: string }[] = [
    { name: 'sole first, one runner-up', people: [['yeseo', '예서', 30], ['siwon', '시원', 18]], chip: '주간 1위 · 2위와 12점 차' },
    { name: 'sole first, tied runners-up', people: [['yeseo', '예서', 30], ['siwon', '시원', 18], ['min', '민', 18]], chip: '주간 1위 · 2위와 12점 차' },
    { name: 'only player', people: [['yeseo', '예서', 30]], chip: '주간 1위' },
    { name: 'two joint leaders', people: [['yeseo', '예서', 30], ['siwon', '시원', 30], ['min', '민', 10]], chip: '주간 공동 1위' },
    { name: 'three joint leaders', people: [['yeseo', '예서', 30], ['siwon', '시원', 30], ['min', '민', 30]], chip: '주간 공동 1위' },
    { name: 'four joint leaders', people: [['yeseo', '예서', 30], ['siwon', '시원', 30], ['min', '민', 30], ['jun', '준', 30]], chip: '주간 공동 1위' },
    { name: 'all zero', people: [['yeseo', '예서', 0], ['siwon', '시원', 0], ['min', '민', 0]], chip: '아직 이번 주 점수가 없어요' },
    { name: 'sole second', people: [['yeseo', '예서', 22], ['min', '민', 30], ['siwon', '시원', 10]], chip: '주간 2위 · 1위까지 8점' },
    { name: 'joint second', people: [['yeseo', '예서', 22], ['siwon', '시원', 22], ['min', '민', 30]], chip: '주간 공동 2위 · 1위까지 8점' },
    { name: 'below joint leaders', people: [['yeseo', '예서', 22], ['min', '민', 30], ['siwon', '시원', 30]], chip: '주간 3위 · 1위까지 8점' },
  ];
  let payload = snapshot;
  await page.route('**/api/bootstrap', route => route.fulfill({ json: payload }));
  // The ranking screen reads its own period response (PR 8); mirror the same fixture.
  await page.route('**/api/ranking?**', route => route.fulfill({ json: {
    period: 'week', range: { start: '2026-10-26', end: '2026-11-01' },
    standings: payload.players.map(player => ({ userId: player.id, username: player.username, displayName: player.displayName,
      photoVersion: player.photoVersion, character: player.character, score: player.weeklyScore }))
      .sort((a, b) => b.score - a.score), // stable: same tie order as the mocked bootstrap
    buckets: ['월', '화', '수', '목', '금', '토', '일'].map((label, index) => ({ key: String(index), label, score: index === 4 ? payload.user.weeklyScore : 0, current: index === 4, future: index > 4 })),
    history: [], nextBefore: null, serverTime: MORNING,
  } }));
  for (const scenario of cases) {
    await test.step(scenario.name, async () => {
      payload = withPlayers(snapshot, scenario.people);
      await page.goto('/');
      await expect(page.locator('.room-name')).toHaveText('예서님');
      await expect(page.locator('.home h1')).toHaveText('이번 주 점수');
      await expect(page.locator('.home h1')).toHaveCount(1);
      await expect(page.locator('.rank-chip')).toHaveText(scenario.chip);
      const sorted = [...scenario.people].sort((a, b) => b[2] - a[2]);
      await expect(page.locator('.ranking-preview-main strong')).toHaveText(sorted.map(person => person[1]));
      if (scenario.name === 'two joint leaders') {
        await expect(page.locator('.ranking-preview-rank')).toHaveText(['1', '1', '3']);
        await capture(page, 'joint-first', info);
        await page.locator('.rank-chip').click();
        await expect(page).toHaveURL(/#\/ranking$/);
        await expect(page.locator('.podium-name')).toHaveText(['시원', '예서', '민']);
        await expect(page.locator('.podium-rank')).toHaveText(['1위', '1위', '3위']);
        await expect(page.locator('.daily-card .tab-card-head span')).toHaveText('예서');
        await capture(page, 'ranking', info);
      }
    });
  }
});

test('PC 공동 3위가 목록에도 남고 세 명 이하일 때는 빈 목록이 없다', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 540 });
  const snapshot = await signedInSnapshot(page);
  const players: Person[] = [['siwon', '시원', 30], ['min', '민', 20], ['soeun', '소은', 10], ['yeseo', '예서', 10]];
  let payload = withPlayers(snapshot, players);
  await page.route('**/api/bootstrap', route => route.fulfill({ json: payload }));
  await page.route('**/api/ranking?**', route => route.fulfill({ json: {
    period: 'week', range: { start: '2026-10-26', end: '2026-11-01' },
    standings: payload.players.map(p => ({ ...p, userId: p.id, score: p.weeklyScore })),
    buckets: [], history: [], nextBefore: null, serverTime: MORNING,
  } }));
  await page.goto('/#/ranking');
  const panel = page.locator('.pc-standings');
  await expect(panel.locator('.podium-rank')).toHaveText(['2위', '1위', '3위']);
  await expect(panel.locator('.place-row b')).toHaveText(['3']);
  await expect(panel.locator('.place-row[aria-current] strong')).toHaveText('예서나');
  for (const count of [3, 2, 1]) {
    payload = withPlayers(snapshot, players.slice(-count));
    await page.reload();
    await expect(panel.locator('.podium-place')).toHaveCount(count);
    await expect(panel.locator('.podium-place[aria-current] .podium-name')).toHaveText('예서');
    await expect(panel.locator('.ranking-table')).toHaveCount(0);
  }
});

test('home identity uses the current profile photo and truncates a long nickname beside the bell', async ({ page }) => {
  const snapshot = await signedInSnapshot(page);
  const photo = `data:image/webp;base64,${(await readFile('tests/fixtures/photo-square.webp')).toString('base64')}`;
  const uploaded = await page.request.put('/api/me/photo', { headers: { Origin: ORIGIN },
    data: { photo, expectedUserId: snapshot.user.id } });
  expect(uploaded.ok()).toBe(true);
  try {
    const latest = await (await page.request.get('/api/bootstrap')).json() as BootstrapResponse;
    const longName = '가나다라마바사아자차';
    const payload = { ...latest, user: { ...latest.user, displayName: longName, gold: 123456789 },
      players: latest.players.map(player => player.id === latest.user.id ? { ...player, displayName: longName } : player) };
    await page.route('**/api/bootstrap', route => route.fulfill({ json: payload }));
    for (const now of [MORNING, EVENING]) {
      await page.clock.setFixedTime(new Date(now));
      await page.goto('/');
      const avatar = page.locator('.room-identity img.avatar-photo');
      await expect(avatar).toHaveAttribute('src', `/api/users/${latest.user.id}/photo?v=${latest.user.photoVersion}`);
      await expect(avatar).toHaveAttribute('alt', `${longName}님 프로필 사진`);
      for (const width of [390, 560]) {
        await page.setViewportSize({ width, height: 900 });
        await page.evaluate(() => document.fonts.ready);
        const layout = await page.locator('.room-top').evaluate(top => {
          const identity = top.querySelector('.room-identity')!.getBoundingClientRect();
          const name = top.querySelector('.room-name')!;
          const bell = top.querySelector('.room-bell')!.getBoundingClientRect();
          const avatar = top.querySelector('.avatar')!.getBoundingClientRect();
          const words = document.createRange(); words.selectNodeContents(name);
          // The gold sits under the name; the bell keeps the corner.
          return { separated: identity.right <= bell.left, gold: top.querySelector('.room-gold')!.textContent,
            avatarWidth: avatar.width,
            whole: words.getBoundingClientRect().right <= top.querySelector('.room-chat')!.getBoundingClientRect().left,
            documentOverflow: document.documentElement.scrollWidth > innerWidth };
        });
        expect(layout.separated).toBe(true);
        expect(layout.gold).toContain('123,456,789G');
        expect(layout.avatarWidth).toBe(36);
        expect(layout).toMatchObject({ whole: true, documentOverflow: false });
      }
    }
  } finally {
    const removed = await page.request.delete('/api/me/photo', { headers: { Origin: ORIGIN }, data: { expectedUserId: snapshot.user.id } });
    expect(removed.ok()).toBe(true);
  }
});

test('morning and evening previews retain honorific sentences, plain ranking labels and whole to-do times without APIs', async ({ page }, info) => {
  const requests: string[] = [];
  await page.route('**/api/**', route => { requests.push(route.request().url()); return route.abort(); });
  for (const [name, now] of [['morning-home', MORNING], ['evening-home', EVENING]]) {
    await page.clock.setFixedTime(new Date(now));
    await page.goto('/#/preview');
    await expect(page.locator('.room-name')).toHaveText('yeseo님');
    await expect(page.locator('.home h1')).toHaveText('이번 주 점수');
    await expect(page.locator('.rank-chip')).toHaveText('주간 2위 · 1위까지 72점');
    await expect(page.locator('.ranking-preview-main strong')).toHaveText(['siwon', 'yeseo', 'min', 'soeun']);
    await expect(page.locator('.room-identity .avatar')).toHaveCount(1);
    await expect(page.locator('.room-identity .character')).toHaveCount(1);
    for (const width of [390, 560]) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate(() => document.fonts.ready);
      const times = await page.locator('.todo-text small').evaluateAll(elements => elements.map(element => {
        const range = document.createRange(); range.selectNodeContents(element);
        const lines = new Set(Array.from(range.getClientRects()).filter(rect => rect.width > 0).map(rect => Math.round(rect.top)));
        const box = element.getBoundingClientRect();
        const card = element.closest('.card')!.getBoundingClientRect();
        return { text: element.textContent, lines: lines.size, contained: box.left >= card.left && box.right <= card.right };
      }));
      expect(times.some(time => /\d+시( \d+분)? 마감/.test(time.text ?? ''))).toBe(true);
      for (const time of times) expect(time).toMatchObject({ lines: 1, contained: true });
    }
    await capture(page, name, info);
    await navigate(page, '/preview/ranking');
    await expect(page.locator('.podium-name')).toHaveText(['yeseo', 'siwon', 'min']);
    await expect(page.locator('.daily-card .tab-card-head span')).toHaveText('yeseo');
    await expect(page.locator('.last-week .place-row strong')).toHaveText(['siwon', 'yeseo', 'min', 'soeun']);
  }
  expect(requests).toEqual([]);
});

test('PC 홈의 할 일이 0개와 1개면 한 줄 높이로 줄고 3개면 아래 카드를 밀어낸다', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const snapshot = await signedInSnapshot(page);
  let count = 0;
  await page.route('**/api/bootstrap', route => route.fulfill({ json: {
    ...snapshot, lottoNotice: null, launchGift: { available: false, claimed: true },
    gamesOff: ['catchmind', 'vault', 'quiz', 'snack', 'toilet', 'yacht', 'bingo'],
    attendance: { ...snapshot.attendance, claimed: count === 0, canClaim: count > 0, cycleDay: 3 },
    // Another test may have revealed a game of the day already, and a revealed game is nothing to do.
    games: snapshot.games.map((game, index) => ({
      ...game, phase: 'open', dayOff: null, canPredict: false, canEditAnswer: index < count - 1, answerEntered: false,
    })),
  } }));
  const card = page.getByRole('region', { name: '지금 할 일', exact: true });
  for (count of [0, 1, 3]) {
    await page.goto('/');
    await expect(card.locator('.home-note')).toHaveText(count + '개');
    await page.evaluate(() => document.fonts.ready);
    if (!count) await expect(card.locator('.todo-empty')).toContainText('오늘 할 일을 다 했어요');
    await expect(card.locator('.todo-list li')).toHaveCount(count);
    const rect = (await card.boundingBox())!;
    expect(rect.height).toBeCloseTo(count === 3 ? 276 : 140, 0);
    const rank = (await page.locator('.pc-rail .home-section:has(.ranking-preview)').boundingBox())!;
    expect(rank.y).toBeCloseTo(rect.y + rect.height + 20, 0);
  }
});
