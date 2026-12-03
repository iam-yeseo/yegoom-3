import type { ArtKey } from './characters';

export const SHOP_MASCOTS = ['bear', 'rabbit', 'fox', 'cat', 'puppy'] as const;
export type ShopMascot = typeof SHOP_MASCOTS[number];
export const DEFAULT_SHOP_MASCOT: ShopMascot = 'bear';
export const SHOP_MASCOT_NAMES: Record<ShopMascot, string> = {
  bear: '흉폭한 곰돌이', rabbit: '여유 넘치는 토끼', fox: '바보 같은 여우',
  cat: '활발한 치즈냥이', puppy: '졸린 강아지',
};

export function isShopMascot(value: unknown): value is ShopMascot {
  return typeof value === 'string' && (SHOP_MASCOTS as readonly string[]).includes(value);
}

/** Only an explicitly selected cat or bunny carries over from the original avatar set. */
export function resolveShopMascot(choice: unknown, avatar: ArtKey | null | undefined): ShopMascot {
  if (isShopMascot(choice)) return choice;
  if (avatar === 'bunny') return 'rabbit';
  if (avatar === 'cat') return 'cat';
  return DEFAULT_SHOP_MASCOT;
}
