// 금고 털기. The Worker and local preview use the same draw and settlement.
export const VAULT_RULES = {
  minBase: 3_000, maxBase: 30_000, maxCarry: 30_000, fine: 500, maxAmount: 999_999_999,
  durationMs: 60 * 60_000, gapHours: 3, bothPeakPercent: 60,
} as const;

export interface VaultRound {
  id: string; opensAt: string; closesAt: string;
  base: number; carry: number; total: number;
}
/** No future times, player list, count or cumulative amount before settlement.
 * A player choosing 0 has joined, while null means they have only looked. */
export interface VaultSummary {
  open: VaultRound | null; mine: number | null; completedToday: number; lastId: string | null;
}
export interface VaultEntry {
  userId: string; displayName: string; amount: number; payout: number; arrested: boolean;
}
export interface VaultResult extends VaultRound {
  entries: VaultEntry[]; claimed: number; paid: number; failed: boolean; carryOut: number;
}
export interface VaultStats {
  played: number; wins: number; failures: number; arrests: number; zero: number;
  earned: number; fines: number; best: number;
  soloJackpot: number; teamPerfect: number; greedy: number; tinyWin: number;
  missedByOne: number; timid: number; zeroStreak: number;
}
export interface VaultResponse {
  summary: VaultSummary; history: VaultResult[]; nextBefore: string | null;
  stats: VaultStats; gold: number; viewerId: string; serverTime: string;
}

const peak = (hour: number) => hour >= 9 && hour < 18;
type RandomInt = (max: number) => number;

function scheduledRound(date: string, index: number, hour: number, randomInt: RandomInt): VaultRound {
  const base = VAULT_RULES.minBase + randomInt(VAULT_RULES.maxBase - VAULT_RULES.minBase + 1);
  const start = Date.parse(`${date}T00:00:00+09:00`) + hour * 3_600_000;
  return {
    id: `${date}:${index}`, opensAt: new Date(start).toISOString(), closesAt: new Date(start + VAULT_RULES.durationMs).toISOString(),
    base, carry: 0, total: base,
  };
}

/** Draw the kind of day first, then a uniform pair of eligible KST hours. This
 * keeps the 60/40 split even with the gap rule and the 23:50 play cutoff.
 * The Worker supplies unbiased random integers in [0, max). Carry is applied
 * only once the preceding round has closed. */
function drawPair(date: string, randomInt: RandomInt, earliestHour: number): [VaultRound, VaultRound] {
  const bothPeak = earliestHour + VAULT_RULES.gapHours < 18 && randomInt(100) < VAULT_RULES.bothPeakPercent;
  const peakCount = earliestHour >= 18 ? 0 : bothPeak ? 2 : 1;
  const pairs: [number, number][] = [];
  for (let first = earliestHour; first <= 22; first++) {
    for (let second = first + VAULT_RULES.gapHours; second <= 22; second++) {
      if (Number(peak(first)) + Number(peak(second)) === peakCount) pairs.push([first, second]);
    }
  }
  const [first, second] = pairs[randomInt(pairs.length)]!;
  return [scheduledRound(date, 1, first, randomInt), scheduledRound(date, 2, second, randomInt)];
}

/** Normal KST days always get two rounds. Keep the gap across midnight too. */
export function vaultSchedule(date: string, randomInt: RandomInt, previousHour?: number): [VaultRound, VaultRound] {
  return drawPair(date, randomInt, Math.max(0, (previousHour ?? 0) + VAULT_RULES.gapHours - 24));
}

/** First deployment only. Don't invent past results or carry from before launch.
 * Schedule as many full rounds as still fit after the first eligible hour. */
export function firstVaultSchedule(date: string, randomInt: RandomInt, earliestHour: number): VaultRound[] {
  if (earliestHour > 22) return [];
  if (earliestHour + VAULT_RULES.gapHours > 22) return [scheduledRound(date, 1, earliestHour + randomInt(23 - earliestHour), randomInt)];
  return drawPair(date, randomInt, earliestHour);
}

