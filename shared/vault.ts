// 금고 털기. The Worker and local preview use the same draw and settlement.
// Wording (사건 보고서, 칭호) follows the "금고 털기" tab of the text sheet.
import { VAULT_RULES } from './balance';
import { rulesAt } from './live';

/** The day's rules: a change counts from the first vault of the next day. */
export const vaultRulesOn = (date: string) => rulesAt(VAULT_RULES, Date.parse(`${date}T00:00:00+09:00`));
/** What a vault pays, costs and passes on: the rules of the moment it opened. */
export const vaultRulesOf = (round: Pick<VaultRound, 'opensAt'>) => rulesAt(VAULT_RULES, Date.parse(round.opensAt));
/** The last rollover: what is left in this one is gone. */
export const isLastVault = (round: Pick<VaultRound, 'opensAt' | 'carries'>) => round.carries > 0 && round.carries >= vaultRulesOf(round).maxCarries;
type VaultHours = Pick<typeof VAULT_RULES, 'firstHour' | 'lastHour' | 'rounds' | 'gapHours' | 'durationMs' | 'minBase' | 'maxBase'>;
/** The opening hours the weighted draw below was made for. */
const USUAL = { firstHour: 9, lastHour: 22, rounds: 2, gapHours: 3 };

export interface VaultRound {
  id: string; opensAt: string; closesAt: string;
  base: number; carry: number; total: number;
  /** How many times in a row leftovers have rolled into this vault (0 = none). */
  carries: number;
}
/** No future times, player list, count or cumulative amount before settlement.
 * A player choosing 0 has joined, while null means they have only looked. */
export interface VaultSummary {
  open: VaultRound | null; mine: number | null; completedToday: number; roundsToday: number; lastId: string | null;
}
export interface VaultEntry {
  userId: string; displayName: string; amount: number; payout: number; arrested: boolean;
  /** Only the viewer's actual debit, as a positive amount. Never derive it from today's wallet. */
  failureFine?: number;
}
export type VaultChoice = Omit<VaultEntry, 'arrested' | 'payout'>;
export interface VaultResult extends VaultRound {
  entries: VaultEntry[]; claimed: number; paid: number; failed: boolean; carryOut: number;
  /** Left in the vault but not rolled over: the rollover limit was reached. */
  expired: number;
}
export interface VaultStats {
  played: number; wins: number; failures: number; arrests: number; zero: number;
  earned: number; fines: number; best: number;
  soloJackpot: number; teamPerfect: number; greedy: number; tinyWin: number;
  missedByOne: number; timid: number; zeroStreak: number;
}
export interface VaultResponse {
  /** Public operating window, never the actual draw. */
  hours: Pick<VaultHours, 'firstHour' | 'lastHour' | 'durationMs'>;
  summary: VaultSummary; history: VaultResult[]; nextBefore: string | null;
  stats: VaultStats; gold: number; viewerId: string; serverTime: string;
}

/** Round ids must sort in chronological order inside their KST date for
 * settlement and carry. Keep the existing one-digit ids for short days. */
export const isVaultId = (id: string) => /^\d{4}-\d{2}-\d{2}:(?:0?[1-9]|1[0-9]|2[0-4])$/.test(id);

/** Exclusive history cursor that puts the requested incident first. */
export function vaultReportCursor(id: string): string {
  const day = id.slice(0, 10), suffix = id.slice(11);
  if (suffix === '9' || suffix === '24') return new Date(Date.parse(day) + 86_400_000).toISOString().slice(0, 10) + ':01';
  return day + ':' + String(Number(suffix) + 1).padStart(suffix.length, '0');
}

export function vaultClosingTime(at: string) {
  const kst = new Date(Date.parse(at) + 9 * 3_600_000);
  return `${kst.getUTCHours()}시` + (kst.getUTCMinutes() ? ` ${kst.getUTCMinutes()}분` : '');
}

