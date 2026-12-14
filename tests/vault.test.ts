import { describe, expect, it } from 'vitest';
import { firstVaultSchedule, settleVault, vaultSchedule, vaultStatsFor, vaultStory, type VaultRound } from '../shared/vault';

const date = '2026-12-14';
const midnight = Date.parse(`${date}T00:00:00+09:00`);
const hour = 3_600_000;

describe('vault schedule', () => {
  it('draws the 60/40 day type before choosing an eligible pair, including every valid hour', () => {
    for (const roll of [0, 59, 60, 99]) {
      const pairs = new Set<string>(), starts = new Set<number>();
      let count = 1;
      for (let index = 0; index < count; index++) {
        let draw = 0;
        const rounds = vaultSchedule(date, max => {
          if (++draw === 1) { expect(max).toBe(100); return roll; }
          if (draw === 2) { count = max; return index; }
          return 0;
        });
        const hours = rounds.map(round => {
          const start = Date.parse(round.opensAt);
          const h = (start - midnight) / hour;
          expect(Number.isInteger(h) && h >= 0 && h <= 22).toBe(true);
          expect(Date.parse(round.closesAt) - start).toBe(hour);
          starts.add(h);
          return h;
        });
        expect(hours[1]! - hours[0]!).toBeGreaterThanOrEqual(3);
        expect(hours.filter(h => h >= 9 && h < 18)).toHaveLength(roll < 60 ? 2 : 1);
        pairs.add(hours.join(','));
      }
      expect(pairs.size).toBe(count);
      expect(starts.size).toBe(roll < 60 ? 9 : 23);
    }
  });

  it('respects the previous KST evening and allows the full 3,000–30,000G range in 1G steps', () => {
    function schedule(previousHour: number, amountIndex: number) {
      const draws = [60, 0, amountIndex];
      return vaultSchedule(date, max => draws.shift() ?? max - 1, previousHour);
    }
    const [first, last] = schedule(21, 0);
    expect(first).toMatchObject({ id: `${date}:1`, opensAt: new Date(midnight).toISOString(), base: 3_000, carry: 0, total: 3_000 });
    expect(last).toMatchObject({ id: `${date}:2`, base: 30_000, carry: 0, total: 30_000 });
    expect(schedule(22, 1)[0]).toMatchObject({ opensAt: new Date(midnight + hour).toISOString(), base: 3_001 });
  });

  it('avoids phantom pre-launch rounds when first activated partway through the day', () => {
    for (let earliest = 0; earliest <= 24; earliest++) {
      for (const randomInt of [() => 0, (max: number) => max - 1]) {
        const rounds = firstVaultSchedule(date, randomInt, earliest);
        expect(rounds).toHaveLength(earliest <= 19 ? 2 : earliest <= 22 ? 1 : 0);
        const hours = rounds.map(round => (Date.parse(round.opensAt) - midnight) / hour);
        expect(hours.every(h => h >= earliest && h <= 22)).toBe(true);
        if (earliest <= 17) expect(hours.some(h => h >= 9 && h < 18)).toBe(true);
        if (hours.length > 1) expect(hours[1]! - hours[0]!).toBeGreaterThanOrEqual(3);
      }
    }
  });
});

const round: VaultRound = { ...vaultSchedule(date, () => 0)[0], base: 10_000, total: 10_000 };
const choices = (amounts: number[]) => amounts.map((amount, index) => ({ userId: String(index), displayName: `털이범${index}`, amount }));
const settle = (...amounts: number[]) => settleVault(round, choices(amounts));

