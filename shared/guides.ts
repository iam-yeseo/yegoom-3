import {
  ARCADE_RULES, BINGO_RULES, CATCHMIND_RULES, FREETHROW_RULES, KUJI_RULES, LOTTO_RULES, OFFICE_RULES, PREDICTION_RULES, QUIZ_RULES, REST_RULES,
  SOLO_HOURS, SUBWAY_RULES, TAG_EVOLUTION_RULES, TOILET_RULES, VAULT_RULES, YACHT_RULES, rewardText, type RestGame, type SoloHours,
} from './balance';
import { durationLabel } from './game-settings';
import { GAME_OFF_MESSAGE, REST_MESSAGE, SHOP_OFF_MESSAGE, SWITCH_SHOP, type SwitchId } from './game-switches';
import { kujiCount } from './kuji';
import { live } from './live';
import { SNACK_RULES } from './snack';
import { limitText, shopPrice } from './shop-rules';
import { soloHoursText } from './solo-hours';
import { LINK_RULES } from './stock-games';
import { stockInfo } from './stocks';
import type { GameId, PredictionRules } from './types';
import { mendEnding } from './words';

/**
 * 설명 글: what players read under 게임 방법, on a day off and while something is switched off.
 *
 * The lines here are the original ones. An operator may write others (`TEXTS`), and may go back at any time.
 * `{마감 시각}` stands for a number out of the settings, so a guide is right again the moment a rule changes.
 * `**…**` is bold. A line whose number does not exist right now (no fine, no limit) is not shown.
 */
const CLOSABLE = ['wake', 'commute', 'offwork', 'luck', 'catchmind', 'vault', 'quiz', 'snack', 'bingo', 'yacht', 'yacht-single', 'toilet', 'freethrow', 'curling',
  'penalty', 'subway', 'claw', 'escape', 'bungeo', 'speetto', 'lotto', 'slot', 'tag', 'kuji'] as const satisfies readonly SwitchId[];
const GUIDED = ['wake', 'commute', 'offwork', 'luck', 'catchmind', 'vault', 'quiz', 'snack', 'bingo', 'yacht', 'yacht-single', 'toilet', 'freethrow', 'curling',
  'penalty', 'subway', 'lotto', 'tag', 'kuji'] as const satisfies readonly (typeof CLOSABLE)[number][];
export type ClosableId = typeof CLOSABLE[number];
export type GuideId = typeof GUIDED[number];
export const isClosable = (id: string): id is ClosableId => (CLOSABLE as readonly string[]).includes(id);
export const isGuided = (id: string): id is GuideId => (GUIDED as readonly string[]).includes(id);
const nothing = <K extends string, T>(ids: readonly K[]) => Object.fromEntries(ids.map(id => [id, null])) as Record<K, T | null>;
/** What the operator wrote instead; null while the original stands. A closed text is '제목\n내용'. */
export const TEXTS = live('text', { guide: nothing<GuideId, readonly string[]>(GUIDED), rest: nothing<ClosableId, string>(CLOSABLE), off: nothing<ClosableId, string>(CLOSABLE) });
export const GUIDE_LINES = 16, GUIDE_LENGTH = 200;

/** What only the screen that shows a guide knows: a running game keeps the rules it began with. */
export interface Given {
  rules?: PredictionRules; name?: string; hours?: SoloHours;
  vault?: { firstHour: number; lastHour: number; durationMs: number }; rounds?: number;
  words?: number; items?: number;
  size?: number; price?: number; lastOne?: { lastOneScore: number; lastOneGold: number };
}
type Values = Record<string, string | null>;
interface Guide {
  lines: (given: Given) => string[];
  values: (given: Given) => Values;
  /** Each line is a heading and what it says, kept as '제목\n내용'. */
  titled?: true;
  /** What the screen draws by itself around the text. */
  auto?: string;
}
const gold = (amount: number) => `${amount.toLocaleString('ko-KR')}G`;
const minutes = (ms: number) => `${ms / 60_000}분`;
const span = (low: number, high: number) => low === high ? `${low}` : `${low}~${high}`;
function clock(time: string): string {
  const [h, m] = time.split(':').map(Number);
  return `${h}시${m ? ` ${m}분` : ''}`;
}
const places = (scores: readonly number[], golds: readonly number[], word: string, join = '과 ') =>
  scores.flatMap((score, at) => score || golds[at] ? [`${at + 1}등${word} ${rewardText(score, golds[at] ?? 0, '', join)}`] : []).join(', ') || null;
const some = (...words: (string | false | null | undefined)[]) => words.filter(Boolean).join(' ');

/** "주말과 공휴일에는 쉬어요." for the days a game rests, or nothing when it is open every day. */
export function restText(game: RestGame): string {
  const { weekend, holiday, extra } = REST_RULES.games[game];
  const days = [weekend && '주말', holiday && '공휴일'].filter(Boolean).join('과 ');
  return days ? `${days}에는 쉬어요.` : extra ? '운영자가 정한 날에는 쉬어요.' : '';
}

