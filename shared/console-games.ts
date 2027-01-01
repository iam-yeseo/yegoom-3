import { clock, gold, hour, num, pick, prize, say, TIE_OPTIONS, type Card, type Subject } from './console';
import { restCard } from './console-rest';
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
    restCard(id),
  ] };
}

const hours = (id: string): Card => ({ title: '판이 열리는 시각', when: 'tomorrow', tab: '시간', lines: [
  num(`hours.${id}.intervalHours`, '몇 시간마다', '시간', 1, 24),
  hour(`hours.${id}.startHour`, '첫 판', 0, 23),
] });

export const GAME_SUBJECTS: Subject[] = [
  prediction('wake', '기상시간 맞히기', ['06:00:00', '12:00:00'], null),
  prediction('commute', '출근 시간 맞히기', ['12:00:00', '23:30:00'], '12:10:00'),
  prediction('offwork', '퇴근시간 맞히기', ['12:00:00', '23:00:00'], null),
  prediction('luck', '행운 점수 맞히기', ['12:00:00', '23:30:00'], '12:10:00'),
  { id: 'vault', name: '금고 털기', cards: [
    { title: '열리는 시간', when: 'tomorrow', tab: '시간', lines: [
      num('vault.rounds', '하루 횟수', '번', 1, 4), { label: '열릴 수 있는 시간', pair: [hour('vault.firstHour', '가장 이른 시각', 0, 22), hour('vault.lastHour', '가장 늦은 시각', 0, 22)] },
      num('vault.gapHours', '다음 금고까지', '시간', 1, 12, { desc: '두 금고가 적어도 이만큼 떨어져서 열려요' }), num('vault.durationMs', '열려 있는 시간', '분', 10, 60, { step: 10, scale: 60_000 }),
      say('오늘 열리는 시각', '운영자에게도 비공개'),
    ], check: read => Number(read('vault.firstHour')) + (Number(read('vault.rounds')) - 1) * Number(read('vault.gapHours')) > Number(read('vault.lastHour'))
      ? '이 시간 안에 금고가 다 열릴 수 없어요. 횟수나 간격을 줄이거나 시간을 넓혀 주세요.' : null },
    restCard('vault'),
  ] },
  { id: 'bingo', name: '빙고 플러스', cards: [
    { title: '판 만들기', when: 'board', lines: [num('bingo.words', '낱말 수', '개', 25, 100, { step: 5 }), num('bingo.items', '아이템 수', '개', 0, 8, { desc: '0개면 아이템 없이 해요' })] },
    restCard('bingo'),
  ] },
  ...(['freethrow', 'curling', 'penalty', 'subway'] as const).map((id): Subject => ({ id, name: { freethrow: '자유투 익스트림', curling: '컬링', penalty: '승부차기', subway: '초속 0cm' }[id], cards: [hours(id), restCard(id)] })),
  { id: 'claw', name: '캐릭터 뽑기', cards: [
    { title: '집게 힘', when: 'now', lines: [
      num('grip.payoutEvery', '센 집게가 오는 주기', '번마다', 1, 50, { secret: true, desc: '플레이어에게는 보이지 않아요' }),
      num('grip.weakPickup', '약한 집게로 들 때', '%', 5, 100, { scale: .01, step: 5, secret: true }), num('grip.weakCarry', '약한 집게로 옮길 때', '%', 5, 100, { scale: .01, step: 5, secret: true }),
    ] },
    restCard('claw'),
  ] },
  { id: 'bungeo', name: '붕어빵 타이쿤', cards: [hours('bungeo'), restCard('bungeo')] },
];
