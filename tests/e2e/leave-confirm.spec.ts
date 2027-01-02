import { expect, test, type Page } from '@playwright/test';

// The hour's chance of a game played alone is used when it starts. Back, a swipe or a link in the
// middle of it asks first, the same as the close button, and never ends the run on its own.
test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } });
test.setTimeout(60_000);

const GAMES = [
  { path: 'freethrow', name: '자유투', start: '세트 시작하기', stay: '계속 던지기', shell: '자유투 공식 도전', practice: '자유투 연습' },
  { path: 'curling', name: '컬링', start: '엔드 시작하기', stay: '계속 밀기', shell: '컬링 공식 도전', practice: '컬링 연습' },
  { path: 'penalty', name: '승부차기', start: '승부차기 시작하기', stay: '계속 차기', shell: '승부차기 공식 도전', practice: '승부차기 연습' },
  { path: 'santa', name: '산타', start: '산타 출발!', stay: '계속 배달하기', shell: '산타 선물 배달' },
  { path: 'subway', name: '초속 0cm', start: '출발하기', stay: '계속 운행하기', shell: '초속 0cm' },
];
/** From the list of games to the lobby, as a player comes in. */
async function enter(page: Page, path: string) {
  await page.route('**/api/**', route => route.abort());
  // Santa's sleigh still flies, and no slot turns over during the test.
  await page.clock.setFixedTime(new Date('2026-12-15T12:10:00+09:00'));
  await page.goto('/#/preview/games');
  await expect(page.locator('.home-tile').first()).toBeVisible();
  await page.evaluate(path => { location.hash = `/preview/play/${path}`; }, path);
}

