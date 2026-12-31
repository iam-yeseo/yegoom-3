import type { OlympicDetail } from './judge';
import { HALF_NAME, OLYMPICS, SPORT_NAME, type OlympicHalf, type OlympicPhase, type OlympicSport } from './rules';
import { SHOOTING_TOTAL, pointsText } from './shooting';

/** How a record is said on every screen. */
const seconds = (cs: number): string => `${Math.floor(cs / 100)}.${String(cs % 100).padStart(2, '0')}초`;
const cm = (mm: number): string => `${(mm / 10).toFixed(1)}cm`;
export const rateText = (rate: number): string => `${Math.floor(rate / 10)}.${rate % 10}%`;
export const olympicSeconds = seconds;
export const olympicCm = cm;

/** The number a sport is ranked by, with its unit apart: 134 + 점, 34 + 타, 10.84 + 초. */
/** Left before the first throw, kick or shot. */
export const nothingPlayed = (detail: OlympicDetail): boolean =>
  ((detail.sport === 'freethrow' || detail.sport === 'shooting') && !detail.shots) || (detail.sport === 'penalty' && !detail.kicks);
export function recordValue(detail: OlympicDetail): { value: string; unit: string } {
  if (nothingPlayed(detail)) return { value: '기록 없음', unit: '' };
  switch (detail.sport) {
    case 'freethrow': return { value: String(detail.made), unit: '골' };
    case 'penalty': return { value: String(detail.goals), unit: '골' };
    case 'curling': case 'bowling': case 'archery': return { value: String(detail.points), unit: '점' };
    case 'shooting': return { value: pointsText(detail.tenths), unit: '점' };
    case 'golf': return { value: String(detail.strokes), unit: '타' };
    case 'sprint': return detail.cs === null ? { value: detail.status === 'out' ? '실격' : '기록 없음', unit: '' } : { value: seconds(detail.cs).slice(0, -1), unit: '초' };
  }
}
export const recordText = (detail: OlympicDetail): string => { const { value, unit } = recordValue(detail); return value + unit; };
/** What decides between equal records, or a word about a sport that shares its medals. */
export function tieText(detail: OlympicDetail): string {
  if (nothingPlayed(detail)) return '시작하자마자 나갔어요';
  switch (detail.sport) {
    case 'freethrow': return `성공률 ${rateText(detail.rate)}`;
    case 'curling': return detail.gap === null ? '남은 스톤 없음' : `중앙까지 ${cm(detail.gap)}`;
    case 'penalty': return detail.kicks < 20 ? `${detail.kicks}번만 참` : seconds(detail.cs);
    case 'bowling': return `스트라이크 ${detail.strikes} · 스페어 ${detail.spares}`;
    case 'archery': return detail.x10 === undefined ? `중앙에서 ${cm(detail.average)}` : `10점 ${detail.tens}발 · X10 ${detail.x10}발`;
    case 'shooting': return detail.shots < SHOOTING_TOTAL ? `${detail.shots}발만 쏨` : seconds(detail.cs);
    case 'golf': return detail.holes.length ? `가장 좋은 홀 ${Math.min(...detail.holes)}타` : '';
    case 'sprint': return detail.warnings ? `경고 ${detail.warnings}번` : '경고 없음';
  }
}
/** The result window: heading, what breaks a tie, and one plain line. */
export function resultText(detail: OlympicDetail): { title: string; tie: string; line: string } {
  const tie = tieText(detail);
  if (nothingPlayed(detail)) return { title: '기록이 없어요', tie, line: '한 번이라도 해야 기록이 남아요.' };
  switch (detail.sport) {
    case 'freethrow': return { title: detail.made ? `${detail.made}골 성공!` : '골이 없어요', tie, line: `${detail.shots}개를 던져 ${detail.made}골을 넣었어요.` };
    case 'curling': return { title: `${detail.points}점이에요!`, tie, line: '스톤 5개 점수를 모두 더했어요.' };
    case 'penalty': return { title: detail.goals ? `${detail.goals}골 성공!` : '골이 없어요', tie, line: detail.kicks < 20 ? '20번을 다 차지 않아 같은 골 수에서는 뒤로 가요.' : '20번을 차는 데 걸린 시간이에요.' };
    case 'bowling': return { title: `${detail.points}점이에요!`, tie: `스트라이크 ${detail.strikes}번 · 스페어 ${detail.spares}번`, line: '같은 점수면 함께 메달을 받아요.' };
    case 'archery': return { title: `${detail.points}점이에요!`, tie, line: `과녁 중앙에서 평균 ${cm(detail.average)} 떨어졌어요.` };
    case 'shooting': return { title: `${pointsText(detail.tenths)}점이에요!`, tie, line: detail.shots < SHOOTING_TOTAL ? `${SHOOTING_TOTAL}발을 다 쏘지 않아 같은 점수에서는 뒤로 가요.` : detail.tens ? `${SHOOTING_TOTAL}발 가운데 ${detail.tens}발이 10점 이상이에요.` : `${SHOOTING_TOTAL}발을 모두 쐈어요.` };
    case 'golf': return { title: `${detail.holes.length}홀을 ${detail.strokes}타에 쳤어요`, tie: detail.holes.map((n, i) => `${i + 1}홀 ${n}타`).join(' · '), line: '타수가 적을수록 순위가 높아요.' };
    case 'sprint':
      return detail.status === 'out' ? { title: '실격했어요', tie: '경고 2번', line: '출발 소리 전에 두 번 눌렀어요.' }
        : detail.status === 'short' ? { title: '완주하지 못했어요', tie: detail.metres ? `${detail.metres}m까지 달렸어요` : '출발하지 않았어요', line: '결승선을 지나야 기록이 남아요.' }
        : { title: `${seconds(detail.cs!)}!`, tie, line: '출발부터 결승선까지 걸린 시간이에요.' };
  }
}
/** Why the better of two equal records came first, for the note under a sport's result. */
export const TIE_RULE: Record<OlympicSport, string> = {
  freethrow: '성공률이 더 높은', curling: '스톤이 중앙에 더 가까운', penalty: '20번을 더 빨리 찬', bowling: '', archery: '화살이 중앙에 더 가까운', shooting: '24발을 더 빨리 쏜', golf: '', sprint: '',
};
export const halfSport = (half: OlympicHalf, sport: OlympicSport): string => `${HALF_NAME[half]} ${SPORT_NAME[sport]}`;
export const olympicDateText = (date: string): string => `${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일`;
export const OLYMPIC_OPENING = `${olympicDateText(OLYMPICS.dates[0])} 0시`;
export const SESSION_CLOSED_TEXT: Record<Exclude<OlympicPhase, 'play'>, string> = {
  before: `올림픽은 ${OLYMPIC_OPENING}에 공식 개막해요. 지금은 훈련할 수 있어요.`,
  ceremony: '오늘 경기는 밤 10시에 끝났어요. 자정에 다시 열려요.',
  ended: `${OLYMPICS.title}이 끝났어요.`,
};
