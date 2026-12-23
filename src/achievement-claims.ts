import { ACHIEVEMENT_CLAIM_LIMIT, achievementViews, type AchievementClaim, type AchievementView, type AchievementsResponse } from "../shared/achievements";
import { ApiFailure } from "./api";

export interface AchievementClient {
  load: () => Promise<AchievementsResponse>;
  claim: (claims: AchievementClaim[]) => Promise<AchievementsResponse>;
}

export const achieved = (item: AchievementView) => item.status !== "locked" || item.claimedCount > 0;

/** Show one row per definition. A single click collects its oldest reward;
 * the total and 모두 받기 include every outstanding period of every definition. */
export function achievementSummary(data: AchievementsResponse | null) {
  const items = data ? achievementViews(data.progress, data.claimedCounts) : [];
  const views = items.filter((item, i) => item.key !== items[i - 1]?.key);
  const unlocked = items.filter(item => item.status === "unlocked");
  return { views, unlocked, count: views.filter(achieved).length, waiting: unlocked.reduce((sum, item) => sum + item.reward, 0) };
}

/** What can be collected, one row per definition with how many payments it is
 * owed (a daily one left for three days pays three times). Newest first: the
 * one a toast just announced is at the top, not behind the fold. */
export function waitingAchievements(data: AchievementsResponse): { item: AchievementView; owed: number }[] {
  const open = data.progress.filter(row => row.claimedAt === null);
  return achievementSummary(data).views.filter(item => item.status === "unlocked").map(item => {
    const rows = open.filter(row => row.key === item.key);
    return { item, owed: rows.length, at: rows.map(row => row.unlockedAt).sort().at(-1) ?? "" };
  }).sort((a, b) => b.at.localeCompare(a.at)).map(({ item, owed }) => ({ item, owed }));
}

export async function collectAchievements(client: AchievementClient, items: AchievementView[], isCurrent: () => boolean) {
  let next: AchievementsResponse | undefined;
  let earned = 0;
  for (let start = 0; start < items.length; start += ACHIEVEMENT_CLAIM_LIMIT) {
    if (!isCurrent()) return null;
    const batch = items.slice(start, start + ACHIEVEMENT_CLAIM_LIMIT);
    try {
      next = await client.claim(batch.map(({ key, periodKey }) => ({ key, periodKey })));
      earned += next.claimedGold ?? batch.reduce((sum, item) => sum + item.reward, 0);
    } catch (cause) {
      if (!(cause instanceof ApiFailure && cause.code === "ALREADY_CLAIMED")) throw cause;
      // A different device took the entire batch. Continue with the remaining
      // periods and refresh once if the final request gave us no updated list.
      next = undefined;
    }
  }
  if (!isCurrent()) return null;
  return { next: next ?? await client.load(), earned };
}

/** How many each account has earned, as last seen: 내 정보 shows the number
 * without waiting for the whole list on every visit. */
const earnedCounts = new Map<string, { count: number; at: number }>();
export const rememberAchieved = (userId: string, count: number) => { earnedCounts.set(userId, { count, at: Date.now() }); };
export const knownAchieved = (userId: string) => earnedCounts.get(userId);