for (const game of GAMES) test(`${game.name}: Back in the middle of a run asks before its chance is lost`, async ({ page }) => {
  await enter(page, game.path);
  await page.getByRole('button', { name: game.start }).click();
  const shell = page.getByRole('region', { name: game.shell, exact: true }), dialog = page.locator('.play-quit-dialog');
  await expect(shell).toBeVisible();
  // The train leaves once its cab is drawn; until then nothing is used.
  if (game.path === 'subway') await expect(page.locator('.subway-banner')).toContainText('이번 역은', { timeout: 20_000 });
  const url = new RegExp(`#/preview/play/${game.path}$`);
  await page.goBack();
  await expect(dialog).toContainText('미완료로 끝나요');
  await expect(page).toHaveURL(url);
  await dialog.getByRole('button', { name: game.stay }).click();
  await expect(dialog).toHaveCount(0);
  await expect(shell).toBeVisible();
  // A link or a notification asks as well, and Back with the question open only takes it away.
  await page.evaluate(() => { location.hash = '/preview/shop'; });
  await expect(dialog).toContainText('미완료로 끝나요');
  await expect(page).toHaveURL(url);
  await page.goBack();
  await expect(dialog).toHaveCount(0);
  await expect(shell).toBeVisible();
  await expect(page).toHaveURL(url);
  await page.goBack();
  await dialog.getByRole('button', { name: '그만두기' }).click();
  await expect(shell).toHaveCount(0);
  await expect(page.getByText('미완료로 끝났어요')).toBeVisible();
  // With the run over, Back is an ordinary Back.
  await page.goBack();
  await expect(page).toHaveURL(/#\/preview\/games$/);
  await expect(page.locator('.home-tile').first()).toBeVisible();
});

for (const game of GAMES.filter(game => game.practice)) test(`${game.name}: practice uses no chance, so Back leaves it at once`, async ({ page }) => {
  await enter(page, game.path);
  await page.getByRole('button', { name: '연습', exact: true }).click();
  await expect(page.getByRole('region', { name: game.practice, exact: true })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/#\/preview\/games$/);
  await expect(page.locator('.play-shell')).toHaveCount(0);
  await expect(page.locator('.play-quit-dialog')).toHaveCount(0);
});

for (const game of GAMES.filter(game => game.path !== 'subway')) test(`${game.name}: a picture that never appeared leaves nothing to ask about`, async ({ page }) => {
  await page.addInitScript(() => {
    const { getContext } = HTMLCanvasElement.prototype;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: Parameters<typeof getContext>) {
      return this.closest('.play-shell') ? null : getContext.apply(this, args);
    } as typeof getContext;
  });
  await enter(page, game.path);
  await page.getByRole('button', { name: game.start }).click();
  await expect(page.locator('.play-shell [role=alert]')).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/#\/preview\/games$/);
  await expect(page.locator('.play-shell')).toHaveCount(0);
  await expect(page.locator('.play-quit-dialog')).toHaveCount(0);
});

/** 캐치마인드 with the turn to draw, opened from the list of games. */
async function draw(page: Page, from = '/#/preview/games') {
  await page.route('**/api/**', route => route.abort());
  await page.clock.setFixedTime(new Date('2026-12-15T12:10:00+09:00'));
  await page.goto(from);
  if (!from.endsWith('catchmind')) {
    await expect(page.locator('.home-tile').first()).toBeVisible();
    await page.evaluate(() => { location.hash = '/preview/play/catchmind'; });
  }
  await page.getByLabel('캐치마인드 정답', { exact: true }).fill('선인장');
  await page.getByRole('button', { name: '정답', exact: true }).click();
  await page.getByRole('button', { name: '다음 그림 그리기', exact: true }).click();
  await expect(page.getByLabel('그림 그리는 캔버스')).toBeVisible();
}
async function stroke(page: Page) {
  const canvas = page.getByLabel('그림 그리는 캔버스');
  // Waits for the screen to stop sliding in.
  await canvas.hover({ position: { x: 40, y: 60 } });
  const box = (await canvas.boundingBox())!;
  await page.mouse.down();
  await page.mouse.move(box.x + 200, box.y + 60, { steps: 8 });
  await page.mouse.up();
}
/** Every pixel of the drawing, to tell that it is the same one. */
const picture = (page: Page) => page.getByLabel('그림 그리는 캔버스').evaluate(node => (node as HTMLCanvasElement).toDataURL());
const CATCHMIND = /#\/preview\/play\/catchmind$/;

test('캐치마인드: every way out asks while a drawing would be lost, and then goes where it was headed', async ({ page }) => {
  await draw(page);
  await stroke(page);
  const dialog = page.locator('.play-quit-dialog'), drawn = await picture(page);
  const top = await page.evaluate(() => scrollY);
  const stay = async () => {
    await expect(dialog).toContainText('그리던 그림은 사라져요');
    await expect(page).toHaveURL(CATCHMIND);
    await dialog.getByRole('button', { name: '계속 그리기' }).click();
    await expect(dialog).toHaveCount(0);
    expect(await picture(page)).toBe(drawn);
    expect(await page.evaluate(() => scrollY)).toBe(top);
  };
  await page.goBack();
  await stay();
  await page.getByRole('button', { name: '뒤로 가기' }).click();
  await stay();
  await page.evaluate(() => { location.hash = '/preview/play/catchmind/gallery'; });
  await stay();
  // Back with the question open only takes it away.
  await page.goBack();
  await expect(dialog).toBeVisible();
  await page.goBack();
  await expect(dialog).toHaveCount(0);
  expect(await picture(page)).toBe(drawn);
  await page.evaluate(() => { location.hash = '/preview/play/catchmind/gallery'; });
  await dialog.getByRole('button', { name: '나가기' }).click();
  await expect(page).toHaveURL(/#\/preview\/play\/catchmind\/gallery$/);
  // The turn is still theirs, with a blank canvas: nothing to ask about.
  await page.goBack();
  await expect(page).toHaveURL(CATCHMIND);
  await expect(page.getByRole('button', { name: '한 획 되돌리기' })).toBeDisabled();
  await page.goBack();
  await expect(page).toHaveURL(/#\/preview\/games$/);
  await expect(page.locator('.home-tile').first()).toBeVisible();
  await expect(dialog).toHaveCount(0);
});

test('캐치마인드: a blank canvas and a sent drawing leave at once', async ({ page }) => {
  await draw(page);
  await stroke(page);
  await page.getByRole('button', { name: '한 획 되돌리기' }).click();
  await expect(page.getByRole('button', { name: '한 획 되돌리기' })).toBeDisabled();
  await page.goBack();
  await expect(page).toHaveURL(/#\/preview\/games$/);
  await expect(page.locator('.home-tile').first()).toBeVisible();
  await page.goForward();
  await expect(page).toHaveURL(CATCHMIND);
  await stroke(page);
  await page.getByLabel('친구들이 맞힐 정답', { exact: true }).fill('강아지');
  await page.getByRole('button', { name: '그림 올리기', exact: true }).click();
  await expect(page.getByText('내가 그린 그림')).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/#\/preview\/games$/);
  await expect(page.locator('.play-quit-dialog')).toHaveCount(0);
});

for (const older of [false, true]) test(`캐치마인드: opened by its own link${older ? ' on an older phone' : ''}, the question still comes first`, async ({ page }) => {
  if (older) await page.addInitScript(() => Object.defineProperty(window, 'navigation', { value: undefined }));
  await draw(page, '/#/preview/play/catchmind');
  await stroke(page);
  // A script can go back in the very instant the stroke ends, before the browser has the extra entry.
  await page.waitForFunction(() => history.state?.guarded);
  const dialog = page.locator('.play-quit-dialog'), drawn = await picture(page);
  for (let attempt = 0; attempt < 2; attempt++) {
    await page.goBack();
    await expect(dialog).toBeVisible();
    await expect(page).toHaveURL(CATCHMIND);
    await dialog.getByRole('button', { name: '계속 그리기' }).click();
    await expect(dialog).toHaveCount(0);
    expect(await picture(page)).toBe(drawn);
  }
  await page.goBack();
  await dialog.getByRole('button', { name: '나가기' }).click();
  await expect(page).toHaveURL(/#\/preview$/);
  await expect(page.getByLabel('그림 그리는 캔버스')).toHaveCount(0);
});
