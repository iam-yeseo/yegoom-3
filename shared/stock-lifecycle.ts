import { seededRandom } from './stock-engine';
import { stockInfo, type Ticker } from './stocks';
import { HAPPENINGS } from './stock-news-templates';

/** Hidden company life cycles. Each company moves through phases lasting 5–15
 * days; the phase and its length come from a secret seed, so nobody can see or
 * predict them. A phase only shapes which companies make the news, whether
 * their price-moving news is good or bad, and the story the articles tell. */
export type Phase = 'growth' | 'peak' | 'stagnation' | 'crisis' | 'recovery' | 'venture';
export const PHASES: Record<Phase, { label: string; upRate: number; weight: number; size: number; next: readonly (readonly [Phase, number])[] }> = {
  growth: { label: '성장기', upRate: 0.65, weight: 1.3, size: 1, next: [['peak', 0.6], ['crisis', 0.2], ['venture', 0.2]] },
  peak: { label: '전성기', upRate: 0.55, weight: 1.1, size: 0.9, next: [['stagnation', 0.5], ['crisis', 0.3], ['venture', 0.2]] },
  stagnation: { label: '정체기', upRate: 0.5, weight: 0.7, size: 0.7, next: [['crisis', 0.4], ['venture', 0.3], ['growth', 0.3]] },
  crisis: { label: '위기', upRate: 0.35, weight: 1.4, size: 1, next: [['recovery', 0.7], ['venture', 0.3]] },
  recovery: { label: '회복기', upRate: 0.62, weight: 1.2, size: 1, next: [['growth', 0.7], ['stagnation', 0.3]] },
  venture: { label: '신사업 도전', upRate: 0.5, weight: 1.3, size: 1.25, next: [['growth', 0.5], ['crisis', 0.5]] },
};
const ORDER = Object.keys(PHASES) as Phase[];
export const LIFECYCLE_RULES = { epoch: '2026-01-01', minDays: 5, maxDays: 15 } as const;

const dayNumber = (date: string) => Math.floor(Date.parse(`${date}T00:00:00Z`) / 86_400_000);
const cache = new Map<string, { ends: number[]; phases: Phase[] }>();
/** The phase of a company on a date (deterministic for the same seed). */
export function companyPhase(seed: string, ticker: Ticker, date: string): Phase {
  const key = `${seed}|${ticker}`;
  let run = cache.get(key);
  if (!run) {
    if (cache.size > 200) cache.clear();
    cache.set(key, run = { ends: [], phases: [] });
  }
  const day = Math.max(0, dayNumber(date) - dayNumber(LIFECYCLE_RULES.epoch));
  while (!run.ends.length || run.ends[run.ends.length - 1]! <= day) {
    const k = run.ends.length;
    const random = seededRandom(`${seed}|${ticker}|phase|${k}`);
    const start = k ? run.ends[k - 1]! : 0;
    const length = LIFECYCLE_RULES.minDays + Math.floor(random() * (LIFECYCLE_RULES.maxDays - LIFECYCLE_RULES.minDays + 1));
    let phase: Phase;
    if (!k) phase = ORDER[Math.floor(random() * ORDER.length)]!;
    else {
      let roll = random();
      const choices = PHASES[run.phases[k - 1]!].next;
      phase = choices[choices.length - 1]![0];
      for (const [candidate, chance] of choices) { if ((roll -= chance) < 0) { phase = candidate; break; } }
    }
    run.ends.push(start + length);
    run.phases.push(phase);
  }
  return run.phases[run.ends.findIndex(end => end > day)]!;
}

