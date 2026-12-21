import { travel } from './escape-travel';
import { clearEarlierEpisodes } from './escape-progress';
import { expect, test, type Page } from '@playwright/test';
import { HINT_MS, type EscapeState } from '../../shared/escape';

test.use({ serviceWorkers: 'block' });
test.setTimeout(100_000);
const path = '/#/play/escape';
const api = '/api/escape/arcade';
const guest = '/api/escape/public';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const get = async (page: Page, url: string) => (await page.request.get(url)).json() as Promise<EscapeState>;
async function login(page: Page, username: string) {
  const response = await page.request.post('/api/auth/login', {
    headers: { Origin: new URL(test.info().project.use.baseURL!).origin, 'CF-Connecting-IP': '192.0.2.61' },
    data: { username, password: 'e2e-only-password-2026' },
  });
  expect(response.status()).toBe(200);
}

// An already-open v3 tab had no season field. Simulate its first request to create
// a legacy save, then exercise the unmodified season-one client resuming that save.
async function previousRelease(page: Page) {
  await page.route(/\/api\/escape\/(public|arcade)/, async route=>{
    const req=route.request();
    if(req.method()==='POST' && req.postDataJSON().type==='start'){
      const data=req.postDataJSON();
      delete data.season;
      await route.continue({postData:JSON.stringify(data)});
    }else await route.continue();
  });
}

async function clear(page: Page, touch: boolean) {
  const press = async (text: string) => touch ? button(page, text).tap() : button(page, text).click();
  const go = (x: number, y: number) => travel(page, x, y, touch);
  const examine = async (name: string) => {
    await press(name); await expect(page.locator('.eg-saved')).toBeVisible(); await press('닫기');
  };
  const repeat = async (name: string, n: number) => { for (let i = 0; i < n; ++i) await press(name); };
  const next = () => press('계속하기');
  await go(19, 59); await examine('빨간 우체통');
  await go(81, 45); await press('창가 소포');
  const note = page.getByRole('dialog');
  await expect(note).toContainText(touch ? '다온하린준호' : '예서시원민지');
  if (touch) await expect(note).not.toContainText(/시원|민지|예서/);
  await press('닫기');
  await go(81, 61); await press('파란 상자');
  await press('자물쇠 열기'); await expect(note.getByRole('alert')).toBeVisible();
  await repeat('별 올리기', 3); await press('접수 책상 다시 보기'); await press('돌아가기');
  await press('달 올리기'); await repeat('구름 올리기', 2);
  await press('자물쇠 열기'); await next();
  await go(50, 45); await press('초록 문'); await press('별 열쇠 쓰기'); await next();
  await go(19, 53); await examine('리본 소포');
  await go(81, 45); await press('우표 기계');
  for (const label of ['달', '구름', '하트', '우표 찍기']) await press(label);
  await next();
  await go(81, 83); await examine('종이비행기');
  await go(20, 81); await examine('별자리 책');
  await go(19, 45); await press('괘종시계');
  await repeat('시 내리기', 3); await repeat('분 올리기', 4); await press('시계 맞추기'); await next();
  await press('가방'); await press('편지에 우표 붙이기'); await next();
  await go(50, 45); await examine('망원경');
  await go(81, 55); await press('별 문');
  for (const label of ['위', '오른쪽', '오른쪽', '아래', '별 문 열기']) await press(label);
  await press('탈출 기록 보기'); await expect(page.getByText('탈출 성공!')).toBeVisible();
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await press('기록 복사');
  await expect(page.getByRole('status')).toHaveText('기록을 복사했어요.');
  const caption = await page.evaluate(() => navigator.clipboard.readText());
  expect(caption).toMatch(touch ? /^방탈출 · / : /^예굼방탈출 · /);
  if (touch) expect(caption).not.toMatch(/예굼|yegoom/i);
  await press('랭킹 보기'); await expect(note.locator('.mine')).toBeVisible();
}