function prediction(id: GameId): Guide {
  const rulesOf = (given: Given) => given.rules ?? PREDICTION_RULES[id] as PredictionRules;
  const reveal = id === 'commute' || id === 'luck';
  const own: Record<GameId, string[]> = {
    wake: ['{출제자}이 ‘기상했어요’를 누른 시각이 정답이 되고, 바로 공개돼요.'],
    commute: ['{출제자}이 회사에서 {도착 거리} 안에 도착해 출근을 확정한 시각을 초 단위로 맞혀요. 위치를 받을 수 없을 때만 수동으로 확정할 수 있어요.',
      '한 번 확정한 시각은 바꿀 수 없어요. {공개 시각}에 자동으로 공개되고, 미리 공개할 수도 있어요.',
      '공개된 출근 시각은 {연동 종목} 주가에 반영돼요. 출제자는 주가에 반영될 때까지 {연동 종목}을 거래할 수 없어요.'],
    offwork: ['{출제자}이 정한 퇴근 시각에 자동으로 공개돼요. 미리 공개할 수도 있어요.'],
    luck: ['{출제자}의 점수를 힌트를 보고 맞혀요. {공개 시각}에 자동으로 공개되고, 미리 공개할 수도 있어요.'],
  };
  return {
    auto: '이 글 아래의 차이별 점수 표는 설정한 점수로 저절로 만들어져요.',
    lines: given => {
      const rules = rulesOf(given), paid = places(rules.placeScore, rules.placeGold, '은', ' ');
      return [
        '{쉬는 날} {마감 시각}까지 예측할 수 있어요. 정답이 먼저 공개되면 예측도 바로 마감돼요.', ...own[id],
        ...(id === 'wake' ? [] : ['출제자가 연차를 쓰면 이 게임만 쉬어요. 이미 받은 참여 보상은 그대로예요.']),
        rules.participationGold > 0 ? '처음 예측을 내면 바로 **참여 보상** {참여 보상}를 받아요. 고쳐 내도 다시 주지는 않아요.' : '이번 판은 참여 골드 보상이 없어요.',
        paid ? '정답과 가까운 순서대로 {순위 보상}를 더 받아요. {순위 조건}' : '이번 판은 순위 보상이 없어요.',
        '출제자는 자기 게임을 예측할 수 없어요. 정답이 없는 날은 결과를 기다리는 채로 남고, 참여 보상은 그대로예요.',
      ];
    },
    values: given => {
      const rules = rulesOf(given), link = LINK_RULES[id];
      return {
        '쉬는 날': restText(id), '마감 시각': clock(rules.deadline), ...(reveal ? { '공개 시각': clock(rules.revealTime ?? '') } : {}),
        출제자: `${given.name ?? '출제자'}님`, ...(id === 'commute' ? { '도착 거리': `${OFFICE_RULES.radius}m` } : {}),
        '연동 종목': link.on ? stockInfo(link.ticker)?.name ?? null : null,
        '참여 보상': rules.participationGold > 0 ? gold(rules.participationGold) : null,
        '순위 보상': places(rules.placeScore, rules.placeGold, '은', ' '),
        '순위 조건': some(rules.tie === 'all' ? '동점이면 모두 받아요.' : '동점이면 그 순위들의 보상을 똑같이 나눠요.',
          rules.minPlayers > 1 && `${rules.minPlayers}명이 안 되면 순위 보상이 없어요.`,
          rules.placeWithin > 0 && `${id === 'luck' ? `${rules.placeWithin}점` : durationLabel(rules.placeWithin)} 넘게 틀리면 순위 보상을 받지 못해요.`),
      };
    },
  };
}

/** The times a solo game opens, in the words of its own sets. */
const turns = (what: string) => `연습 모드는 횟수 제한도 보상도 없어요. 오늘은 한국 시간 {여는 시각}에 새 ${what} 열려요. 시작하면 그 시간의 기회를 쓴 거예요.`;
const opens = (id: 'freethrow' | 'curling' | 'penalty' | 'subway') => (given: Given) => soloHoursText(given.hours ?? SOLO_HOURS[id]);
/** People are counted in words where the sentence reads them aloud. */
const PEOPLE = ['', '한 명', '두 명', '세 명', '네 명', '다섯 명'];
export const people = (count: number): string => PEOPLE[count] ?? `${count}명`;
const yachtScores = ['왼쪽 여섯 칸에는 해당하는 눈만 더해요. 이 합이 {보너스 기준} 이상이면 보너스 {보너스}을 받아요.',
  '초이스는 모든 눈의 합이에요. 포카드와 풀하우스도 조건을 채우면 모든 눈을 더해요. 야추는 둘 다 인정돼요.',
  '스몰 스트레이트는 연속된 눈 네 개, 라지 스트레이트는 다섯 개예요. 순서는 상관없어요.'];
const yachtTurn = ['내 차례에는 주사위 다섯 개를 최대 세 번까지 굴려요. 남길 주사위는 눌러서 고정하고, 다시 누르면 풀려요.',
  '주사위를 굴리면 지금 넣을 수 있는 점수가 보여요. 체크가 있는 칸은 이미 기록했어요. +가 붙은 점수 중 하나를 고르세요. +0도 기록할 수 있어요. 한 번 적은 칸은 바꿀 수 없어요.'];
const yachtBonus = () => ({ '보너스 기준': `${YACHT_RULES.bonusThreshold}점`, 보너스: `${YACHT_RULES.bonus}점` });

