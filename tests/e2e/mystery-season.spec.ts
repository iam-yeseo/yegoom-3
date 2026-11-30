import { expect, test, type Page } from '@playwright/test';
import { accuse, arrange, begin, choose, close, combine, dialog, enter, face, hearAll, look, open, readAll, startRun, target, tool, useFromBag } from './mystery-steps';

// The later episodes of 예굼탐정단 in the serverless preview: every kind of puzzle
// they add is played in a real browser, along the documented route. Spoilers.
test.use({ serviceWorkers: 'block' });
const ROUTE = '/#/preview/play/mystery';
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const saved = (page: Page, episodeId: string) => page.evaluate(id => {
  const key = Object.keys(localStorage).find(name => name.startsWith(`yegoom:mystery:v1:preview:${id}:`) && !name.endsWith(':records'));
  return key ? JSON.parse(localStorage.getItem(key)!) as { status: string; ending: string | null; solvedPuzzleIds: string[]; wrongAttempts: Record<string, number>; marks: string[]; evidenceIds: string[]; inventoryIds: string[] } : null;
}, episodeId);
/** Marks the episodes before `upTo` as cleared with the true ending, as an earlier visit would have. */
const cleared = (page: Page, upTo: number) => page.addInitScript(count => {
  if (localStorage.getItem('yegoom:mystery:test-seeded')) return;
  localStorage.setItem('yegoom:mystery:test-seeded', '1');
  for (let number = 1; number <= count; number++) localStorage.setItem(`yegoom:mystery:v1:preview:ep0${number}:records`, JSON.stringify({
    firstStartedAt: 1000, endingsSeen: ['true'],
    firstClear: { runId: `seed-${number}`, ending: 'true', clearedAt: 61000, elapsedMs: 60000, activeMs: 60000, hintSteps: 0, wrongAttempts: 0, rewardGold: 0 },
  }));
}, upTo);
/** Every picture on the page has loaded (none fell back to its drawn stand-in for want of a file). */
async function picturesLoaded(page: Page, atLeast: number) {
  await expect.poll(() => page.evaluate(() => [...document.images].filter(image => image.complete && image.naturalWidth > 0).length)).toBeGreaterThanOrEqual(atLeast);
  expect(await page.evaluate(() => [...document.images].filter(image => image.complete && image.naturalWidth === 0).map(image => image.src))).toEqual([]);
}
const solvedMark = (page: Page) => expect(dialog(page).locator('.mystery-solved-mark')).toBeVisible();
const press = (page: Page, name: string) => dialog(page).getByRole('button', { name, exact: true }).click();
/** The ending screen of a first clear with the hidden record read. */
async function ended(page: Page, episodeId: string) {
  await expect(page.locator('.mystery-ending')).toBeVisible();
  expect(await saved(page, episodeId)).toMatchObject({ status: 'completed', ending: 'true' });
  await expect(page.locator('.mystery-registered')).toContainText('리더보드에 등록됐어요');
  await picturesLoaded(page, 1);
  expect(await noOverflow(page)).toBe(true);
}
async function next(page: Page, title: string) {
  await expect(page.locator('.mystery-bridge')).toBeVisible();
  await page.getByRole('button', { name: new RegExp(`다음 사건: .*${title}`) }).click();
  await expect(page.locator('.mystery-lobby')).toContainText(title);
  await startRun(page);
}

test('예굼탐정단 시즌: a new detective sees six episodes and can open only the first', async ({ page }) => {
  await page.goto(ROUTE);
  await expect(page.locator('.mystery-episode')).toHaveCount(6);
  await expect(page.locator('.mystery-episode').first()).toBeEnabled();
  for (let index = 1; index < 6; index++) {
    await expect(page.locator('.mystery-episode').nth(index)).toBeDisabled();
    await expect(page.locator('.mystery-episode').nth(index)).toContainText('잠김');
  }
  await expect(page.locator('.mystery-gallery')).toContainText('0/6');
  await expect(page.locator('.mystery-gallery.is-open')).toHaveCount(0);
  // Every episode shows its cover.
  await picturesLoaded(page, 6);
  expect(await noOverflow(page)).toBe(true);
});