test('arcade requires login, resumes on another device and pays no gold', async ({ page, browser }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  expect((await page.request.get(api)).status()).toBe(401);
  await previousRelease(page);
  await page.setExtraHTTPHeaders({ 'CF-Connecting-IP': '192.0.2.61' });
  await page.goto(path);
  await page.locator('input[name=username]').fill('siwon');
  await page.locator('input[name=password]').fill('e2e-only-password-2026');
  await button(page, '예굼방 들어가기').click();
  await expect(page.locator('.eg .game-toolbar h1')).toHaveText('예굼방탈출');
  await expect(page).toHaveURL(/#\/play\/escape$/);
  const gold = async () => (await (await page.request.get('/api/bootstrap')).json()).user.gold;
  const before = await gold();
  await page.goto('/#/games');
  await page.evaluate(() => localStorage.setItem('escape.last.e2e-siwon', '10'));
  const escape = page.locator('.solo-tile', { hasText: '예굼방탈출' });
  await expect(escape).toHaveCount(1);
  await expect(escape).toContainText('시즌 1 · 총 10편');
  await expect(page.locator('.solo-tile', { hasText: '예굼탐정단' })).toHaveCount(1);
  await escape.click();
  await expect(page).toHaveURL(/#\/play\/escape$/);
  await expect(page.locator('.eg .game-toolbar h1')).toHaveText('예굼방탈출');
  await expect(page.locator('.eg-shelf .eg-locked:disabled')).toHaveCount(9);
  await expect(page.locator('.eg-shelf button:enabled')).toHaveCount(1);
  await expect(page.locator('.eg-shelf button:enabled')).toHaveAttribute('aria-label', /^EP. 01 /);
  await expect(page.locator('.eg-unlock-note')).toContainText('1편을 클리어하면 2편이 열려요');
  expect(await page.evaluate(() => localStorage.getItem('escape.last.e2e-siwon'))).toBe('1');
  await page.getByRole('button', { name: /게임 시작/ }).click();
  await button(page, '이야기 건너뛰기').click();
  await button(page, '탐색 시작').click();
  await button(page, '접수 책상').click();
  await expect(page.locator('.eg-saved')).toBeVisible();
  const laptop = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await login(laptop, 'siwon'); await laptop.goto(path);
  await laptop.getByRole('button', { name: /이어하기/ }).click();
  await clear(laptop, false);
  const cleared = await get(laptop, api);
  expect(cleared.unlockedThrough).toBe(2);
  expect(cleared.best?.rank).toBeGreaterThan(0);
  await button(laptop, '닫기').click();
  await laptop.locator('.eg-next').click();
  await expect(laptop.locator('.eg-shelf [aria-pressed=true]')).toHaveAttribute('aria-label', /^EP. 02 /);
  await expect(laptop.locator('.eg-shelf button:enabled')).toHaveCount(2);
  await expect(laptop.locator('.eg-unlock-note')).toContainText('2편을 클리어하면 3편이 열려요');
  await page.reload();
  await expect(page.locator('.eg-shelf button:enabled')).toHaveCount(2);
  await expect(button(page, '다시 도전')).toBeEnabled();
  expect(await gold()).toBe(before);
  await laptop.close();
});

test('guest moves with the joystick, rotates, resumes, and pays once per hint without bootstrapping an account', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const errors: string[] = [], paths = new Set<string>();
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', req => { const url = new URL(req.url()); if (url.pathname.startsWith('/api/')) paths.add(url.pathname); });
  await previousRelease(page);
  await page.goto('/escape');
  await expect(page.locator('.eg .game-toolbar h1')).toHaveText('방탈출');
  await expect(page).toHaveTitle('방탈출 · 모루의 여행');
  expect(await page.content()).not.toMatch(/예굼|yegoom/i);
  await expect(page.getByRole('region', { name: '방탈출', exact: true })).toBeVisible();
  await page.getByRole('button', { name: /게임 시작/ }).tap(); await button(page, '이야기 건너뛰기').tap();
  await page.getByRole('textbox').fill('달밤손님');
  await button(page, '탐색 시작').tap();
  await button(page, '힌트').tap();
  await page.getByRole('button', { name: /1단계 힌트 보기/ }).tap();
  await button(page, '닫기').tap(); await button(page, '힌트').tap();
  await expect(page.locator('.eg-tip')).toHaveCount(1); await button(page, '닫기').tap();
  await button(page, '접수 책상').tap(); await expect(page.locator('.eg-saved')).toBeVisible();
  await page.reload(); await page.getByRole('button', { name: /이어하기/ }).tap();
  await page.setViewportSize({ width: 844, height: 390 });
  await travel(page, 19, 74, true);
  await page.setViewportSize({ width: 390, height: 844 });
  await clear(page, true);
  const final = await get(page, guest);
  // Season-one runs can also be on this board when both browser suites share a local D1.
  expect(final.top.filter(row=>row.mine)).toEqual([{ mine: true, name: '달밤손님', ms: final.run!.finished! - final.run!.started + HINT_MS, hints: 1 }]);
  expect(final.names).toEqual(['하린', '준호', '다온']);
  expect([...paths]).toEqual([guest]); expect(errors).toEqual([]);
  await page.close();
});

test('administrator can read the pilot board but cannot start', async ({ page }) => {
  await login(page, 'admin'); await page.goto(path);
  await expect(page.locator('.eg-shelf button:enabled')).toHaveCount(10);
  await page.getByRole('button', { name: /^EP. 10 / }).click();
  await expect(button(page, '랭킹')).toBeEnabled();
  await expect(page.getByRole('button', { name: /게임 시작/ })).toHaveCount(0);
  expect((await get(page, api)).canPlay).toBe(false);
});

const routes = [
  { id: 2, title: '구름 온실', front: ['관찰 일지','물뿌리개','창가 화분','씨앗 상자','잎사귀 문'],
    back: ['꽃 선반','구름 기계','바람 자루','식물 도감','풍차','유리 종','무지개 문'],
    first: ['새싹','꽃봉오리','튤립','상자 열기'], gate: '씨앗 옮기기',
    third: ['1번 물통 0칸','1번 물통 1칸','2번 물통 0칸','2번 물통 1칸','2번 물통 2칸','3번 물통 0칸','빗방울 만들기'],
    fourth: ['1번 화살표 위','3번 화살표 위','3번 화살표 오른쪽','3번 화살표 아래','풍차 돌리기'],
    bag: '씨앗에 물 주기', final: ['2번 칸','4번 칸','5번 칸','6번 칸','8번 칸','무지개 문 열기'] },
  { id: 3, title: '산호 방송국', front: ['방송 일지','금빛 마이크','조개 표본','주파수 라디오','잠수함 문'],
    back: ['소리 선반','소리 믹서','녹음기','악보','축음기','바다 창','닻 문'],
    first: [...Array<string>(6).fill('+ 0.1'),'생방송 듣기'], gate: '마이크 연결하기',
    third: ['진주','물고기','조개','선 연결하기'], fourth: ['낮게','높게','중간','낮게','연주 마치기'],
    bag: '답가 녹음하기', final: ['짧게','길게','길게','짧게','신호 보내기'] },
  { id: 4, title: '눈꽃 막차', front: ['좌석표','발권기','줄무늬 가방','빨간 여행 가방','기관차 문'],
    back: ['짐표','모형 열차','신호등','노선도','신호 제어대','앞 유리창','눈꽃 문'],
    first: ['6번 칸','1번 칸','3번 칸','가방 열기'], gate: '승차권 보여 주기',
    third: ['나무 1호차','산 2호차','나무 2호차','별 3호차','객차 연결하기'],
    fourth: ['1번 손잡이','3번 손잡이','신호 보내기'], bag: '왕복 표 만들기',
    final: ['1번 선로 돌리기','2번 선로 돌리기','2번 선로 돌리기','3번 선로 돌리기','3번 선로 돌리기','막차 출발'] },
] as const;

for (const ep of routes) test('previous release EP' + ep.id + ' saves clues, resumes, solves and ranks independently', async ({ browser }, info) => {
  const touch = ep.id !== 3;
  const page = await browser.newPage({ viewport: touch ? { width: 390, height: 844 } : { width: 1280, height: 800 },
    hasTouch: touch, isMobile: touch, serviceWorkers: 'block' });
  try {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('response', r => { if (r.status() >= 400) errors.push(new URL(r.url()).pathname + ' ' + r.status()); });
    const press = async (name: string) => touch ? button(page, name).tap() : button(page, name).click();
    const steps = async (names: readonly string[]) => { for (const name of names) await press(name); };
    const go = (x: number, y: number) => travel(page, x, y, touch);
    const find = async (name: string) => {
      await press(name); await expect(page.locator('.eg-saved')).toBeVisible(); await press('닫기');
    };
    const pick = async (id: number) => {
      await page.getByRole('button', {name: new RegExp('^EP. 0'+id+' ')}).click();
      await expect(page.locator('.eg-shelf [aria-pressed=true]')).toHaveAttribute('aria-label', new RegExp('^EP. 0'+id));
    };
    const apiFor = guest + '?episode=' + ep.id;
    await previousRelease(page);
    await page.goto('/escape/');
    await expect(button(page, '게임 시작')).toBeEnabled();
    await pick(ep.id);
    await steps(['게임 시작','이야기 건너뛰기']);
    await page.getByRole('textbox').fill('새손님'+ep.id);
    await press('탐색 시작');
    await find(ep.front[0]);
    await steps(['설정 및 나가기','첫 화면으로']);
    await pick(1); await expect(button(page,'게임 시작')).toBeVisible();
    await expect(page.locator('.eg-shelf')).toContainText('진행 중');
    await pick(ep.id); await expect(button(page,'이어하기')).toBeVisible();
    await page.reload(); await press('이어하기');
    await go(19,60); await find(ep.front[1]); await go(79,44); await find(ep.front[2]);
    await go(81,59); await press(ep.front[3]); await press(ep.first[0]!);
    await steps([ep.front[0]+' 다시 보기','돌아가기',...ep.first.slice(1),'계속하기']);
    await go(50,45); await steps([ep.front[4],ep.gate,'계속하기']);
    await go(19,55); await find(ep.back[0]); await go(81,45);
    await press(ep.back[1]);
    await page.screenshot({ path: info.outputPath('puzzle.png'), animations: 'disabled' });
    await steps([...ep.third,'계속하기']);
    await go(81,83); await find(ep.back[2]); await go(19,81); await find(ep.back[3]);
    await go(19,45); await steps([ep.back[4],...ep.fourth,'계속하기','가방',ep.bag,'계속하기']);
    await go(50,45); await find(ep.back[5]); await go(81,55); await press(ep.back[6]);
    await page.screenshot({ path: info.outputPath('final.png'), animations: 'disabled' });
    await steps([...ep.final,'탈출 기록 보기','랭킹 보기']);
    await expect(page.locator('.eg-ranks .mine')).toHaveText(new RegExp('새손님'+ep.id));
    await expect(page.getByRole('dialog')).toContainText(ep.title);
    const final = await get(page, apiFor);
    const place = final.top.findIndex(row => row.mine);
    expect(place).toBeGreaterThanOrEqual(0);
    expect(final.best?.rank).toBe(place + 1); expect(final.run?.phase).toBe('done');
    expect((await get(page, guest)).run).toBe(null);
    expect(await page.content()).not.toMatch(/예굼|yegoom|시원|민지|예서/i);
    expect(errors).toEqual([]);
  } finally { await page.close(); }
});

test('arcade EP3 uses the account, private cast and its own save', async ({ page }) => {
  await previousRelease(page);
  await login(page, 'yeseo');
  await clearEarlierEpisodes(page, 'yeseo', 3);
  await page.goto(path);
  await expect(page.locator('.eg-shelf button:enabled')).toHaveCount(3);
  await page.getByRole('button', { name: /^EP. 03 / }).click();
  await button(page, '게임 시작').click(); await button(page, '이야기 건너뛰기').click();
  await expect(page.getByRole('textbox')).toHaveCount(0);
  await button(page, '탐색 시작').click();
  await button(page, '방송 일지').click(); await expect(page.locator('.eg-saved')).toBeVisible();
  await button(page, '닫기').click();
  await travel(page, 79, 44, false);
  await button(page, '조개 표본').click();
  await expect(page.getByRole('dialog')).toContainText(/예서.*민지.*시원/);
  await expect(page.getByRole('dialog')).not.toContainText(/하린|준호|다온/);
  await page.reload();
  await button(page, '이어하기').click(); await button(page, '가방').click();
  await expect(page.locator('.eg-list button')).toHaveCount(2);
  expect((await get(page, api + '?episode=3')).run?.name).toBe('yeseo');
  expect((await get(page, api)).run?.phase).toBe('done');
});