export const GUIDES: Record<GuideId, Guide> = {
  wake: prediction('wake'), commute: prediction('commute'), offwork: prediction('offwork'), luck: prediction('luck'),
  catchmind: {
    lines: () => [
      '출제자가 정답을 직접 적고 그림을 그려요. 떠오르는 게 없으면 추천 제시어를 눌러 쓰거나 다른 제시어로 바꿀 수 있어요.',
      '정답은 띄어쓰기를 빼고 글자만 같으면 맞아요.',
      '{힌트가 나오는 오답} 오답에 첫 글자 힌트가 나오고, {판이 끝나는 오답} 오답이면 보상 없이 바로 끝나요.',
      '처음 맞힌 사람은 {맞힌 보상}를 받아요.',
      '누군가 맞히면 그림을 그린 사람도 {그린 보상}를 받아요.',
      '그림 공개와 정답은 매일 밤 11시 50분에 마감해요. 그림이 공개된 날 마감 전에 맞혀야 점수가 들어가고, 그 뒤에 맞히면 골드만 받아요.',
      '판이 끝나면 로그인 아이디 순서대로 다음 사람이 그림을 그려요.',
      '다음 출제자가 {차례를 넘기는 시간} 안에 시작하지 않으면 다른 사람이 차례를 넘길 수 있어요.',
    ],
    values: () => {
      const { hintAfter, endAfter, score, gold: paid, painterScore, painterGold, skipAfterMs } = CATCHMIND_RULES;
      return { '힌트가 나오는 오답': `${hintAfter}번째`, '판이 끝나는 오답': `${endAfter}번째`, '맞힌 보상': rewardText(score, paid, '박수'),
        '그린 보상': painterScore || painterGold ? rewardText(painterScore, painterGold) : null, '차례를 넘기는 시간': minutes(skipAfterMs) };
    },
  },
  vault: {
    lines: () => [
      '{오늘 일정} 한 번 열리면 {열려 있는 시간} 동안 참여할 수 있어요.',
      `기본 {기본 금액}에 지난번에 남은 돈을 더해요. ${VAULT_RULES.maxCarries && VAULT_RULES.maxCarry ? '남은 돈은 최대 {넘어가는 횟수}, {넘어가는 한도}까지 넘어가요.' : '남은 돈은 다음으로 넘어가지 않아요.'}`,
      '{넘어가는 횟수}째로 넘어온 금고는 황금 금고예요. 여기서도 남기면 그 돈은 사라져요.',
      '한 사람당 한 번, 1G 단위로 골라요. 냄새만 맡으면 0G예요. 확정한 뒤에는 바꿀 수 없어요.',
      '누가 얼마를 골랐는지는 마감까지 비밀! 합계가 금고 총액과 같거나 적으면 고른 만큼 받아요. 1G라도 넘으면 모두 빈손이에요.',
      `혼자서 금고 총액을 넘기면 즉시 체포돼요. ${VAULT_RULES.fine ? '벌금 {체포 벌금}를 내고 합계에서 빠져요. {체포 벌금}가 없으면 총액까지만 고를 수 있어요.' : '내 금액은 합계에서 빠져요.'}`,
      '합계가 금고 총액을 넘으면 참여자 모두 정산할 때 가진 골드의 {모두가 내는 벌금}를 벌금으로 내요. 0G를 고른 사람과 체포 벌금을 이미 낸 사람도 포함돼요. 주식 평가액은 제외하고 벌금은 1G 미만을 버려요.',
      '자리를 비워도 마감과 함께 정산돼요. 참여하지 않아도 지난 사건에서 닉네임과 선택 금액을 볼 수 있어요.',
    ],
    values: given => {
      const { minBase, maxBase, maxCarries, maxCarry, fine, failureFinePercent, rounds } = VAULT_RULES, { firstHour, lastHour, durationMs } = given.vault ?? VAULT_RULES, today = given.rounds ?? rounds;
      const carries = maxCarries && maxCarry;
      return {
        '오늘 일정': today ? `오늘은 총 ${today}회 열려요. ${firstHour === lastHour ? `${firstHour}시 정각` : `${firstHour}시부터 ${lastHour}시 사이 정각`}에 시작해요.` : '오늘은 더 열리는 금고가 없어요.',
        '열려 있는 시간': minutes(durationMs), '기본 금액': `${gold(minBase)}~${gold(maxBase)}`,
        '넘어가는 횟수': carries ? `${maxCarries}번` : null, '넘어가는 한도': carries ? gold(maxCarry) : null,
        '체포 벌금': fine ? gold(fine) : null, '모두가 내는 벌금': failureFinePercent ? `${failureFinePercent}%` : null,
      };
    },
  },
  quiz: {
    titled: true,
    lines: () => {
      const { split, dayGold, carry } = QUIZ_RULES;
      return [
        '언제 열려요?\n{나오는 시간} 사이, 하루 {하루 문제 수} 예고 없이 열려요. 한 번 열리면 {열려 있는 시간} 동안 풀 수 있어요.',
        '문제를 연 순간부터 {푸는 시간}\n페이지를 나가도 시간은 계속 가요. 시간을 넘기면 안 푼 걸로 남아요.',
        '보기 다섯 개 중 정답은 하나\n답은 한 번만 낼 수 있고, 맞았는지는 문제가 닫히면 공개해요.',
        `상금 {상금}${quizScores() ? ', 점수 {점수}' : ''}\n${split === 'fast' ? '상금은 빨리 푼 순서대로 {나누는 비율}으로 나누고, 점수는 똑같이 나눠요.' : '맞힌 사람끼리 똑같이 나눠요.'} 나누고 남는 소수점 아래는 버려요.${
          dayGold ? ' 상금은 하루에 {하루 상금 한도}까지 받을 수 있어요.' : ''}`,
        carry ? '아무도 못 맞히면 이월\n상금은 다음 문제에 그대로 얹혀요. 점수는 넘어가지 않아요.' : '아무도 못 맞히면\n상금과 점수는 사라져요. 다음 문제는 새 상금으로 열려요.',
      ];
    },
    values: () => {
      const { firstHour, lastHour, minRounds, maxRounds, slotMs, solveMs, minPrize, maxPrize, split, shares, dayGold } = QUIZ_RULES;
      return {
        '나오는 시간': `${firstHour}시부터 ${lastHour}시`, '하루 문제 수': `${span(minRounds, maxRounds)}번`, '열려 있는 시간': minutes(slotMs), '푸는 시간': `${solveMs / 1000}초`,
        상금: minPrize === maxPrize ? gold(maxPrize) : `${minPrize.toLocaleString('ko-KR')}~${gold(maxPrize)}`, 점수: quizScores(),
        '나누는 비율': split === 'fast' ? shares.filter(Boolean).join(' : ') : null, '하루 상금 한도': dayGold ? gold(dayGold) : null,
      };
    },
  },
  snack: {
    lines: () => [
      '월요일부터 금요일까지 매일 새로운 메뉴 다섯 가지가 열려요. **밤 9시 전**까지 주문하고 수정할 수 있어요.',
      '메뉴마다 1~5 카드를 한 장씩 담아요. 이미 쓴 카드를 고르면 두 메뉴의 카드가 바뀌어요.',
      '밤 9시에 같은 메뉴에 **겹친 숫자는 모두 탈락**해요. 남은 숫자 중 가장 큰 카드를 낸 사람이 메뉴 점수를 받아요.',
      '5 · 5 · 3 · 1이면 3이 이겨요. 5 · 5 · 3 · 3처럼 모두 겹치면 그 메뉴는 배달 취소예요.',
      '메뉴는 위에서부터 {메뉴별 보상}예요. 받은 점수의 합이 랭킹에 들어가요.',
      '주문한 사람이 {최소 인원} 미만이면 판을 취소하고 주문은 공개하지 않아요.',
      `배달이 성사된 메뉴는 겹친 카드까지 모두 평균을 내요. ${SNACK_RULES.percentPerCard ? '**평균에서 3을 뺀 값**마다 {주가 변동}씩 그 가게의 주가에 반영해요. 5 · 5 · 5 · 1이면 평균 4라서 +{평균 4일 때 변동}예요.' : '지금은 주가를 움직이지 않아요.'} 배달 취소와 동네 맛집은 주가에 영향이 없어요.`,
      '다음 거래일 오전 9시에 다른 뉴스와 함께 반영해요. 평일에 주식 시장만 쉬면 그동안 쌓인 야식 효과를 합쳐요. 토요일과 일요일은 예기요도 쉬어요.',
    ],
    values: () => {
      const { points, gold: paid, minPlayers, percentPerCard, maxPercent } = SNACK_RULES;
      return { '메뉴별 보상': points.map((point, at) => rewardText(point, paid[at] ?? 0)).join(', '), '최소 인원': people(minPlayers),
        '주가 변동': percentPerCard ? `${percentPerCard}%` : null, '평균 4일 때 변동': percentPerCard ? `${Math.min(percentPerCard, maxPercent)}%` : null };
    },
  },
  bingo: {
    lines: given => {
      const plus = (given.items ?? BINGO_RULES.items) > 0;
      return [
        '리더가 주제와 승리 줄 수(3줄 또는 5줄)를 정하면 AI가 주제에 맞는 단어 {낱말 수}를 만들어요. 리더는 판마다 돌아가며 맡아요.',
        '**랜덤 채우기**를 누르면 단어 25개를 무작위로 뽑아 5×5 판을 채워요. 게임 시작 전까지 몇 번이든 다시 섞고 제출할 수 있어요.',
        ...(plus ? ['시작 아이템은 {아이템 수}예요. 엿보기로 볼 수 있는 가로 한 줄 외에는 내 판을 나만 볼 수 있어요.',
          '내 차례에 단어를 부르기 전 아이템을 하나 쓸 수 있어요. 빈자리가 있으면 새로 완성한 줄마다 무작위로 하나씩 받아요. 최대 {보관하는 아이템}까지 보관해요. 아이템으로 목표에 도달해도 바로 등수가 정해져요.',
          '완성한 줄은 바뀌지 않아요. 공격을 받으면 방어막으로 막았어도 내 다음 차례가 끝날 때까지 추가 공격을 받지 않아요. 엿보기는 공격에 포함되지 않아요.']
          : ['내 판은 끝날 때까지 나만 볼 수 있어요.']),
        '차례가 오면 내 판에서 단어 하나를 고르고 **지우기** 버튼을 눌러요. 그 단어는 같은 단어가 있는 모든 사람의 판에서 지워져요.',
        '가로·세로·대각선 한 줄이 모두 지워지면 1줄이에요. 정해진 줄 수를 먼저 채운 순서대로 등수가 정해져요. 한 단어로 여럿이 동시에 채우면 그 단어를 지운 사람이 먼저예요.',
        '{순위 보상}. 등수가 정해지는 순간 바로 받아요. 판을 낸 사람만 받을 수 있어요. {순위 조건}',
        `차례가 {차례를 넘기는 시간} 넘게 멈춰 있으면 다른 참가자가 차례를 넘길 수 있어요. 밤 11시 50분부터 자정까지는 ${plus ? '아이템을 쓰거나 단어를 지울 수 없어요.' : '단어를 지울 수 없어요.'}`,
      ];
    },
    values: given => {
      const { words, items, rankScores, rankGold, paidPlayers, minPlayers, skipAfterMs } = BINGO_RULES, count = given.items ?? items;
      return { '낱말 수': `${given.words ?? words}개`, '아이템 수': count ? `${count}개` : null, '보관하는 아이템': count ? `${Math.max(3, count)}개` : null,
        '순위 보상': places(rankScores, rankGold, '') ?? '보상 없음', '순위 조건': paidPlayers > minPlayers ? `판을 낸 사람이 ${paidPlayers}명보다 적으면 보상이 없어요.` : '', '차례를 넘기는 시간': minutes(skipAfterMs) };
    },
  },
  yacht: {
    lines: () => ['한 명이 시작하면 활성 플레이어 모두가 참여해요. 시작한 사람부터 돌아가며 열두 번씩 플레이해요.', ...yachtTurn, ...yachtScores,
      '{차례를 넘기는 시간}간 굴리기나 고정·해제, 기록이 없으면 다른 참가자가 남은 기회를 이어받아요. 대신 기록한 점수는 원래 차례인 사람에게 돌아가요.',
      '총점 순으로 {순위 보상}. 동점은 공동 순위예요. {순위 조건}'],
    values: () => {
      const { rankScores, rankGold, tie, paidPlayers, minPlayers, skipAfterMs } = YACHT_RULES;
      return { ...yachtBonus(), '차례를 넘기는 시간': minutes(skipAfterMs), '순위 보상': places(rankScores, rankGold, '') ?? '보상 없음',
        '순위 조건': some(tie === 'split' && '공동 순위는 보상을 나눠 받아요.', paidPlayers > minPlayers && `참가자가 ${paidPlayers}명보다 적으면 보상이 없어요.`) };
    },
  },
  'yacht-single': {
    lines: () => ['게임을 시작하면 첫 주사위를 굴려요. 혼자서 12라운드 동안 족보를 채워요. 중간에 나가도 이어서 할 수 있어요.', ...yachtTurn, ...yachtScores,
      '매일 첫 굴림에만 {첫 굴림 보상}를 받아요. 한국 시간 자정에 보상이 다시 열려요.', '몇 판이든 도전할 수 있어요.',
      '12칸을 모두 채우면 내 최고점이 순위표에 올라가요. 전체 랭킹 점수에는 반영되지 않아요.'],
    values: () => ({ ...yachtBonus(), '첫 굴림 보상': YACHT_RULES.singleGold ? gold(YACHT_RULES.singleGold) : null }),
  },
  toilet: {
    lines: () => [
      '{여는 시간} 활성 플레이어는 모두 자동으로 참여해요.',
      '정해진 순서대로 한 명씩 볼일을 보고 물을 내려요. 첫 차례는 판마다 한 칸씩 돌아가요(1-2-3 → 2-3-1 → 3-1-2).',
      '변기는 참가자 수 × {한 사람 몫} 안에 반드시 한 번 터져요. 물을 내릴수록 다음에 터질 확률이 올라가요. 누가 걸릴지는 모두 똑같이 운이에요.',
      `${TOILET_RULES.loseScore ? '터진 차례의 사람은 {잃는 점수}을 잃고, ' : ''}나머지는 모두 {받는 보상}를 받아요.`,
      '차례가 {차례를 넘기는 시간} 넘게 멈춰 있으면 다른 참가자가 대신 누를 수 있어요. 대신 누르다 터지면 원래 차례인 사람이 져요.',
      '판이 끝날 때까지 안 터지면 그 판은 무효예요. 점수는 아무도 받지 않아요.',
    ],
    values: () => {
      const { slotsPerPlayer, open, loseScore, winScore, winGold, skipAfterMs } = TOILET_RULES;
      return {
        '여는 시간': open.am && open.pm ? '오전(0시~12시)과 오후(12시~밤 11시 50분)에 한 판씩 열려요.' : open.am ? '오전(0시~12시)에 한 판 열려요.' : '오후(12시~밤 11시 50분)에 한 판 열려요.',
        '한 사람 몫': `${slotsPerPlayer}번`, '잃는 점수': loseScore ? `${Math.abs(loseScore)}점` : null, '받는 보상': rewardText(winScore, winGold, '박수'), '차례를 넘기는 시간': minutes(skipAfterMs),
      };
    },
  },
  freethrow: {
    lines: () => [
      '공을 누르고 아래로 살짝 당겨 준비해요. 위로 쓸어 올리다가 손을 떼면 슛!',
      '손을 떼기 직전에 빠를수록 세게 날아가요. 짧으면 더 빠르게, 길면 더 천천히.',
      '곧게 올리면 가운데로, 비스듬히 올리면 기울인 쪽으로 날아가요. 표시되는 세기와 방향을 보고 조절해 보세요.',
      '공을 잡고 5초가 지나면 골대가 좌우로 움직여요. 12초부터 더 넓게, 20초부터 더 빠르게 움직이다가 마지막 5초에는 속도가 바뀌어요.',
      '공이 날아가는 동안에도 골대는 움직여요. 이번 세트와 같은 움직임을 연습 모드에서 익혀 보세요.',
      '던진 공이 날아가는 동안 다음 공이 바로 손에 들어와요. 기다리지 말고 계속 던지세요!',
      'PC에서는 마우스로 공을 끌어서 똑같이 던져요.',
      turns('세트가'),
      `첫 공을 잡는 순간부터 {한 세트 시간} 동안 던진 공이 모두 세어지고, 넣은 공 1개마다 {1골마다 보상}를 받아요${FREETHROW_RULES.goalScore ? '(30골이면 {30골 점수}). 점수는 랭킹에도 들어가요.' : '.'}`,
      '**중간에 나가면 그 세트는 미완료로 끝나고** 점수·골드를 받지 못해요. 늦게 시작했다면 시간이 끝난 뒤 {여유 시간} 안에 마치면 돼요.',
      '밤 11시 50분 이후 기록은 골드만 받고 점수에는 들어가지 않아요.',
    ],
    values: given => ({ '여는 시각': opens('freethrow')(given), '한 세트 시간': `${FREETHROW_RULES.durationMs / 1000}초`,
      '1골마다 보상': rewardText(FREETHROW_RULES.goalScore, FREETHROW_RULES.goalGold, '박수'), '30골 점수': FREETHROW_RULES.goalScore ? `${30 * FREETHROW_RULES.goalScore}점` : null, '여유 시간': minutes(FREETHROW_RULES.graceMs) }),
  },
  curling: {
    lines: () => [
      '얼음 위를 누르거나 끌어서 **방향**을 먼저 정해요. 점선이 스톤이 나갈 방향이에요. ◀ ▶ 버튼으로 조금씩 옮길 수도 있어요.',
      '스톤을 잡고 위로 쓸어 올리다가 손을 떼면 밀려 나가요. 손을 떼기 직전에 빠를수록 멀리 가요.',
      '스톤이 미끄러지는 동안 **얼음을 손가락으로 문지르면**(스위핑) 덜 느려져서 조금 더 멀리 가요. 약하게 밀었을 때 살리는 용도예요. 너무 세게 민 스톤은 되돌릴 수 없어요.',
      '스톤은 그대로 남아요. 먼저 놓은 스톤이 길을 막기도 하고, 부딪혀서 밀려나기도 해요.',
      '호그 라인(빨간 선)을 못 넘거나, 뒤로 지나가거나, 옆 벽에 닿은 스톤은 치워져요.',
      '스톤 {던지는 스톤}를 다 민 뒤, 하우스(동그란 과녁)에 놓인 스톤마다 **가운데에 가까울수록 높은 점수**를 받아요.',
      '빨간 원 안 10점 · 빨간 원에 걸침 8점 · 흰 원 안 6점 · 흰 원에 걸침 4점 · 파란 원 안 2점 · 파란 원에 걸침 1점. 스톤 한가운데가 원 안에 있으면 “안”, 가장자리만 닿아 있으면 “걸침”이에요.',
      turns('엔드가'),
      '스톤 {던지는 스톤}를 다 밀면 한 번에 기록되고, 스톤이 놓인 자리의 점수를 모두 더해 받아요(한 엔드 최대 {한 엔드 최대}). 골드는 하우스에 남은 스톤 1개마다 {스톤마다 골드}예요.',
      '중간에 나가면 미완료로 끝나요.',
    ],
    values: given => ({ '여는 시각': opens('curling')(given), '던지는 스톤': `${ARCADE_RULES.curling.tries}개`, '한 엔드 최대': `${ARCADE_RULES.curling.tries * 10}점`, '스톤마다 골드': gold(ARCADE_RULES.curling.gold) }),
  },
  penalty: {
    lines: () => [
      '휘슬이 울리면 골키퍼가 좌우로 움직여요. 10초 안에 공을 잡고 차고 싶은 쪽으로 쓸어 올리며 놓으면 슛!',
      '쓸어 올린 방향으로 날아가요. 너무 기울이면 골대를 벗어나요.',
      '빠르게 쓸어 올릴수록 공이 빠르고 높게 가요. 너무 세면 골대를 넘기고, 약하면 골키퍼가 여유 있게 막아요.',
      '골키퍼는 움직이던 쪽으로 몸이 쏠려 있어요. **골키퍼가 가는 반대쪽**으로 차면 손이 훨씬 덜 닿아요.',
      '뒤로 갈수록 골키퍼가 더 빠르고 더 멀리 닿아요. 같은 시간대에는 모두 같은 골키퍼 {만나는 골키퍼}을 만나요.',
      turns('세트가'),
      '{차는 횟수}을 다 차면 한 번에 기록되고, 1골마다 {1골마다 보상}를 받아요. 중간에 나가면 미완료로 끝나요.',
    ],
    values: given => ({ '여는 시각': opens('penalty')(given), '만나는 골키퍼': `${ARCADE_RULES.penalty.tries}명`, '차는 횟수': `${ARCADE_RULES.penalty.tries}번`,
      '1골마다 보상': rewardText(ARCADE_RULES.penalty.score, ARCADE_RULES.penalty.gold, '박수') }),
  },
  subway: {
    auto: '이 글 아래의 보상 표는 설정한 골드로 저절로 만들어져요.',
    lines: () => [
      '지상 3곳과 지하 3곳 중 이번 열차의 구간이 자동으로 정해져요. 구간을 미리 봐도 기회는 줄지 않아요.',
      '[출발하기]를 누르면 열차가 역을 향해 달려요. 운전실에서 제동 핸들만 조작해요.',
      '제동은 N(풀림) → B1 ~ B7 → EB(비상제동) 순서로 강해져요. 아래 단수를 바로 누르거나 [풀기]·[제동] 버튼으로 한 단씩 움직여요.',
      'PC에서는 방향키로도 돼요. ↑는 제동을 한 단 강하게, ↓는 한 단 풀기, 스페이스 바는 비상제동이에요.',
      '제동은 핸들을 움직인 뒤 조금 늦게 따라와요. 내리막에서는 덜 듣고 오르막에서는 더 잘 들어요.',
      '열차 앞머리를 노란 정지선에 맞춰 세워요. 다시 출발할 수는 없으니, 서는 순간이 곧 기록이에요.',
      '제한 시간이 지나면 비상제동이 자동으로 걸려요. 느릿느릿 기어가는 건 승객들이 싫어해요.',
      '연습 모드는 없어요. 오늘은 한국 시간으로 {여는 시각}에 새 열차가 와요. 열차마다 한 번씩 출발할 수 있고, 쓰지 않은 기회는 다음 열차가 오면 사라져요.',
      '역·진입 속도·거리·경사는 열차마다 달라지고 같은 열차는 모두 같은 구간을 달려요. 이 게임은 점수 없이 골드만 받아요.',
      '**중간에 나가면 그 운행은 미완료로 끝나고** 골드를 받지 못해요. 다른 앱을 잠깐 봤다 오는 건 괜찮아요(멈춘 자리에서 다시 달려요).',
      '늦게 출발했다면 출발할 때 안내된 다음 열차 시각에서 {여유 시간} 안에 마치면 돼요. 밤 11시 50분부터 자정까지는 출발할 수 없어요.',
    ],
    values: given => ({ '여는 시각': opens('subway')(given), '여유 시간': minutes(SUBWAY_RULES.graceMs) }),
  },
  lotto: {
    auto: '이 글 위의 당첨금 표는 설정한 당첨금으로 저절로 만들어져요.',
    lines: () => ['숫자 {숫자 개수} 가운데 {고르는 개수}를 골라요.', '매일 {추첨 시각}에 추첨해요. 그 뒤에 사는 표는 다음 날 추첨해요.', '당첨금은 표를 산 때의 금액으로 드려요.', '{사는 한도}',
      '오늘 받은 무료 이용권부터 쓰고, 남은 무료 이용권은 자정에 사라져요.'],
    values: () => ({ '숫자 개수': `${LOTTO_RULES.maxNumber}개`, '고르는 개수': `${LOTTO_RULES.pickCount}개`, '추첨 시각': clock(LOTTO_RULES.drawTime), '사는 한도': limitText('lotto') }),
  },
  tag: {
    auto: '이 글 위의 진화 확률 표는 설정한 확률로 저절로 만들어져요.',
    lines: () => ['재료 태그와 등급이 1단계 다르면 {1단계 보너스}, 2단계 넘게 다르면 {최대 보너스} 보너스가 붙어요.', '성공하면 재료 태그는 사라져요. 실패하면 {사라질 확률} 확률로 사라져요.', 'S등급은 더 진화하지 않아요.'],
    values: () => {
      const { bonusPerStep, maxBonusSteps, loseOnFailPercent } = TAG_EVOLUTION_RULES;
      return { '1단계 보너스': bonusPerStep ? `+${bonusPerStep}%` : null, '최대 보너스': bonusPerStep ? `+${bonusPerStep * maxBonusSteps}%` : null, '사라질 확률': `${loseOnFailPercent}%` };
    },
  },
  kuji: {
    auto: '이 글 아래의 등급별 보상 표는 상품 구성대로 저절로 만들어져요.',
    lines: () => ['한 판에 쿠지가 {한 판 장수} 있어요. 노란 칸을 골라 뽑고, 여러 장을 한 번에 뽑을 수도 있어요.', '한 장에 {한 장 가격}예요. 고른 번호를 다시 누르면 선택이 풀려요.',
      '판의 마지막 쿠지를 뽑으면 라스트원 보너스로 {마지막 한 장}를 더 받아요.', '{사는 한도}', '모두 뽑히면 새 판이 열려요.'],
    values: given => {
      const last = given.lastOne ?? KUJI_RULES;
      return { '한 판 장수': `${given.size ?? kujiCount(KUJI_RULES.grades)}장`, '한 장 가격': gold(given.price ?? shopPrice('kuji')), '마지막 한 장': rewardText(last.lastOneScore, last.lastOneGold, '') || null, '사는 한도': limitText('kuji') };
    },
  },
};
/** '6·12·18점', or nothing when questions pay no points. */
function quizScores(): string | null {
  const { minScore, maxScore, unit } = QUIZ_RULES;
  const scores = Array.from({ length: (maxScore - minScore) / unit + 1 }, (_, at) => minScore + unit * at).filter(Boolean);
  return scores.length ? `${scores.join('·')}점` : null;
}