type RandomInt = (max: number) => number;
const peak = (hour: number) => hour >= USUAL.firstHour && hour < VAULT_RULES.peakEndHour;

/** Preserve the original 60/40 weighting when the default pair is in use. */
function drawPair(randomInt: RandomInt, from: number): [number, number] {
  const { gapHours, lastHour } = USUAL, { peakEndHour } = VAULT_RULES;
  const bothPeak = from + gapHours < peakEndHour && randomInt(100) < VAULT_RULES.bothPeakPercent;
  const peakCount = from >= peakEndHour ? 0 : bothPeak ? 2 : 1;
  const pairs: [number, number][] = [];
  for (let first = from; first <= lastHour; first++) {
    for (let second = first + gapHours; second <= lastHour; second++) {
      if (Number(peak(first)) + Number(peak(second)) === peakCount) pairs.push([first, second]);
    }
  }
  return pairs[randomInt(pairs.length)]!;
}

function drawHours(rules: VaultHours, from: number, randomInt: RandomInt): number[] {
  const { firstHour, lastHour, gapHours, rounds } = rules;
  if (from > lastHour) return [];
  // A first deployment partway through the day can have fewer rounds.
  const count = Math.min(rounds, 1 + Math.floor((lastHour - from) / gapHours));
  if (count === USUAL.rounds && rounds === count && firstHour === USUAL.firstHour && lastHour === USUAL.lastHour && gapHours === USUAL.gapHours) {
    return drawPair(randomInt, from);
  }
  // Reserve the extra gap before drawing without replacement, then expand
  // the sorted hours. Every valid combination occurs with equal probability
  // and a tight window can never leave the final round without a start.
  const extra = gapHours - 1;
  const choices = Array.from({ length: lastHour - from + 1 - extra * (count - 1) }, (_, i) => from + i);
  const hours = Array.from({ length: count }, () => choices.splice(randomInt(choices.length), 1)[0]!);
  return hours.sort((a, b) => a - b).map((hour, i) => hour + i * extra);
}

/** The Worker supplies unbiased random integers in [0, max). Carry is applied
 * only once the preceding round has closed. */
export function vaultSchedule(date: string, randomInt: RandomInt, rules: VaultHours = vaultRulesOn(date)): VaultRound[] {
  return firstVaultSchedule(date, randomInt, rules.firstHour, rules);
}

/** First deployment only. Don't invent past results or carry from before launch.
 * Schedule as many full rounds as still fit after the first eligible hour. */
export function firstVaultSchedule(date: string, randomInt: RandomInt, earliestHour: number, rules: VaultHours = vaultRulesOn(date)): VaultRound[] {
  const hours = drawHours(rules, Math.max(rules.firstHour, earliestHour), randomInt);
  const midnight = Date.parse(`${date}T00:00:00+09:00`);
  return hours.map((hour, i) => {
    const base = rules.minBase + randomInt(rules.maxBase - rules.minBase + 1);
    const start = midnight + hour * 3_600_000;
    const index = String(i + 1).padStart(hours.length >= 10 ? 2 : 1, '0');
    return {
      id: `${date}:${index}`, opensAt: new Date(start).toISOString(), closesAt: new Date(start + rules.durationMs).toISOString(),
      base, carry: 0, total: base, carries: 0,
    };
  });
}

/** What the next vault inherits. Leftovers roll over at most `maxCarries` times
 * in a row; an emptied vault starts the count again. */
export function vaultCarry(round: Pick<VaultRound, 'total' | 'carries'>, paid: number, rules: Pick<typeof VAULT_RULES, 'maxCarry' | 'maxCarries'> = VAULT_RULES): { carry: number; carries: number } {
  const carry = round.carries >= rules.maxCarries ? 0 : Math.min(rules.maxCarry, round.total - paid);
  return { carry, carries: carry ? round.carries + 1 : 0 };
}