/** Happenings (no price effect) for the remaining news slots, by phase. */
const FEATURES: Record<Phase, readonly ((name: string) => readonly [string, string])[]> = {
  growth: [
    n => [`${n}, 면접장에 의자가 모자라`, '의자 뺏기로 1차 합격자를 가리기로 했다. 가장 먼저 앉은 사람은 지나가던 택배 기사였고 다음 주부터 출근한다.'],
    n => [`${n} 주차장 만석, 대표는 킥보드 출근`, '직원이 너무 늘어 대표 자리까지 빼앗겼다. 대표는 헬멧이 잘 어울린다는 말에 기분이 풀렸다.'],
    n => [`${n} 사내 식당, 돈가스 두 장 시대 개막`, '한 장 더 얹어 준다는 소식에 퇴사하려던 직원 셋이 마음을 돌렸다. 사직서는 접어서 냅킨으로 썼다.'],
  ],
  peak: [
    n => [`${n} 사보, 표지부터 퀴즈까지 대표 얼굴`, '총 12면 가운데 12면이 대표 사진이다. 낱말 퀴즈 정답도 전부 대표 이름으로 밝혀졌다.'],
    n => [`${n}, 창립 기념 떡에 금가루`, '받아 든 이웃 회사 직원들은 먹어도 되는지 10분간 토론했다. 총대를 멘 한 명이 지금 은은하게 반짝이고 있다.'],
    n => [`${n} 트로피 진열장, 절반이 셀프 수상`, '"출근 잘한 상"과 "숨 고르게 쉰 상"이 나란히 놓였다. 시상자와 수상자의 서명이 같다.'],
  ],
  stagnation: [
    n => [`${n} 회의 결론은 "다음 회의에서"`, '다음 회의 안건은 그다음 회의 날짜다. 참석자들은 벌써 2037년 일정까지 잡았다.'],
    n => [`${n}, 점심 메뉴 정하다 퇴근 시간`, '김치찌개와 제육의 대결이 연장전에 들어갔다. 이럴 거면 저녁 메뉴를 정하자는 말에 회의가 다시 시작됐다.'],
    n => [`${n} 탕비실 커피믹스 실종 사건`, '한 상자가 하루 만에 비었다. 용의자 전원의 눈이 또렷해 수사가 난항을 겪고 있다.'],
  ],
  crisis: [
    n => [`${n} 고객센터 대기 음악, 음원 요청 쇄도`, '세 시간씩 듣다 보니 정이 들었다는 고객이 늘었다. 정작 전화는 아직 아무도 받지 않았다.'],
    n => [`${n} 대표, 사내 게시판에 "나만 힘들어?"`, '3초 만에 지웠지만 전 직원이 이미 캡처했다. 공감 1위 댓글은 "넵"이었다.'],
    n => [`${n} 비상 회의, 치킨 도착으로 중단`, '양념이냐 후라이드냐를 두고 비상이 한 번 더 걸렸다. 대책은 뼈를 치운 뒤 논의하기로 했다.'],
  ],
  recovery: [
    n => [`${n} 사무실 화분, 두 달 만에 고개 들어`, '직원들이 다시 웃기 시작하자 화분도 새잎을 냈다. 조화였다는 사실은 아무도 말하지 못하고 있다.'],
    n => [`${n} 점심 산책 모임에 비둘기 합류`, '첫날 한 마리였던 비둘기가 오늘 스무 마리로 늘었다. 출석률은 직원들보다 높다.'],
    n => [`${n} 대표, 넥타이 풀고 탬버린 들었다`, '오랜만의 회식에서 두 시간 동안 마이크를 놓지 않았다. 직원들은 위기보다 앙코르가 무서웠다고 말했다.'],
  ],
  venture: [
    n => [`${n} 신사업 아이디어함, 전부 "퇴근"`, '쪽지 312장을 열어 봤지만 결과는 같았다. 회사는 퇴근을 신사업으로 검토하다가 퇴근했다.'],
    n => [`${n} 연구실에서 "됐다!" 외침, 라면이었다`, '사흘 밤샘 끝에 들려온 환호에 임원들이 달려왔다. 물 양이 완벽했다는 설명에 모두 한 젓가락씩 먹었다.'],
    n => [`${n}, 비밀 문서 파일명이 "비밀 문서"`, '아무도 못 찾게 하려고 가장 뻔한 이름을 골랐다고 한다. 비밀번호는 "비밀"이다.'],
  ],
};
export function featureArticle(ticker: Ticker, phase: Phase, variant: number): { headline: string; body: string } {
  const list = FEATURES[phase];
  // Half are the company's own happenings.
  const [headline, body] = variant % 2 ? list[(variant >> 1) % list.length]!(stockInfo(ticker)!.name) : HAPPENINGS[ticker][(variant >> 1) % 2]!;
  return { headline, body };
}