// ---- Putting the numbers in -------------------------------------------------
export interface Part { text: string; kind: 'plain' | 'bold' | 'value' | 'unknown' }
const PIECES = /(\{[^{}\n]*\}|\*\*[^*\n]+\*\*)/;
/** A line cut into plain words, bold words and filled-in numbers. Null: a number in it does not exist now, so the line is not shown. */
export function fillLine(line: string, values: Values): Part[] | null {
  const parts: Part[] = [];
  let filled: string | null = null;
  for (const piece of line.split(PIECES)) {
    if (!piece) continue;
    if (piece.startsWith('{') && piece.endsWith('}')) {
      const value = values[piece.slice(1, -1)];
      if (value === null) return null;
      // A whole sentence is not a number: it reads like the rest of the line.
      parts.push(value === undefined ? { text: piece, kind: 'unknown' } : { text: value, kind: /[.!?]$/.test(value) || !value ? 'plain' : 'value' });
      filled = value || null;
      continue;
    }
    if (piece.startsWith('**') && piece.endsWith('**') && piece.length > 4) { parts.push({ text: piece.slice(2, -2), kind: 'bold' }); filled = null; continue; }
    parts.push({ text: filled ? mendEnding(filled, piece) : piece, kind: 'plain' });
    filled = null;
  }
  // A sentence that is left out takes the space beside it along.
  const shown = parts.filter(part => part.text);
  if (shown[0]) shown[0] = { ...shown[0], text: shown[0].text.trimStart() };
  const last = shown.at(-1);
  if (last) shown[shown.length - 1] = { ...last, text: last.text.trimEnd() };
  return shown;
}
export const plainLine = (line: string, values: Values): string | null => fillLine(line, values)?.map(part => part.text).join('') ?? null;
/** The lines in force: the operator's, or the original. */
export const guideLines = (id: GuideId, given: Given = {}): readonly string[] => TEXTS.guide[id] ?? GUIDES[id].lines(given);

