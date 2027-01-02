import type { ArtKey } from './characters';

export const ACCOUNT_RULES = {
  /** One correction or gift. */
  goldMax: 1_000_000, scoreMax: 1000, ticketMax: 100,
  reasonMax: 40,
  welcomeGold: 10_000,
  temporaryHours: 24, recordPage: 30,
} as const;

/** What an operator can hand out. Gold and score are corrected for one person, either way. */
export const GIFTS = [
  { id: 'speetto', name: '스피또 이용권', unit: '장' },
  { id: 'lotto', name: '로또 이용권', unit: '장' },
  { id: 'tag', name: '별명 뽑기권', unit: '장' },
  { id: 'gold', name: '골드', unit: 'G' },
] as const;
export type GiftId = typeof GIFTS[number]['id'];
export const giftText = (id: GiftId, count: number): string => id === 'gold' ? `${count.toLocaleString('ko-KR')}G` : `${GIFTS.find(gift => gift.id === id)!.name} ${count.toLocaleString('ko-KR')}장`;
export const validGift = (id: unknown, count: unknown): id is GiftId => Number.isSafeInteger(count) && (count as number) > 0
  && (id === 'gold' ? (count as number) <= ACCOUNT_RULES.goldMax && (count as number) % 10 === 0 : GIFTS.some(gift => gift.id === id) && (count as number) <= ACCOUNT_RULES.ticketMax);
/** Gold in steps of 10, score in half points, never nothing. */
export const validCorrection = (currency: unknown, amount: unknown): boolean => typeof amount === 'number' && amount !== 0 && (currency === 'gold'
  ? Number.isSafeInteger(amount / 10) && Math.abs(amount) <= ACCOUNT_RULES.goldMax
  : currency === 'score' && Number.isSafeInteger(amount * 2) && Math.abs(amount) <= ACCOUNT_RULES.scoreMax);
export const usernameProblem = (value: string) => /^[a-z0-9_-]{2,32}$/.test(value) ? null : '아이디는 영어 소문자와 숫자로 2자부터 32자까지 쓸 수 있어요.';

export interface Account {
  id: string; username: string; displayName: string; character: ArtKey | null; photoVersion: number | null;
  gold: number;
  /** This week's. */
  score: number;
  tickets: { speetto: number; lotto: number; tag: number };
  /** The newest thing we know this person did: signing in, opening the notifications or a line in their records. */
  lastSeen: string | null;
  suspended: boolean; rankHidden: boolean; chatOff: boolean;
  /** Until when the temporary password works. null once they have chosen their own. */
  temporaryUntil: string | null;
}
export interface AccountRecord { id: string; currency: 'gold' | 'score'; amount: number; reason: string; createdAt: string }
export interface AccountRecords { records: AccountRecord[]; nextBefore: string | null }
/** Shown once and stored nowhere. */
export interface TemporaryPassword { accountId: string; password: string; until: string }
export interface AccountsResponse { accounts: Account[]; temporary?: TemporaryPassword }

export type AccountAction =
  | { action: 'correct'; currency: 'gold' | 'score'; amount: number; reason: string; notify: boolean; requestId: string }
  | { action: 'gift'; gift: GiftId; count: number; reason: string; notify: boolean; requestId: string }
  | { action: 'password' } | { action: 'logout' }
  | { action: 'suspend' | 'hideRank' | 'stopChat'; on: boolean }
  | { action: 'rename'; displayName: string };
export interface NewAccount { username: string; displayName: string; gold: number }
