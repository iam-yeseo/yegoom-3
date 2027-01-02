import { clock, flag, gold, hour, num, pick, prize, say, TIE_OPTIONS, type Card, type Subject } from './console';
import { restCard } from './console-rest';
import { LINK_MINUTES } from './stock-games';
import { durationLabel } from './game-settings';
import type { GameId } from './types';

type Row = { maxDifference: number; points: number };
const SCORE_ROWS = 10;
/** The rows of a prediction's score table: the widest gap that still earns each amount. */
const scoreTable = (id: GameId) => ({
  type: 'table' as const, key: `${id}.scoreTable`, label: '차이별 점수',
  rows: (value: unknown) => (value as Row[]).map(row => `${row.maxDifference === 0 ? '정확히' : id === 'luck' ? `${row.maxDifference}점` : durationLabel(row.maxDifference)} ${row.points}점`),
  valid: (value: unknown) => {
    if (!Array.isArray(value) || value.length < 1 || value.length > SCORE_ROWS) return `차이별 점수는 1줄부터 ${SCORE_ROWS}줄까지 둘 수 있어요.`;
    const limit = id === 'luck' ? 100 : 86_399;
    for (const [index, row] of (value as Row[]).entries()) {
      if (!row || typeof row !== 'object' || Object.keys(row).some(key => key !== 'maxDifference' && key !== 'points')) return '차이별 점수를 다시 확인해 주세요.';
      if (!Number.isInteger(row.maxDifference) || row.maxDifference < 0 || row.maxDifference > limit) return '차이를 다시 확인해 주세요.';
      if (typeof row.points !== 'number' || row.points < 0 || row.points > 100 || !Number.isInteger(row.points * 2)) return '점수는 0점부터 100점까지 0.5점 단위로 적어 주세요.';
      if (index && row.maxDifference <= value[index - 1].maxDifference) return '차이는 위에서 아래로 갈수록 커져야 해요.';
    }
    return null;
  },
});
/** How the answer moves a share. The screen draws the curve under it (src/admin/Link.tsx). */
const link = (id: GameId): Card => ({ title: '주가 연동', when: 'tomorrow', tab: '주가', wide: true, gate: `link.${id}.on`, off: '결과가 나와도 주가를 움직이지 않아요.', lines: [
  { type: 'stock', key: `link.${id}.ticker`, label: '움직일 종목' },
  ...(id === 'luck' ? [num('link.luck.drop', '이만큼 낮으면 최대로 내려요', '점', 1, 50, { desc: '100점이면 늘 최대로 올라요' })]
    : [num(`link.${id}.percent`, `${LINK_MINUTES}분 차이마다`, '%', 0.5, 30, { step: 0.5 })]),
  num(`link.${id}.max`, '최대', '%', 1, 30, { desc: '하루 변동폭보다 더 움직이지는 않아요' }),
  pick(`link.${id}.better`, '주가가 오를 때', id === 'luck' ? [['high', '평소보다 높으면'], ['low', '평소보다 낮으면']] : [['early', '평소보다 빠르면'], ['late', '평소보다 늦으면']]),
  num(`link.${id}.rounds`, '평소를 정하는 기록', '번', 3, 60, { desc: '최근 결과의 가운데 값을 평소로 봐요' }),
] });
function prediction(id: GameId, name: string, close: readonly [string, string], open: string | null): Subject {
  return { id, name, cards: [
    { title: id === 'commute' ? '시간과 장소' : '시간', when: 'tomorrow', tab: '시간', lines: [
      clock(`${id}.deadline`, '예측 마감', ...close, id === 'wake' ? { desc: '먼저 일어나면 그때 바로 마감돼요' } : {}),
      open ? clock(`${id}.revealTime`, '결과 발표', open, '23:40:00', { desc: '마감보다 늦은 시각만 고를 수 있어요' })
        : say('결과 발표', id === 'wake' ? '기상을 기록하면 바로' : '퇴근을 기록하면 바로'),
      ...(id === 'commute' ? [num('office.radius', '도착으로 보는 거리', 'm', 50, 500, { step: 10, desc: '회사에서 이 안에 들어오면 기록해요' })] : []),
    ], check: read => open && String(read(`${id}.revealTime`)) <= String(read(`${id}.deadline`)) ? '결과 발표는 예측 마감보다 늦어야 해요.' : null },
    { title: '차이별 점수', when: 'tomorrow', tab: '보상', lines: [scoreTable(id)] },
    { title: '순위별 보상', when: 'tomorrow', tab: '보상', lines: [
      gold(`${id}.participationGold`, '참여 보상', 10, 10_000),
      ...[1, 2, 3, 4].map(place => prize(`${place}등`, `${id}.placeScore.${place - 1}`, `${id}.placeGold.${place - 1}`)),
      num(`${id}.minPlayers`, '최소 참여 인원', '명', 1, 20, { desc: '모자라면 순위 보상이 없어요' }),
      num(`${id}.placeWithin`, '순위에 드는 차이', id === 'luck' ? '점' : '분', 0, id === 'luck' ? 100 : 720, { scale: id === 'luck' ? 1 : 60, zero: '제한 없음', desc: '이보다 많이 틀리면 순위 보상을 받지 못해요' }),
      pick(`${id}.tie`, '공동 순위', TIE_OPTIONS, { desc: '나눠 받으면 함께 차지한 순위의 보상을 똑같이 나눠요' }),
    ] },
    link(id),
    restCard(id),
  ] };
}