// ---- A day off, and switched off --------------------------------------------
const PREDICTIONS: readonly string[] = ['wake', 'commute', 'offwork', 'luck'];
const inShop = (id: string) => SWITCH_SHOP.some(item => item.id === id);
export function originalClosed(id: ClosableId, why: 'rest' | 'off'): string {
  if (why === 'off') return PREDICTIONS.includes(id) ? '오늘은 이 게임을 쉬어요\n다시 열리면 홈에서 바로 알 수 있어요.' : inShop(id) ? '지금은 판매를 쉬고 있어요\n다시 열리면 만나요.'
    : '잠시 쉬어 가는 중이에요\n다시 열리면 홈에서 바로 알 수 있어요.';
  if (id === 'snack') return '오늘은 쉬는 날이에요\n배달 기사님도 쉬어야 하니까요.';
  if (!PREDICTIONS.includes(id)) return '오늘은 쉬는 날이에요\n다음에 만나요.';
  const days = restText(id as RestGame);
  return `오늘은 쉬는 날이에요\n${days.includes('에는 쉬어요.') && !days.startsWith('운영자') ? days.replace(' 쉬어요.', ' ') : ''}맞히는 사람도, 문제 내는 사람도 쉬어요.`;
}
/** The heading and the sentence players see in its place. */
export function closedText(id: ClosableId, why: 'rest' | 'off'): { title: string; body: string } {
  const [title = '', ...body] = (TEXTS[why][id] ?? originalClosed(id, why)).split('\n');
  return { title, body: body.join('\n') };
}
/** The same in one line, as the answer to something that was pressed anyway. */
export function closedMessage(id: SwitchId, why: 'rest' | 'off'): string {
  if (!isClosable(id) || TEXTS[why][id] === null) return why === 'rest' ? REST_MESSAGE : inShop(id) ? SHOP_OFF_MESSAGE : GAME_OFF_MESSAGE;
  const { title, body } = closedText(id, why);
  return some(/[.!?…~]$/.test(title) ? title : `${title}.`, body.replaceAll('\n', ' '));
}

