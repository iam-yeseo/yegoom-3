import type { ShopMascot } from '../../shared/shop-mascots';
import { GameMotion } from './GameMotion';

export type RepresentativeState = 'idle' | 'sleepy' | 'happy' | 'greet' | 'jump';

export function RepresentativeMascot({ mascot, state, className, onDone, still }: {
  mascot: ShopMascot;
  state: RepresentativeState;
  className?: string;
  onDone?: () => void;
  still?: boolean;
}) {
  const once = state === 'greet' || state === 'jump';
  return <GameMotion name={`representative-${state}-${mascot}`} loop={!once}
    className={className} still={still} onDone={once ? onDone : undefined} />;
}
