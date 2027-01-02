import { describe, expect, it } from 'vitest';
import { VAULT_RULES } from '../shared/balance';
import { closePreview, createVaultPreview, enterPreview } from '../src/vault/preview';
import { vaultFailureFine, firstVaultSchedule, isVaultId, vaultReportCursor, vaultClosingTime, settleVault, vaultCarry, vaultSchedule, vaultStatsFor, vaultStory, VAULT_TITLES, type VaultRound } from '../shared/vault';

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
          expect(Number.isInteger(h) && h >= 9 && h <= 22).toBe(true);
          expect(Date.parse(round.closesAt) - start).toBe(hour);
          starts.add(h);
          return h;
        });
        expect(hours[1]! - hours[0]!).toBeGreaterThanOrEqual(3);
        expect(hours.filter(h => h >= 9 && h < 18)).toHaveLength(roll < 60 ? 2 : 1);
        pairs.add(hours.join(','));
      }
      expect(pairs.size).toBe(count);
      expect(starts.size).toBe(roll < 60 ? 9 : 14);
    }
  });

  it('never opens before 9 or after 22 KST and allows the full 3,000–10,000G range in 1G steps', () => {
    function schedule(amountIndex: number) {
      const draws = [60, 0, amountIndex];
      return vaultSchedule(date, max => draws.shift() ?? max - 1);
    }
    const [first, last] = schedule(0);
    expect(first).toMatchObject({ id: `${date}:1`, opensAt: new Date(midnight + 9 * hour).toISOString(), base: 3_000, carry: 0, carries: 0, total: 3_000 });
    expect(last).toMatchObject({ id: `${date}:2`, opensAt: new Date(midnight + 18 * hour).toISOString(), base: 10_000, carry: 0, total: 10_000 });
    expect(schedule(1)[0]).toMatchObject({ base: 3_001 });
    const latest = vaultSchedule(date, max => max === 100 ? 99 : max - 1);
    expect(latest.map(round => (Date.parse(round.opensAt) - midnight) / hour)).toEqual([17, 22]);
  });

  it('draws the requested hours without replacement even when the gaps fill the whole window', () => {
    const tight = { ...VAULT_RULES, firstHour: 4, lastHour: 16, gapHours: 3, rounds: 5, durationMs: 3 * hour };
    const startHour = (round: VaultRound) => (Date.parse(round.opensAt) - midnight) / hour;
    for (const draw of [() => 0, (n: number) => Math.floor(n / 2), (n: number) => n - 1]) {
      const rounds = vaultSchedule(date, draw, tight);
      expect(rounds.map(startHour)).toEqual([4, 7, 10, 13, 16]);
      expect(rounds.slice(1).map(r => r.opensAt)).toEqual(rounds.slice(0, -1).map(r => r.closesAt));
      const firstDay = firstVaultSchedule(date, draw, 10, tight);
      expect(firstDay.map(startHour)).toEqual([10, 13, 16]);
      expect(firstVaultSchedule(date, draw, 17, tight)).toEqual([]);
      for (const window of [
        { ...tight, firstHour: 0, lastHour: 8, rounds: 2 },
        { ...tight, firstHour: 19, lastHour: 22, rounds: 2, durationMs: hour / 2 },
        { ...tight, firstHour: 23, lastHour: 23, rounds: 1, durationMs: hour * 5 / 6 },
        { ...tight, lastHour: 21, rounds: 4 },
      ]) {
        const hours = vaultSchedule(date, draw, window).map(startHour);
        expect(hours).toHaveLength(window.rounds);
        expect(hours[0]).toBeGreaterThanOrEqual(window.firstHour);
        expect(hours.at(-1)).toBeLessThanOrEqual(window.lastHour);
        expect(hours.slice(1).every((h, i) => h - hours[i]! >= window.gapHours)).toBe(true);
      }
    }
  });

  it('keeps old report links and multi-digit round ids in chronological order', () => {
    for (const rounds of [1, 2, 8, 9, 10, 24]) {
      const ids = vaultSchedule(date, () => 0, {
        ...VAULT_RULES, firstHour: 0, lastHour: 23, gapHours: 1, rounds, durationMs: hour / 3,
      }).map(r => r.id);
      expect(ids).toEqual([...ids].sort());
      for (const id of ids) {
        expect(isVaultId(id)).toBe(true);
        const before = vaultReportCursor(id);
        expect(isVaultId(before)).toBe(true);
        expect(ids.filter(candidate => candidate < before).at(-1)).toBe(id);
        expect(before <= '2026-12-15:01').toBe(true);
      }
    }
    expect(isVaultId(date + ':0')).toBe(false);
    expect(isVaultId(date + ':25')).toBe(false);
    expect(vaultClosingTime('2026-12-15T13:30:00.000Z')).toBe('22시 30분');
    expect(vaultClosingTime('2026-12-15T15:00:00.000Z')).toBe('0시');
  });

  it('avoids phantom pre-launch rounds when first activated partway through the day', () => {
    for (let earliest = 0; earliest <= 24; earliest++) {
      for (const randomInt of [() => 0, (max: number) => max - 1]) {
        const rounds = firstVaultSchedule(date, randomInt, earliest);
        expect(rounds).toHaveLength(earliest <= 19 ? 2 : earliest <= 22 ? 1 : 0);
        const hours = rounds.map(round => (Date.parse(round.opensAt) - midnight) / hour);
        expect(hours.every(h => h >= Math.max(9, earliest) && h <= 22)).toBe(true);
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

  it('rounds down each cash fine and never debits a non-positive wallet', () => {
    expect([-3, 0, 9, 10, 19, 100, 12_349].map(gold => vaultFailureFine(gold))).toEqual([0, 0, 0, 1, 1, 10, 1_234]);
  });

  it('settles the preview against the latest balance and preserves old failures without charges', () => {
    const viewer = { id: 'me', username: 'me', displayName: '나', photoVersion: null, role: 'player' as const,
      gold: 10_000, weeklyScore: 0, character: null, tag: null };
    const game = createVaultPreview(viewer);
    const entered = enterPreview(game, viewer, game.summary.open!.total);
    expect(entered.ledger).toEqual([]);
    const result = closePreview(entered, { ...viewer, gold: 12_349 });
    expect(result.gold).toBe(11_115);
    expect(result.delta).toBe(-1_234);
    expect(result.stats.fines).toBe(1_234);
    expect(result.ledger).toMatchObject([{ amount: -1_234, reason: '금고 털기 실패 벌금' }]);
    expect(result.history[0].entries.find(entry => entry.userId === viewer.id)?.failureFine).toBe(1_234);
    expect(result.history[1].failed).toBe(true);
    expect(result.history[1].entries.every(entry => entry.failureFine === undefined)).toBe(true);
    expect(closePreview(result, viewer)).toBe(result);
  });

  it('treats a collective excess of even 1G as a failure and rolls over only the pot', () => {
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

  it('rolls leftovers over at most three times in a row and never more than 30,000G', () => {
    const pot = (carries: number, carry: number) => ({ ...round, carry, carries, total: 10_000 + carry });
    expect(settleVault(pot(0, 0), [])).toMatchObject({ carryOut: 10_000, expired: 0 });
    expect(settleVault(pot(1, 10_000), choices([5_000]))).toMatchObject({ carryOut: 15_000, expired: 0 });
    expect(settleVault(pot(2, 20_000), [])).toMatchObject({ carryOut: 30_000, expired: 0 });
    // The third rollover is the last: whatever stays in the golden vault is gone.
    for (const [amounts, left] of [[[], 40_000], [[0], 40_000], [[40_000, 1], 40_000], [[40_001], 40_000], [[39_999], 1], [[40_000], 0]] as const) {
      expect(settleVault(pot(3, 30_000), choices([...amounts]))).toMatchObject({ carryOut: 0, expired: left });
    }
    expect(vaultCarry(pot(1, 5_000), 0)).toEqual({ carry: 15_000, carries: 2 });
    expect(vaultCarry(pot(2, 5_000), 15_000)).toEqual({ carry: 0, carries: 0 });
    expect(vaultCarry(pot(3, 5_000), 0)).toEqual({ carry: 0, carries: 0 });
    expect(vaultCarry({ total: 45_000, carries: 0 }, 0)).toEqual({ carry: 30_000, carries: 1 });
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
    [[7_000, 3_000], '단톡방'], [[2_000, 3_000], '5,000G'], [[9_000, 4_000], '3,000G 초과'],
    [[5_000, 5_000, 1], '누가 1G'], [[5_000, 5_001], '딱 1G만'], [[10_000, 10_000], '일치단결'],
    [[10_001], '500G'], [[10_001, 20_000], '전원 체포'], [[10_001, 10_000], '1명이 체포'],
  ])('recaps %j', (amounts, text) => {
    const story = vaultStory(settle(...amounts));
    expect(`${story.title} ${story.body}`).toContain(text);
  });
});

describe('vault titles', () => {
  it('lists twelve distinct titles whose goals fit the 40,000G a golden vault can hold', () => {
    expect(VAULT_TITLES).toHaveLength(12);
    expect(new Set(VAULT_TITLES.map(entry => entry.title)).size).toBe(12);
    expect(VAULT_TITLES.find(entry => entry.stat === 'best')!.goal).toBeLessThanOrEqual(40_000);
    for (const entry of VAULT_TITLES) expect(entry.goal).toBeGreaterThan(0);
  });
});