// ---- What an operator may write ----------------------------------------------
const CONTROL = /[\u0000-\u0009\u000b-\u001f\u007f]/;
/** Null when `value` may be saved as a guide. */
export function guideProblem(id: GuideId, value: unknown): string | null {
  if (value === null) return null;
  if (!Array.isArray(value) || !value.length || value.length > GUIDE_LINES) return `설명 글은 1줄부터 ${GUIDE_LINES}줄까지 쓸 수 있어요.`;
  const names = Object.keys(GUIDES[id].values({}));
  for (const [at, line] of value.entries()) {
    const where = `${at + 1}번째 줄`;
    if (typeof line !== 'string' || !line.trim()) return `${where}이 비어 있어요. 글을 적거나 줄을 지워 주세요.`;
    if (line.length > GUIDE_LENGTH) return `${where}은 ${GUIDE_LENGTH}자까지 적을 수 있어요.`;
    if (CONTROL.test(line)) return `${where}에 쓸 수 없는 글자가 있어요.`;
    const [title, ...body] = line.split('\n');
    if (GUIDES[id].titled ? body.length !== 1 || !title!.trim() || !body[0]!.trim() : body.length) return GUIDES[id].titled ? `${where}에 제목과 내용을 모두 적어 주세요.` : `${where} 안에서는 줄을 바꿀 수 없어요.`;
    for (const [, name] of line.matchAll(/\{([^{}\n]*)\}/g)) if (!names.includes(name!)) return `${where}의 {${name}}은 없는 숫자예요. ‘숫자 넣기’에서 골라 주세요.`;
    if (/[{}]/.test(line.replace(/\{[^{}\n]*\}/g, ''))) return `${where}의 중괄호 짝이 맞지 않아요. 숫자는 ‘숫자 넣기’에서 골라 주세요.`;
  }
  return null;
}
export function closedProblem(value: unknown): string | null {
  if (value === null) return null;
  if (typeof value !== 'string' || CONTROL.test(value)) return '쓸 수 없는 글자가 있어요.';
  const [title, ...body] = value.split('\n');
  return !title!.trim() || !body.join('').trim() ? '제목과 내용을 모두 적어 주세요.' : title!.length > 40 ? '제목은 40자까지 적을 수 있어요.' : body.join('\n').length > 200 ? '내용은 200자까지 적을 수 있어요.' : null;
}
