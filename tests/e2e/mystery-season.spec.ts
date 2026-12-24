import { expect, test, type Page } from '@playwright/test';
import { FEATURES } from '../../shared/balance';
import { accuse, arrange, begin, choose, close, combine, dialog, enter, face, hearAll, look, open, readAll, startRun, target, tool, useFromBag } from './mystery-steps';

// The later episodes of 예굼탐정단 in the serverless preview: every kind of puzzle
// they add is played in a real browser, along the documented route. Spoilers.
test.skip(!FEATURES.mystery, '예굼탐정단 is closed (FEATURES.mystery is off)');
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
  for (let number = 1; number <= count; number++) localStorage.setItem(`yegoom:mystery:v1:preview:ep${String(number).padStart(2, '0')}:records`, JSON.stringify({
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

test('예굼탐정단 시즌: a new detective sees three seasons and can open only the first episode', async ({ page }) => {
  await page.goto(ROUTE);
  await expect(page.getByRole('tab')).toHaveText(['시즌 1', '시즌 2', '시즌 3']);
  const cases = page.locator('.mystery-episode');
  for (const [index, title] of [[2, '오늘 저녁, 골목극장'], [3, '여섯 시의 빈칸'], [1, '']] as const) {
    await page.getByRole('tab', { name: `시즌 ${index}` }).click();
    await expect(page.locator('.mystery-season')).toContainText(title);
    // One case to go on with and five more, each with its cover.
    await expect(cases).toHaveCount(6);
    await expect(page.locator('.mystery-episode img')).toHaveCount(6);
    await picturesLoaded(page, 6);
    for (let row = 1; row < 6; row++) {
      await expect(cases.nth(row)).toBeDisabled();
      await expect(cases.nth(row)).toContainText('잠김');
    }
    const start = page.locator('.bottom-bar .primary-button');
    if (index === 1) {
      await expect(cases.first()).toContainText('새 사건');
      await expect(start).toHaveText('사건 조사하기');
      await expect(start).toBeEnabled();
    } else {
      await expect(cases.first()).toContainText('잠김');
      await expect(cases.first().getByRole('button')).toHaveCount(0);
      await expect(start).toBeDisabled();
    }
    expect(await noOverflow(page)).toBe(true);
  }
  const photo = page.getByRole('button', { name: /함께 찍은 사진/ });
  await expect(photo).toContainText('0 / 6장');
  await photo.click();
  await expect(page.locator('.mystery-gallery')).toContainText('모두 찾으면 열려요');
  await expect(page.locator('.mystery-gallery.is-open')).toHaveCount(0);
  await page.getByRole('button', { name: '닫기', exact: true }).click();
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
  // Season 1 ends here, and its last scene leads straight into season 2.
  await expect(page.locator('.mystery-bridge.is-finale')).toContainText('시즌 1');
  await expect(page.locator('.mystery-bridge').first()).toContainText('손님의 두 번째 방문');
  await expect(page.getByRole('button', { name: /다음 사건: EP\.07/ })).toBeVisible();

  // All six hidden stories of season 1 found: the season list opens its gallery, and season 2 opens.
  await page.getByRole('button', { name: '에피소드 로비로' }).click();
  await page.getByRole('button', { name: '뒤로 가기' }).click();
  // Season 2 has the next thing to do, so it is the one shown.
  await expect(page.getByRole('tab', { name: '시즌 2' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.mystery-episode').first()).toContainText('새 사건');
  await expect(page.locator('.bottom-bar .primary-button')).toBeEnabled();
  await expect(page.locator('.mystery-episode').nth(1)).toBeDisabled();
  await page.getByRole('tab', { name: '시즌 1' }).click();
  await expect(page.locator('.mystery-episode .tab-chip.mint').filter({ hasText: '해결' })).toHaveCount(6);
  await page.getByRole('button', { name: /함께 찍은 사진/ }).click();
  await expect(page.locator('.mystery-gallery.is-open')).toBeVisible();
  await page.getByRole('button', { name: '닫기', exact: true }).click();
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

/** Hears all three statements at a named place. */
async function hearAt(page: Page, scene: '북쪽' | '동쪽' | '남쪽' | '서쪽', label: string) {
  await open(page, scene, label);
  for (let heard = 0; heard < 3; heard++) await dialog(page).getByRole('button', { name: '진술 듣기' }).first().click();
  await expect(dialog(page).locator('q')).toHaveCount(3);
  await close(page);
}

test('예굼탐정단 시즌 2: EP.07 — a preview before the shutter, a conclusion instead of a person, and a print to hand over', async ({ page }) => {
  test.setTimeout(120000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await cleared(page, 6);
  await begin(page, ROUTE, '네 번째 컷의 손님');
  // The room is a picture, every place is still in the list, and the new people have their portraits.
  await expect(page.locator('.mystery-scene.is-plain')).toHaveCount(0);
  await expect(page.locator('.mystery-targets li')).toHaveCount(3);

  await look(page, '남쪽', '작업 앞치마');
  await look(page, '남쪽', '덧문 걸쇠');
  await open(page, '북쪽', '네 컷 원본');
  await choose(page, '앞 컷', '②');
  await choose(page, '바로 다음 컷', '③');
  await choose(page, '달라진 것', '호빵의 크기');
  await press(page, '비교 결과 적기');
  await expect(dialog(page).getByRole('alert')).toContainText('글씨가 나타나');
  await choose(page, '앞 컷', '③');
  await choose(page, '바로 다음 컷', '④');
  await choose(page, '달라진 것', '거울 속 뒤집힌 글씨');
  await press(page, '비교 결과 적기');
  await expect(dialog(page).locator('.mystery-gains li')).toHaveCount(1);
  await close(page);

  await look(page, '동쪽', '골목 건너 인형극 창');
  await look(page, '동쪽', '수선 견본 카드');
  await open(page, '동쪽', '손 대조판');
  await choose(page, '손의 주인', '토끼');
  await choose(page, '손목 수선 흔적', '반달 · 두 매듭');
  await press(page, '대조 결과 적기');
  await close(page);

  await look(page, '북쪽', '출력대');
  await open(page, '서쪽', '작은 전달구');
  await expect(dialog(page).locator('.mystery-pieces')).toContainText('여분 인화지');
  await choose(page, '봉투', '다음 공연 포스터');
  await press(page, '봉투에 넣고 펼쳐 보기');
  await expect(dialog(page).getByRole('alert')).toContainText('포스터 봉투');
  await choose(page, '봉투', '오늘 함께 찍은 사진');
  await press(page, '봉투에 넣고 펼쳐 보기');
  await close(page);

  await look(page, '남쪽', '촬영 의자');
  await open(page, '서쪽', '진술 카드');
  await picturesLoaded(page, 4);
  await close(page);
  await hearAt(page, '서쪽', '진술 카드');
  await readAll(page);
  // A conclusion with the record that only clears Dudu is told why it falls short.
  await accuse(page, '맞은편 토끼 인형이 덧문 거울에 비쳤다', ['수선 견본 대조', '두 사람의 자리']);
  await expect(dialog(page).getByRole('alert')).toContainText('경로');
  await close(page);
  await accuse(page, '맞은편 토끼 인형이 덧문 거울에 비쳤다', ['덧문이 움직인 두 컷', '수선 견본 대조']);
  await solvedMark(page);
  await close(page);

  await open(page, '북쪽', '네 컷 카메라');
  await choose(page, '걸쇠', '벽 쪽 걸쇠');
  await choose(page, '신호', '토끼 브이');
  await expect(dialog(page).locator('.mystery-preview')).toContainText('천장');
  await press(page, '셔터 누르기');
  await expect(dialog(page).getByRole('alert')).toContainText('천장');
  await choose(page, '걸쇠', '가운데 걸쇠');
  await expect(dialog(page).locator('.mystery-preview')).toContainText('매듭 둘');
  await press(page, '셔터 누르기');
  // The last puzzle waits for the player to hand the print over.
  await expect(dialog(page)).toContainText('재현 성공');
  expect(await saved(page, 'ep07')).toMatchObject({ status: 'playing', solvedPuzzleIds: expect.arrayContaining(['p5']) });
  expect(await noOverflow(page)).toBe(true);
  await press(page, '사진 인쇄해서 건네기');
  await expect(page.locator('.mystery-ending')).toBeVisible();
  expect(await saved(page, 'ep07')).toMatchObject({ status: 'completed', ending: 'true', wrongAttempts: { p1: 1, p3: 1, p4: 1, p5: 1 } });
  await expect(page.locator('.mystery-bridge')).toContainText('달이 없어졌거든요');
  expect(errors).toEqual([]);
});

test('예굼탐정단 시즌 2: EP.11 — two features picked at once, five prints in order, and the last episode of the season', async ({ page }) => {
  test.setTimeout(120000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await cleared(page, 10);
  await begin(page, ROUTE, '한쪽 바퀴의 서명');

  await look(page, '동쪽', '정차 사진 세 장');
  await open(page, '동쪽', '바퀴 확대대');
  await dialog(page).getByRole('checkbox', { name: '달 모양 포스터' }).click();
  await dialog(page).getByRole('checkbox', { name: '왼쪽 바퀴의 반달 홈' }).click();
  // Only two can be picked.
  await expect(dialog(page).getByRole('checkbox', { name: '각 상점의 차양' })).toHaveAttribute('aria-disabled', 'true');
  await press(page, '같은 수레인지 확인');
  await expect(dialog(page).getByRole('alert')).toContainText('무대 아래');
  await dialog(page).getByRole('checkbox', { name: '달 모양 포스터' }).click();
  await dialog(page).getByRole('checkbox', { name: '왼쪽 차축 매듭의 두 갈래 짧은 끝' }).click();
  await press(page, '같은 수레인지 확인');
  await expect(dialog(page).locator('.mystery-gains li')).toHaveCount(1);
  await close(page);

  await look(page, '동쪽', '가게 표식 견본');
  await look(page, '남쪽', '분류되지 않은 인화지');
  await open(page, '남쪽', '필름 맞춤대');
  await arrange(page, ['A · 가방 멘 토끼와 사진관', 'X · 사진관·세탁소를 함께 지난 수레', 'B · 천 개울과 세탁소', 'Y · 세탁소·빵집 사이 수레', 'C · 지붕 창과 빵집'], '필름 순서 맞추기');
  await expect(dialog(page).locator('.mystery-gains li')).toHaveCount(1);
  await close(page);

  await look(page, '서쪽', '작은 발판 사진');
  await open(page, '서쪽', '사진을 감싼 종이');
  await choose(page, '아래 절반을', '반 바퀴 돌린다');
  await choose(page, '붙일 자리', '위쪽 사진 밑에');
  await press(page, '모서리 이어 보기');
  await expect(dialog(page).getByRole('alert')).toContainText('빗금');
  await choose(page, '아래 절반을', '그대로 둔다');
  await press(page, '모서리 이어 보기');
  await close(page);

  await look(page, '북쪽', '마지막 사진 뒷면');
  await hearAt(page, '남쪽', '세 가게의 음성엽서');
  await readAll(page);
  await accuse(page, '세 가게 앞을 순회한 수레 한 대와 그 뒤를 따라간 관객', ['세 정차 사진의 같은 수레', '이어진 이동 인화지']);
  await solvedMark(page);
  await close(page);

  await look(page, '북쪽', '낡은 포스터');
  await open(page, '북쪽', '접이식 표지판');
  await choose(page, '사진관 칸', '천 개울');
  await choose(page, '세탁소 칸', '가방 멘 토끼');
  await choose(page, '빵집 칸', '지붕 창');
  await press(page, '표식 끼우기');
  await expect(dialog(page).getByRole('alert')).toContainText('메고 나온');
  await choose(page, '사진관 칸', '가방 멘 토끼');
  await choose(page, '세탁소 칸', '천 개울');
  await press(page, '표식 끼우기');
  await press(page, '펼쳐서 단추에게 건네기');
  await expect(page.locator('.mystery-ending')).toBeVisible();
  expect(await saved(page, 'ep11')).toMatchObject({ status: 'completed', ending: 'true' });
  await page.getByRole('button', { name: /다음 사건: EP\.12/ }).click();
  await expect(page.locator('.mystery-lobby')).toContainText('달토끼가 집에 가는 길');
  expect(await noOverflow(page)).toBe(true);
  expect(errors).toEqual([]);
});