const MINUTE = { scale: 60_000 };
/** Players who wait on someone else may go on without them after this long. */
const skip = (id: string, label: string) => num(`${id}.skipAfterMs`, label, '분', 1, 120, MINUTE);
const places = (id: string) => [1, 2, 3].map(place => prize(`${place}등`, `${id}.rankScores.${place - 1}`, `${id}.rankGold.${place - 1}`));
const grace = (key: string) => num(key, '늦게 시작했을 때 여유', '분', 0, 30, { ...MINUTE, step: 5, desc: '다음 판이 열린 뒤에도 이만큼은 마칠 수 있어요' });
/** The best single run of the day, paid at 04:00 the next morning. */
const best = (id: string): Card => ({ title: '오늘의 1등 보상', when: 'tomorrow', tab: '보상', desc: '하루 중 가장 좋은 기록을 낸 사람에게 다음 날 새벽 4시에 줘요.', lines: [
  prize('1등', `best.${id}.score`, `best.${id}.gold`), num(`best.${id}.minPlayers`, '최소 참여 인원', '명', 1, 20),
] });
const UNIT = 6, sixths = (value: unknown) => Number(value) % UNIT === 0;
const hours = (id: string, late?: string): Card => ({ title: '판이 열리는 시각', when: 'tomorrow', tab: '시간', lines: [
  num(`hours.${id}.intervalHours`, '몇 시간마다', '시간', 1, 24),
  hour(`hours.${id}.startHour`, '첫 판', 0, 23),
  ...(late ? [grace(late)] : []),
] });