describe('vault settlement', () => {
  it('pays exactly the valid claims when they fit, including zero and exact equality', () => {
    for (const amounts of [[], [0], [10_000], [1], [0, 0], [0, 4_000], [3_333, 3_333, 3_334]]) {
      const result = settle(...amounts), sum = amounts.reduce((a, b) => a + b, 0);
      expect(result).toMatchObject({ failed: false, claimed: sum, paid: sum, carryOut: 10_000 - sum });
      expect(result.entries.map(e => e.payout)).toEqual(amounts);
      expect(result.entries.every(e => !e.arrested)).toBe(true);
    }
  });

  it('treats a collective excess of even 1G as a failure without extra fines', () => {
    const result = settle(10_000, 1, 0);
    expect(result).toMatchObject({ failed: true, paid: 0, claimed: 10_001, carryOut: 10_000 });
    expect(result.entries.every(e => !e.arrested && e.payout === 0)).toBe(true);
  });

  it('excludes each arrest and its fine from the pot, with or without a collective failure', () => {
    const result = settle(10_001, 0, 5_000, 999_999_999);
    expect(result).toMatchObject({ failed: false, claimed: 5_000, paid: 5_000, carryOut: 5_000 });
    expect(result.entries.map(e => e.arrested)).toEqual([true, false, false, true]);
    expect(result.entries.map(e => e.payout)).toEqual([0, 0, 5_000, 0]);
    expect(settle(11_000, 11_000)).toMatchObject({ failed: false, claimed: 0, carryOut: 10_000 });
    expect(settle(11_000, 3_000, 8_000)).toMatchObject({ failed: true, claimed: 11_000, carryOut: 10_000 });
  });

  it('caps carry independently of the base, including empty, failed and partially paid rounds', () => {
    const full = { ...round, base: 30_000, carry: 30_000, total: 60_000 };
    for (const amounts of [[], [0], [60_000, 1], [60_001], [29_999]]) {
      expect(settleVault(full, choices(amounts)).carryOut).toBe(30_000);
    }
    expect(settleVault(full, choices([45_000])).carryOut).toBe(15_000);
    expect(settleVault(full, choices([60_000])).carryOut).toBe(0);
  });
});

describe('vault records', () => {
  it('counts only settled personal choices, including zeros and a best streak across absences', () => {
    const history = [
      settle(10_000), settle(0), settle(), settle(0), settle(0, 10_000), settle(10_000, 10_001),
      settle(10_000, 1, 10_001), settle(10_001, 10_000, 1), settle(1), settle(100), settle(101), settle(0, 10_001),
    ];
    expect(vaultStatsFor(history, '0')).toEqual({
      played: 11, wins: 9, failures: 1, arrests: 1, zero: 4, earned: 20_202, fines: 500, best: 10_000,
      soloJackpot: 1, teamPerfect: 1, greedy: 1, tinyWin: 1, missedByOne: 1, timid: 4, zeroStreak: 3,
    });
    expect(Object.values(vaultStatsFor(history, 'spectator'))).toEqual(Array(15).fill(0));
  });

  it('counts valid teammates and 1G misses but never gives an arrested player their badges', () => {
    const history = [settle(3_000, 7_000, 10_001), settle(0, 10_000, 1, 10_001)];
    expect(vaultStatsFor(history, '0')).toMatchObject({ teamPerfect: 1, missedByOne: 1, greedy: 0 });
    expect(vaultStatsFor(history, '1')).toMatchObject({ teamPerfect: 1, missedByOne: 1, greedy: 1 });
    expect(vaultStatsFor(history, '2')).toMatchObject({ teamPerfect: 0, missedByOne: 1, tinyWin: 0 });
    expect(vaultStatsFor(history, '3')).toMatchObject({ arrests: 1, missedByOne: 0, timid: 0 });
  });
});

describe('vault reports', () => {
  it.each<[number[], string]>([
    [[], '아무도 털지'], [[0], '돈 냄새'], [[0, 0], '두려움'], [[0, 0, 0], '3명이'],
    [[1], '9,999G'], [[10_000], '완전범죄'], [[0, 10_000, 0], '망을 보고'],
    [[7_000, 3_000], '팀워크'], [[2_000, 3_000], '5,000G'], [[9_000, 4_000], '3,000G 초과'],
    [[5_000, 5_000, 1], '누가 1G'], [[5_000, 5_001], '딱 1G만'], [[10_000, 10_000], '일치단결'],
    [[10_001], '500G'], [[10_001, 20_000], '전원 체포'], [[10_001, 10_000], '1명이 체포'],
  ])('recaps %j', (amounts, text) => {
    const story = vaultStory(settle(...amounts));
    expect(`${story.title} ${story.body}`).toContain(text);
  });
});