test('예굼탐정단 시즌: EP.02 to EP.06 along the documented route, each to its hidden ending', async ({ page }) => {
  test.setTimeout(300000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await cleared(page, 1);
  await begin(page, ROUTE, '마지막 지하철');
  // The room is a picture, and the new people have their portraits.
  await expect(page.locator('.mystery-scene.is-plain')).toHaveCount(0);
  await open(page, '남쪽', '진술 카드');
  await picturesLoaded(page, 4);
  await close(page);

  // EP.02 — a code, a two-field choice, two pieces that make a record.
  await look(page, '동쪽', '객실 시계');
  await look(page, '동쪽', '점검표');
  await open(page, '동쪽', '기록 단말');
  await enter(page, '2340');
  await expect(dialog(page).locator('.mystery-gains li')).not.toHaveCount(0);
  await close(page);
  await look(page, '북쪽', '노선 카드');
  await look(page, '서쪽', '보관 안내');
  await look(page, '서쪽', '접수증');
  await open(page, '서쪽', '승무원 보관함');
  await expect(dialog(page).getByRole('button', { name: '보관함 열기' })).toBeDisabled();
  await choose(page, '구역 문자', 'A');
  await choose(page, '칸 번호', '2');
  await press(page, '보관함 열기');
  await expect(dialog(page).getByRole('alert')).toContainText('그 칸은 열리지 않아');
  await choose(page, '구역 문자', 'B');
  await choose(page, '칸 번호', '4');
  await press(page, '보관함 열기');
  await expect(dialog(page).locator('.mystery-gains li')).not.toHaveCount(0);
  expect(await noOverflow(page)).toBe(true);
  await close(page);
  expect(await saved(page, 'ep02')).toMatchObject({ solvedPuzzleIds: ['p1', 'p2'], wrongAttempts: { p2: 1 } });
  await look(page, '남쪽', '좌석 틈');
  await combine(page, '봉투 조각 A', '봉투 조각 B');
  // The two pieces made a record, which opens to be read at once.
  await expect(dialog(page).locator('.mystery-paper')).toBeVisible();
  await close(page);
  await hearAll(page);
  await readAll(page);
  await accuse(page, '나루', ['발견 기록', '보호 보관표']);
  await solvedMark(page);
  await close(page);
  await open(page, '북쪽', '객실 출입문');
  await enter(page, '2340');
  await ended(page, 'ep02');

  // EP.03 — pieces laid on a board, an item used on a place, a deduction with a reason.
  await next(page, '새벽 3시의 편의점');
  await open(page, '서쪽', '라벨 복원판');
  await expect(dialog(page).locator('.mystery-pieces li.is-empty')).toHaveCount(2);
  await choose(page, '받는 사람', '처음 온 사람');
  await choose(page, '보관 분류', '환영');
  await press(page, '라벨 확인');
  // Right answer, pieces not found yet: not judged, and not a wrong answer.
  await expect(dialog(page).getByRole('alert')).toContainText('아직 다 모으지 못했어요');
  await close(page);
  expect(await saved(page, 'ep03')).toMatchObject({ solvedPuzzleIds: [], wrongAttempts: {} });
  await look(page, '동쪽', '영수증');
  await look(page, '동쪽', '진열대');
  await open(page, '동쪽', '직원 서랍');
  await enter(page, '5281');
  await close(page);
  await look(page, '북쪽', '택배함');
  await open(page, '서쪽', '라벨 복원판');
  await expect(dialog(page).locator('.mystery-pieces li.is-empty')).toHaveCount(0);
  await choose(page, '받는 사람', '처음 온 사람');
  await choose(page, '보관 분류', '환영');
  await press(page, '라벨 확인');
  await close(page);
  await look(page, '남쪽', '선결제 보관함');
  await useFromBag(page, '쿠폰 반쪽 K-12');
  await face(page, '서쪽');
  await target(page, '조회 단말').click();
  await expect(dialog(page).locator('.mystery-gains li')).toHaveCount(1);
  await close(page);
  await hearAll(page);
  await readAll(page);
  await accuse(page, '소라', ['보관대장', '이동 서명표'], '개인 선물로 가져가려고');
  await expect(dialog(page).getByRole('alert')).toBeVisible();
  await dialog(page).getByRole('radio', { name: '수취인 확인을 위한 임시 보관', exact: true }).click();
  await press(page, '추리 제출');
  await solvedMark(page);
  await close(page);
  expect((await saved(page, 'ep03'))!.wrongAttempts).toEqual({ p4: 1 });
  await open(page, '북쪽', '출입문');
  await enter(page, '2604');
  await ended(page, 'ep03');

  // EP.04 — a three-field choice, a key that opens a cover, a record held back until it is read.
  await next(page, '산타의 비밀 작업실');
  await look(page, '북쪽', '최종 수령지 표');
  await open(page, '북쪽', '상자 분류대');
  await choose(page, '★ 별 상자', '예굼방');
  await choose(page, '☾ 달 상자', '예굼역');
  await choose(page, '♥ 하트 상자', '새벽 편의점');
  await press(page, '배치 확인');
  expect(await noOverflow(page)).toBe(true);
  await close(page);
  await look(page, '서쪽', '도구 라벨');
  await open(page, '동쪽', '공구함');
  await enter(page, '613');
  await close(page);
  await useFromBag(page, '출력 점검키');
  await face(page, '동쪽');
  await target(page, '출력 장치').click();
  await expect(dialog(page).locator('.mystery-gains li')).not.toHaveCount(0);
  await close(page);
  await look(page, '남쪽', '이름표 작업대');
  await combine(page, '이름표 틀', '메모 뒷장');
  await expect(dialog(page).locator('.mystery-paper')).toBeVisible();
  await close(page);
  await look(page, '동쪽', '포장 지시서');
  await look(page, '서쪽', '보관 선반');
  await hearAll(page);
  // The way out asks for the case first, however right the number is.
  await open(page, '북쪽', '출고 승인 패널');
  await expect(dialog(page).locator('.mystery-locked')).toHaveText('라벨이 틀린 원인을 먼저 정리해 주세요');
  await close(page);
  await readAll(page);
  await accuse(page, '토리', ['포장 지시서', '출력 기록'], '중간 배송 거점 열을 출력');
  await solvedMark(page);
  await close(page);
  await open(page, '북쪽', '출고 승인 패널');
  await enter(page, '0613');
  await ended(page, 'ep04');

  // EP.05 — cards put in order, an item used on a record, two items made into the one the door takes.
  await next(page, '404호의 비밀');
  await look(page, '동쪽', '요청 카드');
  await look(page, '남쪽', '벽 사진');
  await look(page, '서쪽', '이관 작업 카드');
  await open(page, '북쪽', '정렬판');
  await press(page, '순서 확인');
  await expect(dialog(page).getByRole('alert')).toContainText('앞뒤가 맞지 않아');
  await arrange(page, ['연락처 비공개 요청', '사진 마스킹 작업', '행사 자료 이관']);
  await expect(dialog(page).locator('.mystery-order')).toHaveCount(0);
  expect(await noOverflow(page)).toBe(true);
  await close(page);
  await readAll(page);
  await open(page, '서쪽', '기록 상자');
  await choose(page, '상자', '상자 B');
  await choose(page, '묶음', '묶음 404');
  await press(page, '묶음 꺼내기');
  await close(page);
  await look(page, '남쪽', '빈 의자');
  await look(page, '서쪽', '메시지 보관 안내');
  await useFromBag(page, '편지 개봉 도구');
  await tool(page, '수첩').click();
  await dialog(page).locator('.mystery-records li').filter({ hasText: '닫힌 편지' }).getByRole('button').click();
  await press(page, '편지 개봉 도구 사용하기');
  await press(page, '읽기');
  await press(page, '돌아가기');
  await close(page);
  await look(page, '동쪽', '최신 명부');
  await hearAll(page);
  await readAll(page);
  await accuse(page, '가온', ['발행 명세', '이관 상세 기록']);
  await solvedMark(page);
  await close(page);
  // The door's panel stays covered until the sealed envelope goes in.
  await open(page, '북쪽', '기록실 문');
  await expect(dialog(page).locator('.mystery-keys')).toHaveCount(0);
  await close(page);
  await combine(page, '반출 봉투', '봉인 테이프');
  await press(page, '이 아이템 사용하기');
  await expect(page.locator('.mystery-using')).toContainText('봉인된 반출 봉투');
  await face(page, '북쪽');
  await target(page, '기록실 문').click();
  await enter(page, '4406');
  await ended(page, 'ep05');

  // EP.06 — the last door is three steps, each saved as it is taken.
  await next(page, '예굼증권 대소동');
  await look(page, '북쪽', '전광판 미리보기');
  await look(page, '동쪽', '보관 확인표');
  await open(page, '동쪽', '장부 대조표');
  await choose(page, '실제 합계', '6');
  await choose(page, '집계에서 빠진 원본 묶음', '404');
  await press(page, '대조 확정');
  await close(page);
  await look(page, '서쪽', '작업 이벤트 카드');
  await open(page, '동쪽', '작업 단말');
  await arrange(page, ['설정 가져오기', '집계 실행', '검수 완료']);
  await close(page);
  await look(page, '서쪽', '녹음 안내');
  await open(page, '남쪽', '메시지 재생기');
  await choose(page, '파일', '환영 본편 · 00:24');
  await press(page, '재생');
  await close(page);
  await look(page, '남쪽', '원본 자료함');
  await hearAll(page);
  await readAll(page);
  await open(page, '북쪽', '정정·공개 패널');
  await expect(dialog(page).getByRole('button', { name: '진행' }).first()).toBeDisabled();
  await close(page);
  await accuse(page, '가온', ['대조 결과', '작업 로그'], '404 제외 집계 후 원본 대조 없이 검수 완료');
  await solvedMark(page);
  await close(page);
  await open(page, '북쪽', '정정·공개 패널');
  await expect(dialog(page).getByRole('button', { name: '진행' }).nth(1)).toBeDisabled();
  await dialog(page).getByRole('button', { name: '진행' }).first().click();
  await expect(dialog(page).locator('.mystery-steps li.is-done')).toHaveCount(1);
  expect((await saved(page, 'ep06'))!.marks).toHaveLength(1);
  // Leaving in the middle keeps the steps already taken.
  await page.reload();
  await page.getByRole('button', { name: '이어하기' }).click();
  await open(page, '북쪽', '정정·공개 패널');
  await expect(dialog(page).locator('.mystery-steps li.is-done')).toHaveCount(1);
  await dialog(page).getByRole('button', { name: '진행' }).first().click();
  await expect(dialog(page).locator('.mystery-steps li.is-done')).toHaveCount(2);
  await dialog(page).getByRole('button', { name: '진행' }).first().click();
  await ended(page, 'ep06');
  await expect(page.locator('.mystery-bridge.is-finale')).toBeVisible();
  await expect(page.getByRole('button', { name: /다음 사건/ })).toHaveCount(0);

  // All six hidden stories found: the season list opens its gallery.
  await page.getByRole('button', { name: '에피소드 로비로' }).click();
  await page.getByRole('button', { name: '뒤로 가기' }).click();
  await expect(page.locator('.mystery-episode')).toHaveCount(6);
  await expect(page.locator('.mystery-episode-state.is-done')).toHaveCount(6);
  await expect(page.locator('.mystery-gallery.is-open')).toBeVisible();
  expect(await noOverflow(page)).toBe(true);
  expect(errors).toEqual([]);
});

test('예굼탐정단 시즌: leaving with the hidden record unread asks first, and ends the ordinary way', async ({ page }) => {
  test.setTimeout(90000);
  await cleared(page, 1);
  await begin(page, ROUTE, '마지막 지하철');
  await look(page, '동쪽', '객실 시계');
  await look(page, '동쪽', '점검표');
  await open(page, '동쪽', '기록 단말');
  await enter(page, '2340');
  await close(page);
  await look(page, '북쪽', '노선 카드');
  await look(page, '서쪽', '보관 안내');
  await look(page, '서쪽', '접수증');
  await open(page, '서쪽', '승무원 보관함');
  await choose(page, '구역 문자', 'B');
  await choose(page, '칸 번호', '4');
  await press(page, '보관함 열기');
  await close(page);
  await hearAll(page);
  await readAll(page);
  await accuse(page, '나루', ['발견 기록', '보호 보관표']);
  await solvedMark(page);
  await close(page);
  await open(page, '북쪽', '객실 출입문');
  await enter(page, '2340');
  await expect(dialog(page)).toContainText('아직 조사하지 않은 흔적이 있어요');
  await press(page, '나가기');
  await expect(page.locator('.mystery-ending')).toBeVisible();
  expect(await saved(page, 'ep02')).toMatchObject({ status: 'completed', ending: 'normal' });
  // The next episode opens after either ending.
  await expect(page.getByRole('button', { name: /다음 사건: .*새벽 3시의 편의점/ })).toBeVisible();
});