/** Overbids are fined separately. Neither the overbid nor the fine affects the
 * others' claims, payouts or carry. Only an excess in the valid sum fails. */
export function settleVault(round: VaultRound, entries: readonly Pick<VaultEntry, 'userId' | 'displayName' | 'amount'>[]): VaultResult {
  const claimed = entries.reduce((sum, entry) => sum + (entry.amount <= round.total ? entry.amount : 0), 0);
  const failed = claimed > round.total;
  const paid = failed ? 0 : claimed;
  return {
    ...round, claimed, failed, paid, carryOut: Math.min(VAULT_RULES.maxCarry, round.total - paid),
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
  for (const { entries, total, claimed, failed } of history) {
    const me = entries.find(e => e.userId === userId);
    if (!me) continue;
    stats.played++;
    if (me.amount === 0) {
      stats.zero++;
      stats.zeroStreak = Math.max(stats.zeroStreak, ++streak);
    } else streak = 0;
    if (me.arrested) {
      stats.arrests++;
      stats.fines += VAULT_RULES.fine;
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

/** The same report is shown on a replay and to people who missed the hour. */
export function vaultStory(result: VaultResult): { title: string; body: string } {
  const { entries, total, claimed, paid, failed } = result;
  if (!entries.length) return { title: '금고 문이 열려 있었지만…', body: '아무도 털지 않았습니다. 문 닫으러 온 직원만 지각했습니다.' };
  const valid = entries.filter(entry => !entry.arrested);
  const arrests = entries.length - valid.length;
  if (!valid.length) return {
    title: arrests === 1 ? '현장에서 체포!' : '털이범 전원 체포!',
    body: `금고에 없는 돈까지 달라고 했습니다. 벌금은 한 사람당 ${gold(VAULT_RULES.fine)}입니다.`,
  };
  const report = (title: string, body: string) => ({
    title, body: arrests ? `${body} 따로 ${arrests}명이 체포됐습니다.` : body,
  });
  if (claimed === 0) {
    if (valid.length === 1) return report('돈 냄새만 맡고 갔습니다', '제법 향기로웠다고 합니다.');
    return report('배려일까요, 두려움일까요?', `${valid.length}명이 단체로 금고 내부를 견학했습니다.`);
  }
  if (failed) {
    if (claimed === total + 1) {
      return report(valid.some(entry => entry.amount === 1) ? '누가 1G 가져갔어?' : '아, 딱 1G만…', '단 1G가 넘쳐서 다 같이 빈손으로 돌아갔습니다.');
    }
    if (valid.every(entry => entry.amount === total)) return report('놀라운 일치단결!', '모두가 자기가 혼자일 거라고 확신했습니다.');
    return report('금고 털기 실패!', `여러분의 욕심이 금고 잔액을 ${gold(claimed - total)} 초과했습니다.`);
  }
  if (entries.length === 1) {
    if (paid === total) return report('완전범죄 성공!', '목격자도, 공범도, 남은 돈도 없습니다.');
    return report('아무도 없었는데 왜 그랬을까요?', `혼자 들어가서 ${gold(total - paid)}나 남겨 두고 왔습니다.`);
  }
  if (valid.length > 1 && valid.filter(entry => entry.amount > 0).length === 1) {
    return report('역할 분담이 확실하네요', `${valid.length - 1}명은 망을 보고, 한 명만 ${gold(paid)}를 챙겼습니다.`);
  }
  if (valid.length > 1 && paid === total) return report('완벽한 팀워크!', '딱 맞게 싹 비웠습니다. 혹시 미리 입을 맞추셨나요?');
  if (paid === total) return report('금고를 싹 비웠습니다!', `딱 한 명이 ${gold(paid)}를 전부 챙겼습니다.`);
  return report('금고 털기 성공!', `양심적인 털이범 덕분에 금고에 ${gold(total - paid)}가 남았습니다.`);
}
