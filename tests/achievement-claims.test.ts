import { describe, expect, it, vi } from 'vitest';
import type { AchievementsResponse } from '../shared/achievements';
import { notificationText } from '../shared/notifications';
import { achievementSummary, collectAchievements, waitingAchievements } from '../src/achievement-claims';
import { ApiFailure } from '../src/api';

describe('collecting repeated achievements', () => {
  const now = new Date('2026-10-30T00:00:00Z');
  const stale: AchievementsResponse = {
    progress: Array.from({ length: 81 }, (_, index) => ({
      key: 'wake_near', periodKey: new Date(now.getTime() - index * 86_400_000).toISOString().slice(0, 10),
      unlockedAt: now.toISOString(), claimedAt: null,
    })),
    claimedCounts: { wake_near: 2 }, unclaimed: 81, gold: 200, serverTime: now.toISOString(),
  };
  const fresh = { ...stale, progress: [], claimedCounts: { wake_near: 83 }, unclaimed: 0, gold: 8300 };
  const { unlocked } = achievementSummary(stale);
  const already = new ApiFailure(409, '다른 기기에서 받았어요.', 'ALREADY_CLAIMED');

  it('displays the saved award in notices and still reads legacy notices without a snapshot', () => {
    const notice = { id: 1, actorId: 'min', createdAt: now.toISOString(), unread: true };
    const payload = { kind: 'achievement' as const, key: 'freethrow_10', periodKey: '2026-10-30' };
    expect(notificationText({ ...notice, payload: { ...payload, reward: 150 } }, () => 'min').body).toBe('눌러서 150G 받기');
    expect(notificationText({ ...notice, payload }, () => 'min').body).toBe('눌러서 100G 받기');
  });

  it('continues when the first 80 were already collected and counts only the last award', async () => {
    const claim = vi.fn().mockRejectedValueOnce(already).mockResolvedValueOnce({ ...fresh, claimedGold: 100 });
    const load = vi.fn();
    const receipt = await collectAchievements({ load, claim }, unlocked, () => true);
    expect(claim).toHaveBeenLastCalledWith([{ key: 'wake_near', periodKey: '2026-10-30' }]);
    expect(receipt?.earned).toBe(100);
    expect(load).not.toHaveBeenCalled();
  });

  it('reloads when the final batch was collected elsewhere without treating a balance change as a payout', async () => {
    const claim = vi.fn().mockRejectedValue(already);
    const load = vi.fn().mockResolvedValue(fresh);
    expect(await collectAchievements({ load, claim }, unlocked, () => true)).toEqual({ next: fresh, earned: 0 });
    expect(load).toHaveBeenCalledOnce();
  });

  it('stops before another request when the viewer changes', async () => {
    let current = true;
    const claim = vi.fn(async () => {
      current = false;
      return { ...stale, claimedGold: 8000 };
    });
    expect(await collectAchievements({ load: vi.fn(), claim }, unlocked, () => current)).toBeNull();
    expect(claim).toHaveBeenCalledOnce();
  });
});

it('lists the rewards to collect newest first, with how many times each one pays', () => {
  const row = (key: string, periodKey: string, unlockedAt: string, claimedAt: string | null = null) => ({ key, periodKey, unlockedAt, claimedAt });
  const waiting = waitingAchievements({ claimedCounts: {}, progress: [
    row('welcome', '', '2026-10-01T00:00:00Z'),
    row('attend_first', '', '2026-10-05T00:00:00Z', '2026-10-05T00:00:00Z'),
    row('wake_near', '2026-10-02', '2026-10-02T00:00:00Z'),
    row('wake_near', '2026-10-03', '2026-10-03T00:00:00Z'),
    row('font_size', '', '2026-10-04T00:00:00Z'),
  ] } as AchievementsResponse);
  expect(waiting.map(({ item, owed }) => [item.key, owed])).toEqual([['font_size', 1], ['wake_near', 2], ['welcome', 1]]);
  // Pressing a row collects its oldest reward first.
  expect(waiting[1]!.item.periodKey).toBe('2026-10-02');
});