/** The preview mirrors the integer arithmetic in the atomic D1 settlement. */
export function vaultFailureFine(gold: number, percent: number = VAULT_RULES.failureFinePercent): number {
  return Math.floor(Math.max(0, gold) * percent / 100);
}

/** Overbids are fined separately. Neither the overbid nor the fine affects the
 * others' claims, payouts or carry. Only an excess in the valid sum fails. */
export function settleVault(round: VaultRound, entries: readonly VaultChoice[]): VaultResult {
  const claimed = entries.reduce((sum, entry) => sum + (entry.amount <= round.total ? entry.amount : 0), 0);
  const failed = claimed > round.total;
  const paid = failed ? 0 : claimed;
  const carryOut = vaultCarry(round, paid, vaultRulesOf(round)).carry;
  return {
    ...round, claimed, failed, paid, carryOut, expired: round.total - paid - carryOut,
    entries: entries.map(entry => {
      const arrested = entry.amount > round.total;
      return { ...entry, arrested, payout: arrested || failed ? 0 : entry.amount };
    }),
  };
}

const gold = (amount: number) => `${amount.toLocaleString('ko-KR')}G`;

/** Full settled history, newest first. Skipped rounds do not break a streak.
 * Solo requires an empty room, while teamwork counts valid partners only. */
export function vaultStatsFor(history: readonly VaultResult[], userId: string): VaultStats {
  const stats: VaultStats = {
    played: 0, wins: 0, failures: 0, arrests: 0, zero: 0, earned: 0, fines: 0, best: 0,
    soloJackpot: 0, teamPerfect: 0, greedy: 0, tinyWin: 0, missedByOne: 0, timid: 0, zeroStreak: 0,
  };
  let streak = 0;
  for (const result of history) {
    const { entries, total, claimed, failed } = result;
    const me = entries.find(e => e.userId === userId);
    if (!me) continue;
    stats.played++;
    if (failed) stats.fines += me.failureFine ?? 0;
    if (me.amount === 0) {
      stats.zero++;
      stats.zeroStreak = Math.max(stats.zeroStreak, ++streak);
    } else streak = 0;
    if (me.arrested) {
      stats.arrests++;
      stats.fines += vaultRulesOf(result).fine;
    } else if (failed) {
      stats.failures++;
      if (me.amount === total) stats.greedy++;
      if (claimed === total + 1) stats.missedByOne++;
    } else {
      stats.wins++;
      stats.earned += me.payout;
      stats.best = Math.max(stats.best, me.payout);
      if (me.payout === 1) stats.tinyWin++;
      if (entries.length === 1) {
        if (me.payout === total) stats.soloJackpot++;
        if (me.payout * 100 <= total) stats.timid++;
      }
      if (claimed === total && entries.some(e => e.userId !== userId && !e.arrested)) stats.teamPerfect++;
    }
  }
  return stats;
}

/** 기념 칭호. Shown only in the player's own record; they pay nothing. */
export const VAULT_TITLES: readonly { title: string; detail: string; stat: keyof VaultStats; goal: number }[] = [
  { title: '나 홀로 금고에', detail: '혼자 들어가서 금고를 싹 비우기', stat: 'soloJackpot', goal: 1 },
  { title: '오션스 예굼', detail: '두 명 이상이 1G도 안 남기고 딱 맞게 털기', stat: 'teamPerfect', goal: 1 },
  { title: '돈 향기 감별사', detail: '냄새만 맡기 10회', stat: 'zero', goal: 10 },
  { title: '무소유', detail: '5번 연속 0G 고르기', stat: 'zeroStreak', goal: 5 },
  { title: '티끌 모아 티끌', detail: '딱 1G만 챙겨 오기', stat: 'tinyWin', goal: 1 },
  { title: '간은 집에 두고 옴', detail: '혼자 들어가서 1% 이하만 챙기기', stat: 'timid', goal: 1 },
  { title: '통한의 1G', detail: '합계가 딱 1G 넘쳐서 실패', stat: 'missedByOne', goal: 1 },
  { title: '올인은 습관입니다', detail: '전부 고르고 실패 5회', stat: 'greedy', goal: 5 },
  { title: '플렉스 해버렸지 뭐야', detail: '한 번에 15,000G 이상 챙기기', stat: 'best', goal: 15_000 },
  { title: '괴도 예팡', detail: '지금까지 50,000G 이상 챙기기', stat: 'earned', goal: 50_000 },
  { title: '경찰서는 처음이라', detail: '첫 체포', stat: 'arrests', goal: 1 },
  { title: '유치장 정기 구독', detail: '체포 5회', stat: 'arrests', goal: 5 },
];

