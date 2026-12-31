import type { NotificationPayload } from './notifications';

export const PUSH_CATEGORIES = ['bingo', 'yacht', 'toilet', 'catchmind', 'quiz', 'results', 'rewards', 'achievements', 'stocks', 'admin'] as const;
export type PushCategory = typeof PUSH_CATEGORIES[number];
export interface PushPreferences {
  categories: Record<PushCategory, boolean>;
  quietEnabled: boolean;
  /** 24-hour HH:mm, Korean time. The end minute is included in normal delivery. */
  quietStart: string;
  quietEnd: string;
}

export const DEFAULT_PUSH_PREFERENCES: PushPreferences = {
  categories: { bingo: true, yacht: true, toilet: true, catchmind: true, quiz: true, results: false, rewards: false, achievements: false, stocks: false, admin: false },
  quietEnabled: true, quietStart: '23:00', quietEnd: '08:00',
};
export interface PushSettingsResponse { preferences: PushPreferences; publicKey: string | null; subscribed: boolean }
export interface PushSubscriptionInput { endpoint: string; keys: { auth: string; p256dh: string } }

export function pushCategory(payload: NotificationPayload): PushCategory {
  switch (payload.kind) {
    case 'turn': return payload.game === 'bingo-lead' ? 'bingo' : payload.game;
    case 'toilet': case 'game': case 'vault': case 'snack': case 'olympics': return 'results';
    case 'quiz': return 'quiz';
    case 'rank': case 'lotto': case 'speetto': return 'rewards';
    case 'stock': return 'stocks';
    case 'achievement': return 'achievements';
    case 'admin': case 'room': return 'admin';
  }
}

/** Settings saved before a kind of push existed, or sent by an app opened
 * before it did, take that kind's default. */
export function completePushPreferences(value: unknown): unknown {
  const categories = (value as Partial<PushPreferences> | null)?.categories;
  return categories && typeof categories === 'object'
    ? { ...value as object, categories: { ...DEFAULT_PUSH_PREFERENCES.categories, ...categories } } : value;
}
const validTime = (value: unknown): value is string => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
export function isPushPreferences(value: unknown): value is PushPreferences {
  if (!value || typeof value !== 'object' || Object.keys(value).length !== 4) return false;
  const { categories, quietEnabled, quietStart, quietEnd } = value as Partial<PushPreferences>;
  return typeof quietEnabled === 'boolean' && validTime(quietStart) && validTime(quietEnd) && quietStart !== quietEnd &&
    !!categories && typeof categories === 'object' && Object.keys(categories).length === PUSH_CATEGORIES.length &&
    PUSH_CATEGORIES.every(key => typeof categories[key] === 'boolean');
}
