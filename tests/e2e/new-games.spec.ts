import { mkdir } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

// Curling, the penalty shoot-out and bingo in the serverless preview: each is
// opened from the home screen and played with real pointer input.
test.use({ serviceWorkers: 'block' });

/** Drags from a point on the 360x560 stage, fast enough to count as a swipe. */
async function swipe(page: Page, from: [number, number], by: [number, number]) {
  const box = (await page.locator('.arcade-stage canvas').boundingBox())!;
  const at = (x: number, y: number) => [box.x + x / 360 * box.width, box.y + y / 560 * box.height] as const;
  const [x, y] = at(...from);
  await page.mouse.move(x, y); await page.mouse.down();
  // Send one interpolated pointer movement. Sleeping between individual
  // browser round trips can turn a genuine flick into a stalled release.
  await page.mouse.move(x + by[0] * box.width / 360, y + by[1] * box.height / 560, { steps: 4 });
  await page.mouse.up();
}
async function open(page: Page) {
  await page.route('**/api/**', route => route.abort());
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/preview/games');
  await mkdir('docs/screenshots', { recursive: true });
}

test('the bungeo lab is marked in the 게임 tab, closes at 23:50 KST and reopens at midnight', async ({ page }) => {
  const calls: string[] = [];
  page.on('request', request => { if (new URL(request.url()).pathname.startsWith('/api/')) calls.push(request.url()); });
  await page.clock.setFixedTime(new Date('2026-12-14T14:49:00Z'));
  await open(page);
  const tile = page.locator('.home-tile', { hasText: '붕어빵' });
  await expect(tile).toContainText('실험실');
  await page.clock.setFixedTime(new Date('2026-12-14T14:50:00Z'));
  await page.goto('/#/preview');
  // Home shows its name alone.
  await expect(tile).toHaveText('붕어빵');
  await page.goto('/#/preview/games');
  await expect(tile).toContainText('영업 마감');
  await page.clock.setFixedTime(new Date('2026-12-14T15:00:00Z'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(tile).toContainText('실험실');
  await page.goto('/#/preview');
  await tile.click();
  await expect(page).toHaveURL(/#\/preview\/play\/bungeo$/);
  await expect(page.getByRole('navigation', { name: '주요 메뉴' })).toBeHidden();
  await expect(page.getByRole('heading', { name: /붕어빵 타이쿤/ })).toBeVisible();
  await expect(page.getByRole('region', { name: '내 붕어빵 가게' })).toContainText('실험실 · 실제 골드 아님');
  expect(calls).toEqual([]);
});

test('curling: the tile opens the sheet, a direction is chosen and a swipe slides the stone', async ({ page }) => {
  await open(page);
  const tile = page.locator('.home-tile', { hasText: '컬링' });
  await expect(tile).toContainText('도전 가능');
  await tile.click();
  await expect(page).toHaveURL(/#\/preview\/play\/curling$/);
  await expect(page.getByRole('button', { name: '엔드 시작하기' })).toBeVisible();
  await page.getByRole('button', { name: '연습', exact: true }).click();
  const shell = page.getByRole('region', { name: '컬링 연습' });
  await expect(shell).toBeVisible();
  // The stage keeps its shape and the controls stay on screen.
  const stage = (await page.locator('.arcade-stage canvas').boundingBox())!;
  expect(stage.width / stage.height).toBeCloseTo(360 / 560, 2);
  expect(stage.y + stage.height).toBeLessThanOrEqual(844);
  // Tapping the ice turns the aim; the arrows nudge it.
  await expect(shell.locator('.arcade-aim b')).toHaveText('가운데');
  await page.mouse.click(stage.x + stage.width * 0.7, stage.y + stage.height * 0.3);
  await expect(shell.locator('.arcade-aim b')).toContainText('오른쪽');
  const aimed = await shell.locator('.arcade-aim b').innerText();
  await shell.getByRole('button', { name: '방향을 왼쪽으로' }).click();
  await expect(shell.locator('.arcade-aim b')).not.toHaveText(aimed);
  await swipe(page, [180, 492], [0, -170]);
  await expect(shell.locator('.arcade-stage')).toHaveAttribute('data-mode', 'sliding');
  // Rubbing the ice while the stone slides sweeps it on.
  await expect(shell.locator('.curling-sweep')).toContainText('문지르면');
  await page.mouse.move(stage.x + stage.width * 0.5, stage.y + stage.height * 0.5); await page.mouse.down();
  // Sweeping is shown only while the pointer is moving. Observe it during
  // the rub, before the short hold timer can expire on a busy browser.
  const rubIce = async () => {
    for (let rub = 0; rub < 10; rub++) {
      await page.mouse.move(stage.x + stage.width * (rub % 2 ? 0.58 : 0.42), stage.y + stage.height * 0.5, { steps: 2 });
    }
  };
  await Promise.all([
    expect(shell.locator('.arcade-stage')).toHaveAttribute('data-sweeping', 'true'),
    expect(shell.locator('.curling-sweep')).toContainText('쓱쓱'),
    rubIce(),
  ]);
  await page.mouse.up();
  // Once it stops the result is named and the next stone is ready.
  await expect(shell.locator('.arcade-callout strong')).toBeVisible({ timeout: 12000 });
  await expect(shell.locator('.arcade-practice-stats')).toContainText('2/5');
  await expect(shell.locator('.arcade-meter b')).not.toHaveText('—');
  await page.screenshot({ path: 'docs/screenshots/curling-play-390.png' });
  await shell.getByRole('button', { name: '나가기' }).click();
  await expect(shell).toBeHidden();
});

test('curling: an official end is recorded after the fifth stone and uses this slot\'s chance', async ({ page }) => {
  // Hold the official slot steady while the real pointer and animation clocks run.
  await page.clock.setFixedTime(new Date('2026-12-15T03:00:00Z'));
  await open(page);
  await page.goto('/#/preview/play/curling');
  await page.getByRole('button', { name: '엔드 시작하기' }).click();
  const shell = page.getByRole('region', { name: '컬링 공식 도전' });
  await expect(shell.locator('.play-progress')).toContainText('0/5');
  for (let stone = 1; stone <= 5; stone++) {
    await expect(shell.locator('.arcade-stage')).toHaveAttribute('data-mode', 'ready', { timeout: 12000 });
    await swipe(page, [180, 492], [0, -170]);
    await expect(shell.locator('.play-progress')).toContainText(`${stone}/5`, { timeout: 12000 });
  }
  const result = page.locator('.play-result-dialog');
  await expect(result).toBeVisible();
  await expect(result.locator('.play-result-status')).toHaveText('기록했어요');
  await result.getByRole('button', { name: '확인' }).click();
  await expect(page.locator('.set-lobby-card')).toContainText('안착');
  await expect(page.getByRole('button', { name: '엔드 시작하기' })).toHaveCount(0);
  await expect(page.locator('.bottom-bar').getByRole('button', { name: /시에 열려요$/ })).toBeDisabled();
  // The chance is used and kept: Back leaves at once again.
  await page.goBack();
  await expect(page).toHaveURL(/#\/preview\/games$/);
  await expect(page.locator('.home-tile', { hasText: '컬링' })).toBeVisible();
});

test('penalty: the whistle starts the clock, a swipe kicks, and the result is explained', async ({ page }) => {
  await open(page);
  await page.locator('.home-tile', { hasText: '승부차기' }).click();
  await expect(page).toHaveURL(/#\/preview\/play\/penalty$/);
  await page.getByRole('button', { name: '연습', exact: true }).click();
  const shell = page.getByRole('region', { name: '승부차기 연습' });
  await expect(shell.locator('.arcade-stage')).toHaveAttribute('data-mode', 'aiming', { timeout: 4000 });
  await swipe(page, [180, 462], [70, -180]);
  await expect(shell.locator('.arcade-stage')).toHaveAttribute('data-mode', 'after', { timeout: 4000 });
  await expect(shell.locator('.arcade-callout strong')).toBeVisible();
  await expect(shell.locator('.arcade-practice-stats')).toContainText('/1');
  await expect(shell.locator('.arcade-aim b')).toContainText('오른쪽');
  await page.screenshot({ path: 'docs/screenshots/penalty-play-390.png' });
  // The next keeper walks in by themselves.
  await expect(shell.locator('.arcade-practice-stats')).toContainText('골키퍼 2번', { timeout: 6000 });
});

test('penalty: an official set is ten kicks', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-15T03:00:00Z'));
  await open(page);
  await page.goto('/#/preview/play/penalty');
  await expect(page.locator('.set-lobby-card .fact-row')).toContainText(/킥\s*10번/);
  await page.getByRole('button', { name: '승부차기 시작하기' }).click();
  const shell = page.getByRole('region', { name: '승부차기 공식 도전' });
  await expect(shell.locator('.play-progress')).toContainText('0/10');
  await expect(shell.locator('.play-progress-bar i')).toHaveCount(10);
  await expect(shell.locator('.arcade-stage')).toHaveAttribute('data-mode', 'aiming', { timeout: 4000 });
  await swipe(page, [180, 462], [70, -180]);
  await expect(shell.locator('.play-progress')).toContainText('1/10', { timeout: 6000 });
});

test('bingo: the leader draws and reshuffles a board, keeps the items, and confirms a word on their turn', async ({ page }, testInfo) => {
  await page.clock.install({ time: new Date('2026-12-15T03:00:00Z') });
  await open(page);
  const row = page.locator('.game-row', { hasText: '빙고 플러스' });
  await expect(row).toContainText('첫 판을 열어 보세요');
  await row.click();
  await expect(page).toHaveURL(/#\/preview\/play\/bingo$/);
  const create = page.getByRole('button', { name: /AI로 단어 50개 만들기/ });
  await expect(create).toBeDisabled();
  await page.getByPlaceholder(/분식집/).fill('분식집 메뉴');
  await page.getByRole('radio', { name: '5줄' }).click();
  await create.click();
  // While the words are being written the leader sees how far along it is.
  const progress = page.getByRole('progressbar', { name: '단어 만들기 진행' });
  await expect(progress).toBeVisible();
  await expect(page.locator('.bingo-making-head')).toContainText(/단어 \d+\/50개/);
  // Filling: individual words cannot be added or removed.
  await expect(page.locator('.bingo-chip').first()).toHaveText('5줄 빙고');
  const bar = page.locator('.bottom-bar');
  await expect(bar).toContainText('단어 50개 중 25개를 무작위로');
  await expect(page.locator('.bingo-pool, .bingo-board button')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '비우기' })).toHaveCount(0);
  const cells = page.getByRole('gridcell');
  await expect(cells).toHaveCount(25);
  const submit = page.getByRole('button', { name: '이 판으로 내기' });
  await expect(submit).toHaveCount(0);
  await page.getByRole('button', { name: '랜덤 채우기' }).click();
  await expect(cells.filter({ hasText: /./ })).toHaveCount(25);
  await expect(submit).toBeDisabled();
  await expect(bar).toContainText('시작 아이템을 2개 골라 주세요.');
  let draw = await cells.allTextContents();
  await cells.first().click();
  await expect(cells).toHaveText(draw);
  await page.getByRole('button', { name: /행운의 도장/ }).click();
  await page.getByRole('button', { name: /방어막/ }).click();
  for (let i = 0; i < 8; i++) {
    await page.getByRole('button', { name: '다시 섞기' }).click();
    await expect(cells).not.toHaveText(draw);
    draw = await cells.allTextContents();
    expect(new Set(draw.filter(Boolean)).size).toBe(25);
  }
  await expect(page.locator('.bingo-board button')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /행운의 도장/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: /방어막/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(submit).toBeEnabled();
  await page.evaluate(() => window.scrollTo(0, 0));
  await testInfo.attach('bingo-random', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
  await submit.click();
  // Everyone is in: play starts with the leader's turn.
  await expect(page.getByText('내 차례예요!')).toBeVisible({ timeout: 5000 });
  await expect(cells).toHaveText(draw);
  await expect(page.getByRole('button', { name: '다시 섞기' })).toHaveCount(0);
  const confirm = page.getByRole('button', { name: /지울 단어를 골라 주세요|’ 지우기$/ });
  await expect(confirm).toBeDisabled();
  const cell = page.locator('.bingo-board button.bingo-cell:not([disabled])').first();
  const word = await cell.innerText();
  await cell.click();
  await expect(confirm).toHaveText(`‘${word}’ 지우기`);
  await confirm.click();
  await expect(page.locator('.bingo-board .bingo-cell.is-called', { hasText: word })).toBeVisible();
  await expect(page.locator('.bingo-pool.is-called')).toContainText(word);
  // The friends take their turns and it comes back round.
  await expect(page.getByText('내 차례예요!')).toBeVisible({ timeout: 8000 });
  expect(await page.locator('.bingo-pool.is-called .bingo-word').count()).toBeGreaterThanOrEqual(3);
  await page.screenshot({ path: 'docs/screenshots/bingo-play-390.png', fullPage: true });
});

test('signed in: curling is recorded by the server, and bingo opens with the leader\'s own words when there is no AI', async ({ page }) => {
  const headers = { Origin: 'http://localhost:8788', 'CF-Connecting-IP': '192.0.2.91' };
  await page.setExtraHTTPHeaders({ 'CF-Connecting-IP': '192.0.2.91' });
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await page.request.post('/api/auth/login', { headers, data: { username: 'yeseo', password: 'e2e-only-password-2026' } })).status()).toBe(200);
  const boot = await (await page.request.get('/api/bootstrap')).json();
  expect(boot.arcade).toMatchObject({ curling: { available: true, isAdmin: false }, penalty: { available: true } });
  expect(boot.bingo).toMatchObject({ status: 'idle', joined: false });

  // Curling through the API: five stones, simulated again by the Worker.
  const started = await (await page.request.post('/api/arcade/curling/sets', { headers, data: { requestId: 'e2e-curling-0123456789abcdef' } })).json();
  expect(started.current).toMatchObject({ completed: false, tries: [] });
  const inputs = [{ power: 55, aim: 0 }, { power: 52, aim: -45 }, { power: 100, aim: 60 }, { power: 20, aim: 0 }, { power: 52, aim: 45 }];
  const finished = await page.request.post('/api/arcade/curling/finish', { headers, data: { setId: started.current.id, inputs } });
  expect(finished.status()).toBe(200);
  const recorded = await finished.json();
  // The third goes through the back and the fourth stops short of the hog line; three stay in the house.
  // The one in the middle is worth 10, the two touching the white ring 4 each; gold is 10G a stone as before.
  expect(recorded.set).toMatchObject({ made: 3, completed: true, points: 18, gold: 30 });
  expect(recorded.set.tries.map((entry: { kind: string }) => entry.kind)).toEqual(['button', 'house', 'long', 'short', 'house']);
  expect(recorded.set.tries.map((entry: { points: number }) => entry.points)).toEqual([10, 4, 0, 0, 4]);

  // Penalties through the API: a set is ten kicks now, and five are refused.
  const kicking = await (await page.request.post('/api/arcade/penalty/sets', { headers, data: { requestId: 'e2e-penalty-0123456789abcdef' } })).json();
  const rolled = Array.from({ length: 10 }, () => ({ power: 0, aim: 0, t: -1 }));
  expect((await page.request.post('/api/arcade/penalty/finish', { headers, data: { setId: kicking.current.id, inputs: rolled.slice(0, 5) } })).status()).toBe(400);
  const kicked = await (await page.request.post('/api/arcade/penalty/finish', { headers, data: { setId: kicking.current.id, inputs: rolled } })).json();
  expect(kicked.set).toMatchObject({ made: 0, completed: true, points: 0, gold: 0 });
  expect(kicked.set.tries).toHaveLength(10);
  expect((await page.request.post('/api/arcade/nothing/sets', { headers, data: {} })).status()).toBe(404);
  await page.goto('/#/games');
  await expect(page.locator('.home-tile', { hasText: '컬링' })).toContainText(/(다음|내일) \d{1,2}시/);
  await page.locator('.home-tile', { hasText: '컬링' }).click();
  await expect(page.locator('.set-lobby-card')).toContainText('18점 · 스톤 3개 안착');
  await expect(page.locator('.set-lobby-today li.is-me')).toContainText('18점');

  // Bingo: no OpenAI key on the test server, so the AI path answers 503 and the leader types the words.
  await page.goto('/#/play/bingo');
  await page.getByPlaceholder(/분식집/).fill('과일');
  await page.getByRole('button', { name: /AI로 단어 50개 만들기/ }).click();
  await expect(page.locator('.bingo-error')).toContainText('직접 적어서');
  await expect(page.getByRole('progressbar', { name: '단어 만들기 진행' })).toHaveCount(0);
  // The create call answers in lines: progress first, then the board or the refusal.
  const refused = await page.request.post('/api/bingo/create?stream=1', { headers, data: { requestId: 'e2e-bingo-stream-0123456789', topic: '과일', lines: 3 } });
  expect(refused.status()).toBe(200);
  expect(refused.headers()['content-type']).toContain('ndjson');
  const lines = (await refused.text()).trim().split('\n').map(line => JSON.parse(line));
  expect(lines[0]).toEqual({ progress: 0, of: 50 });
  expect(lines.at(-1)).toMatchObject({ error: { status: 503, code: 'AI_UNAVAILABLE' } });
  const words = Array.from({ length: 50 }, (_, i) => `과일${i + 1}`);
  await page.locator('.bingo-field textarea').fill(words.join('\n'));
  await expect(page.getByText('단어 직접 적기 (50/50)')).toBeVisible();
  await page.getByRole('button', { name: '이 단어로 빙고 열기' }).click();
  await page.getByRole('button', { name: '랜덤 채우기' }).click();
  const cells = page.getByRole('gridcell');
  await expect(cells.filter({ hasText: /./ })).toHaveCount(25);
  await expect(page.locator('.bingo-pool, .bingo-board button')).toHaveCount(0);
  const first = await cells.allTextContents();
  expect(first.every(word => words.includes(word))).toBe(true);
  await page.getByRole('button', { name: /자리 바꾸기/ }).click();
  await page.getByRole('button', { name: /얼음 땡/ }).click();
  const firstBoard = page.waitForRequest('**/api/bingo/board');
  await page.getByRole('button', { name: '이 판으로 내기' }).click();
  const firstBody = (await firstBoard).postDataJSON();
  expect(firstBody.shuffleId).toBeTruthy();
  expect(firstBody).not.toHaveProperty('cells');
  await expect(page.getByRole('button', { name: /판을 냈어요/ })).toBeVisible();
  // Repeated draws stay local until resubmission even after the board is saved.
  await page.getByRole('button', { name: '다시 섞기' }).click();
  await expect(cells).not.toHaveText(first);
  const second = await cells.allTextContents();
  expect((await (await page.request.get('/api/bingo')).json()).bingo.game.seats[0].cells).toEqual(first);
  await page.getByRole('button', { name: '고친 판 다시 내기' }).click();
  await expect(page.getByRole('button', { name: /판을 냈어요/ })).toBeVisible();
  const state = await (await page.request.get('/api/bingo')).json();
  expect(state.bingo.game).toMatchObject({ topic: '과일', source: 'manual', status: 'filling', lines: 3 });
  expect(state.bingo.game.seats).toHaveLength(1);
  expect(state.bingo.game.seats[0].cells).toEqual(second);
  expect(state.bingo.game.plus.mine.hand).toEqual(['swap', 'freeze']);
  const manual = await page.request.post('/api/bingo/board', { headers, data: { gameId: state.bingo.game.id, cells: words.slice(0, 25) } });
  expect(manual.status()).toBe(400);
  expect(await manual.json()).toMatchObject({ error: { code: 'INVALID_BOARD' } });
  expect((await (await page.request.get(`/api/bingo?since=${state.version}`)).json()).unchanged).toBe(true);
  // Changing a starter before play changes the saved hand without touching the board.
  await page.getByRole('button', { name: /자리 바꾸기/ }).click();
  await page.getByRole('button', { name: /엿보기/ }).click();
  const itemsOnly = page.waitForRequest('**/api/bingo/board');
  await page.getByRole('button', { name: '고친 판 다시 내기' }).click();
  expect((await itemsOnly).postDataJSON()).toEqual({ gameId: state.bingo.game.id, items: ['freeze', 'peek'], expectedUserId: boot.user.id });
  await expect(page.getByRole('button', { name: /판을 냈어요/ })).toBeVisible();
  const updated = await (await page.request.get('/api/bingo')).json();
  expect(updated.bingo.game.plus.mine.hand).toEqual(['freeze', 'peek']);
  expect(updated.bingo.game.seats[0].cells).toEqual(state.bingo.game.seats[0].cells);
  await page.goto('/#/games');
  await expect(page.locator('.game-row', { hasText: '빙고' })).toContainText('제출 완료');
  // The leader calls it off so later specs find an empty table.
  await page.goto('/#/play/bingo');
  await page.getByRole('button', { name: '이번 판 취소하기' }).click();
  await expect(page.getByText('다음 빙고를 기다리는 중')).toBeVisible();
});