/** The same report is shown on a replay and to people who missed the hour. */
export function vaultStory(result: VaultResult): { title: string; body: string } {
  const { entries, total, claimed, paid, failed } = result;
  if (!entries.length) return { title: '금고 문이 열려 있었지만…', body: '아무도 털지 않았습니다. 문 닫으러 온 직원만 지각했습니다.' };
  const valid = entries.filter(entry => !entry.arrested);
  const arrests = entries.length - valid.length;
  if (!valid.length) return {
    title: arrests === 1 ? '현장에서 체포!' : '털이범 전원 체포!',
    body: `금고에 없는 돈까지 달라고 했습니다. ${vaultRulesOf(result).fine ? `벌금은 한 사람당 ${gold(vaultRulesOf(result).fine)}이고, 영수증은 발급되지 않습니다.` : '벌금은 없지만 훈방 기록은 남습니다.'}`,
  };
  const report = (title: string, body: string) => ({
    title, body: arrests ? `${body} 따로 ${arrests}명이 체포됐습니다.` : body,
  });
  if (claimed === 0) {
    if (valid.length === 1) return report('돈 냄새만 맡고 갔습니다', '제법 향기로웠다고 합니다.');
    return report('배려일까요, 두려움일까요?', `${valid.length}명이 단체로 금고 내부를 견학했습니다. 기념품은 없었습니다.`);
  }
  if (failed) {
    if (claimed === total + 1) {
      return report(valid.some(entry => entry.amount === 1) ? '누가 1G 가져갔어?' : '아, 딱 1G만…', '단 1G가 넘쳐서 다 같이 빈손으로 돌아갔습니다. 범인은 이 안에 있습니다.');
    }
    if (valid.every(entry => entry.amount === total)) return report('놀라운 일치단결!', '모두가 자기가 혼자일 거라고 확신했습니다.');
    return report('금고 털기 실패!', `여러분의 욕심이 금고 총액을 ${gold(claimed - total)} 초과했습니다. 욕심은 이월되지 않습니다.`);
  }
  if (entries.length === 1) {
    if (paid === total) return report('완전범죄 성공!', '목격자도, 공범도, 남은 돈도 없습니다.');
    return report('아무도 없었는데 왜 그랬을까요?', `혼자 들어가서 ${gold(total - paid)}나 남겨 두고 왔습니다.`);
  }
  if (valid.length > 1 && valid.filter(entry => entry.amount > 0).length === 1) {
    return report('역할 분담이 확실하네요', `${valid.length - 1}명은 망을 보고, 한 명만 ${gold(paid)}를 챙겼습니다. 수고비는 없다고 합니다.`);
  }
  if (valid.length > 1 && paid === total) return report('이게 되네요', '1G도 안 남기고 딱 맞게 비웠습니다. 혹시 단톡방이 따로 있으신가요?');
  if (paid === total) return report('금고를 싹 비웠습니다!', `딱 한 명이 ${gold(paid)}를 전부 챙겼습니다.`);
  return report('금고 털기 성공!', `양심적인 털이범 덕분에 금고에 ${gold(total - paid)}가 남았습니다.`);
}