export const GAME_SUBJECTS: Subject[] = [
  prediction('wake', '기상 시간 맞히기', ['06:00:00', '12:00:00'], null),
  prediction('commute', '출근 시간 맞히기', ['12:00:00', '23:30:00'], '12:10:00'),
  prediction('offwork', '퇴근 시간 맞히기', ['12:00:00', '23:00:00'], null),
  prediction('luck', '행운 점수 맞히기', ['12:00:00', '23:30:00'], '12:10:00'),
  { id: 'catchmind', name: '캐치마인드', cards: [
    { title: '보상', when: 'board', tab: '보상', lines: [prize('맞힌 사람', 'catchmind.score', 'catchmind.gold'), prize('그린 사람', 'catchmind.painterScore', 'catchmind.painterGold', { desc: '누군가 맞혔을 때만 받아요' })] },
    { title: '진행', when: 'board', lines: [
      num('catchmind.hintAfter', '힌트가 나오는 때', '번 틀리면', 1, 50), num('catchmind.endAfter', '정답을 공개하는 때', '번 틀리면', 2, 100), skip('catchmind', '차례를 넘길 수 있는 때'),
    ], check: read => Number(read('catchmind.hintAfter')) >= Number(read('catchmind.endAfter')) ? '힌트는 정답을 공개하기 전에 나와야 해요.' : null },
    restCard('catchmind'),
  ] },
  { id: 'vault', name: '금고 털기', cards: [
    { title: '상금', when: 'tomorrow', tab: '보상', lines: [
      { label: '새 금고의 상금', pair: [gold('vault.minBase', '가장 적을 때', 500, 1_000_000), gold('vault.maxBase', '가장 많을 때', 500, 1_000_000)] },
      num('vault.maxCarries', '상금을 넘기는 횟수', '번', 0, 10, { zero: '넘기지 않음', desc: '아무도 가져가지 못하면 다음 금고에 더해요' }), gold('vault.maxCarry', '넘기는 상금 한도', 1000, 10_000_000),
    ], check: read => Number(read('vault.minBase')) < 1 ? '새 금고의 상금은 1G부터 정할 수 있어요.'
      : Number(read('vault.minBase')) > Number(read('vault.maxBase')) ? '가장 적은 상금이 가장 많은 상금보다 커요.' : null },
    { title: '벌금', when: 'tomorrow', tab: '보상', lines: [
      gold('vault.fine', '혼자 욕심냈을 때', 100, 100_000), num('vault.failureFinePercent', '모두 실패했을 때', '%', 0, 50, { zero: '벌금 없음', desc: '가진 골드에서 이만큼 내요' }),
    ] },
    { title: '열리는 시간', when: 'tomorrow', tab: '시간', lines: [
      num('vault.rounds', '하루 횟수', '번', 1, 4), { label: '열릴 수 있는 시간', pair: [hour('vault.firstHour', '가장 이른 시각', 0, 22), hour('vault.lastHour', '가장 늦은 시각', 0, 22)] },
      num('vault.gapHours', '다음 금고까지', '시간', 1, 12, { desc: '두 금고가 적어도 이만큼 떨어져서 열려요' }), num('vault.durationMs', '열려 있는 시간', '분', 10, 60, { step: 10, scale: 60_000 }),
      say('오늘 열리는 시각', '운영자에게도 비공개'),
    ], check: read => Number(read('vault.firstHour')) + (Number(read('vault.rounds')) - 1) * Number(read('vault.gapHours')) > Number(read('vault.lastHour'))
      ? '이 시간 안에 금고가 다 열릴 수 없어요. 횟수나 간격을 줄이거나 시간을 넓혀 주세요.' : null },
    restCard('vault'),
  ] },
  { id: 'quiz', name: '벼락퀴즈대회', cards: [
    { title: '상금과 점수', when: 'tomorrow', tab: '보상', desc: '둘이나 셋이 맞혀도 똑같이 나눌 수 있게 6의 배수로만 정해요.', lines: [
      { label: '상금', pair: [num('quiz.minPrize', '가장 적은 상금', 'G', 0, 100_000, { step: 60 }), num('quiz.maxPrize', '가장 많은 상금', 'G', 0, 100_000, { step: 60 })] },
      { label: '점수', pair: [num('quiz.minScore', '가장 적은 점수', '점', 0, 60, { step: 6 }), num('quiz.maxScore', '가장 많은 점수', '점', 0, 60, { step: 6 })] },
      flag('quiz.carry', '못 나간 상금 넘기기', { desc: '아무도 못 맞히면 다음 문제에 더해요' }),
      num('quiz.dayGold', '하루 상금 한도', 'G', 0, 1_000_000, { step: 500, zero: '제한 없음', desc: '한 사람이 하루에 받을 수 있는 상금' }),
    ], check: read => !['minPrize', 'maxPrize', 'minScore', 'maxScore'].every(key => sixths(read(`quiz.${key}`))) ? '상금과 점수는 6의 배수로 적어 주세요.'
      : Number(read('quiz.minPrize')) > Number(read('quiz.maxPrize')) ? '가장 적은 상금이 가장 많은 상금보다 커요.'
      : Number(read('quiz.minScore')) > Number(read('quiz.maxScore')) ? '가장 적은 점수가 가장 많은 점수보다 커요.' : null },
    { title: '여러 명이 맞혔을 때', when: 'tomorrow', tab: '보상', lines: [
      pick('quiz.split', '상금 나누기', [['even', '똑같이'], ['fast', '빠른 순서대로']]),
      ...[1, 2, 3].map(place => num(`quiz.shares.${place - 1}`, `${place}번째`, '%', 0, 100, { step: 5, only: ['quiz.split', 'fast'] })),
      say('점수 나누기', '항상 똑같이'),
    ], check: read => { const shares = [0, 1, 2].map(index => Number(read(`quiz.shares.${index}`)));
      return shares[0]! + shares[1]! + shares[2]! !== 100 ? '세 사람의 몫을 더하면 100%가 되어야 해요.' : shares[0]! < shares[1]! || shares[1]! < shares[2]! ? '빠른 사람의 몫이 더 크거나 같아야 해요.' : null; } },
    { title: '문제와 시간', when: 'tomorrow', tab: '시간', lines: [
      { label: '문제가 나오는 시간', pair: [hour('quiz.firstHour', '첫 시각', 0, 23), hour('quiz.lastHour', '마지막 시각', 0, 23)] },
      { label: '하루 문제 수', pair: [num('quiz.minRounds', '가장 적은 날', '번', 1, 40), num('quiz.maxRounds', '가장 많은 날', '번', 1, 40)] },
      num('quiz.solveMs', '문제를 푸는 시간', '초', 10, 120, { scale: 1000, step: 5 }), say('한 문제가 열려 있는 시간', '10분'), say('오늘 열리는 시각', '운영자에게도 비공개'),
    ], check: read => { const first = Number(read('quiz.firstHour')), last = Number(read('quiz.lastHour')), most = Number(read('quiz.maxRounds'));
      return first > last ? '마지막 시각이 첫 시각보다 빨라요.' : Number(read('quiz.minRounds')) > most ? '가장 적은 날의 문제 수가 더 많아요.'
        // Ten-minute marks, with an empty one between two questions.
        : (last - first) * 6 + 1 < most * 2 - 1 ? `이 시간에는 하루 ${(last - first) * 3 + 1}문제까지 낼 수 있어요.` : null; } },
    { title: 'AI 출제', when: 'now', lines: [num('quiz.ai.dayMicroUsd', '하루 예산', '달러', 0, 5, { step: 0.1, scale: 1_000_000, secret: true, desc: '다 쓰면 그날은 미리 만든 문제만 내요' })] },
    restCard('quiz'),
  ] },
  { id: 'snack', name: '예기요', cards: [
    { title: '메뉴별 보상', when: 'tomorrow', tab: '보상', lines: [
      ...[1, 2, 3, 4, 5].map(menu => prize(`${menu}번째 메뉴`, `snack.points.${menu - 1}`, `snack.gold.${menu - 1}`)), num('snack.minPlayers', '최소 참여 인원', '명', 2, 20, { desc: '모자라면 판을 취소해요' }),
    ] },
    { title: '야식과 주가', when: 'tomorrow', tab: '주가', lines: [
      num('snack.percentPerCard', '평균이 1 커질 때마다', '%', 0, 10, { step: 0.5, zero: '움직이지 않음', desc: '낸 카드의 평균에서 3을 뺀 만큼 그 가게의 주가가 움직여요' }), num('snack.maxPercent', '최대', '%', 0.5, 20, { step: 0.5 }),
    ] },
    { title: '주문 시간', when: 'now', tab: '시간', lines: [say('주문 마감', '21시')] },
    restCard('snack'),
  ] },
  { id: 'bingo', name: '빙고 플러스', cards: [
    { title: '등수 보상', when: 'board', tab: '보상', lines: [...places('bingo'), num('bingo.paidPlayers', '보상을 주는 최소 인원', '명', 2, 20, { desc: '모자라면 등수만 가려요' })] },
    { title: '판 만들기', when: 'board', lines: [num('bingo.words', '낱말 수', '개', 25, 100, { step: 5 }), num('bingo.items', '아이템 수', '개', 0, 8, { desc: '0개면 아이템 없이 해요' }), skip('bingo', '차례를 넘길 수 있는 때')] },
    restCard('bingo'),
  ] },
  { id: 'yacht', name: '야추다이스', cards: [
    { title: '등수 보상', when: 'board', tab: '보상', lines: [...places('yacht'), num('yacht.paidPlayers', '보상을 주는 최소 인원', '명', 2, 20, { desc: '모자라면 등수만 가려요' }), pick('yacht.tie', '공동 순위', TIE_OPTIONS)] },
    { title: '진행', when: 'board', lines: [skip('yacht', '차례를 넘길 수 있는 때')] },
    restCard('yacht'),
  ] },
  { id: 'toilet', name: '변기 폭파', cards: [
    { title: '보상', when: 'tomorrow', tab: '보상', lines: [
      num('toilet.loseScore', '터뜨린 사람', '점', -50, 0, { step: 0.5, zero: '벌점 없음' }), prize('나머지 사람', 'toilet.winScore', 'toilet.winGold'),
    ] },
    { title: '진행', when: 'tomorrow', lines: [
      num('toilet.slotsPerPlayer', '한 사람이 누르는 횟수', '번', 3, 30), num('toilet.minPlayers', '최소 참여 인원', '명', 2, 20), skip('toilet', '대신 누를 수 있는 때'),
    ] },
    { title: '열리는 판', when: 'tomorrow', tab: '시간', lines: [flag('toilet.open.am', '오전 판', { desc: '0시부터 12시까지' }), flag('toilet.open.pm', '오후 판', { desc: '12시부터 23시 50분까지' })],
      check: read => !read('toilet.open.am') && !read('toilet.open.pm') ? '오전과 오후 중 하나는 켜 주세요. 모두 쉬려면 운영 스위치를 꺼 주세요.' : null },
    restCard('toilet'),
  ] },
  { id: 'freethrow', name: '자유투 익스트림', cards: [
    { title: '보상', when: 'board', tab: '보상', lines: [prize('골 하나', 'freethrow.goalScore', 'freethrow.goalGold', { step: 5 }), say('한 세트 시간', '30초')] },
    best('freethrow'), hours('freethrow', 'freethrow.graceMs'), restCard('freethrow'),
  ] },
  { id: 'curling', name: '컬링', cards: [
    { title: '보상', when: 'board', tab: '보상', lines: [gold('arcade.curling.gold', '하우스에 남은 스톤 하나', 5), say('위치별 점수', '10 · 8 · 6 · 4 · 2 · 1점')] },
    best('curling'), hours('curling', 'arcade.curling.graceMs'), restCard('curling'),
  ] },
  { id: 'penalty', name: '승부차기', cards: [
    { title: '보상', when: 'board', tab: '보상', lines: [prize('골 하나', 'arcade.penalty.score', 'arcade.penalty.gold', { step: 5 }), say('한 세트', '10번 차기')] },
    best('penalty'), hours('penalty', 'arcade.penalty.graceMs'), restCard('penalty'),
  ] },
  { id: 'subway', name: '초속 0cm', cards: [
    { title: '정지선과의 거리별 보상', when: 'board', tab: '보상', desc: '적은 거리까지 멈추면 그 골드를 받아요.', lines: [
      gold('subway.tiers.0.gold', '정확히 0cm', 100),
      ...[1, 2, 3, 4].map(tier => ({ label: `${tier}단계`, pair: [num(`subway.tiers.${tier}.maxCm`, `${tier}단계 거리`, 'cm', 1, 2000, { step: 10 }), gold(`subway.tiers.${tier}.gold`, `${tier}단계 골드`, 50)] as const })),
      gold('subway.otherGold', '그 밖에', 10),
    ], check: read => [2, 3, 4].some(tier => Number(read(`subway.tiers.${tier}.maxCm`)) <= Number(read(`subway.tiers.${tier - 1}.maxCm`))) ? '거리는 아래로 갈수록 멀어져야 해요.' : null },
    best('subway'), hours('subway', 'subway.graceMs'), restCard('subway'),
  ] },
  { id: 'claw', name: '캐릭터 뽑기', cards: [
    { title: '보상', when: 'now', tab: '보상', lines: [prize('인형 하나', 'claw.dollScore', 'claw.dollGold'), prize('기계를 비우면', 'claw.clearScore', 'claw.clearGold')] },
    { title: '뽑기 횟수 가격', when: 'now', tab: '보상', lines: [0, 1, 2].map(pack => ({ label: `${pack + 1}번째 묶음`, pair: [num(`claw.packs.${pack}.plays`, `${pack + 1}번째 횟수`, '회', 1, 100), num(`claw.packs.${pack}.gold`, `${pack + 1}번째 가격`, 'G', 10, 1_000_000, { step: 100 })] as const })),
      check: read => [1, 2].some(pack => Number(read(`claw.packs.${pack}.plays`)) <= Number(read(`claw.packs.${pack - 1}.plays`))) ? '횟수는 아래로 갈수록 많아져야 해요.' : null },
    { title: '인형 등급이 나올 비율', when: 'now', desc: '새로 채우는 기계부터 이 비율로 담아요.', lines: [['1', '일반'], ['2', '희귀'], ['3', '영웅'], ['4', '전설']].map(([grade, name]) => num(`dolls.${grade}.share`, name!, '%', 0, 100, { scale: 100, step: 0.5 })),
      check: read => [1, 2, 3, 4].reduce((sum, grade) => sum + Number(read(`dolls.${grade}.share`)), 0) !== 10_000 ? '네 등급을 더하면 100%가 되어야 해요.' : null },
    { title: '집게 힘', when: 'now', lines: [
      num('grip.payoutEvery', '센 집게가 오는 주기', '번마다', 1, 50, { secret: true, desc: '플레이어에게는 보이지 않아요' }),
      num('grip.weakPickup', '약한 집게로 들 때', '%', 5, 100, { scale: .01, step: 5, secret: true }), num('grip.weakCarry', '약한 집게로 옮길 때', '%', 5, 100, { scale: .01, step: 5, secret: true }),
    ] },
    restCard('claw'),
  ] },
  { id: 'yacht-single', name: '야추다이스 싱글', cards: [
    { title: '보상', when: 'now', tab: '보상', lines: [gold('yacht.singleGold', '매일 첫 굴림', 10, 10_000)] }, restCard('yacht-single'),
  ] },
  { id: 'escape', name: '예굼방탈출', cards: [
    { title: '첫 탈출 보상', when: 'now', tab: '보상', desc: '편마다 처음 탈출한 사람이 받아요. 이미 탈출한 편에는 주지 않아요.', lines: [prize('한 편', 'escape.firstScore', 'escape.firstGold')] }, restCard('escape'),
  ] },
  { id: 'bungeo', name: '붕어빵 타이쿤', cards: [hours('bungeo'), restCard('bungeo')] },
];
