import type { ShopMascot } from '../../shared/shop-mascots';
import { useShop } from '../shop';
import { GameMotion } from './GameMotion';

// The first version of each scene keeps its original URL for existing cached clients.
const originalCast = {
  lotto: 'rabbit',
  speetto: 'cat',
  slot: 'bear',
  'nickname-tag': 'fox',
  'kuji-ticket': 'rabbit',
} as const satisfies Record<string, ShopMascot>;

export function ShopMotion({ name, still = false }: { name: keyof typeof originalCast; still?: boolean }) {
  const { mascot } = useShop();
  const asset = originalCast[name] === mascot ? name : `${name}-${mascot}`;
  if (still) return <img src={`/motions/stills/${asset}.svg`} alt="" draggable={false} />;
  return <GameMotion name={asset} />;
}
