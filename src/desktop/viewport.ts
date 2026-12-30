import { useSyncExternalStore } from 'react';

// The PC layout starts at 1024 × 540: a laptop's browser window (1280 × 552, 1366 × 600) gets it, and a rotated
// phone or a window shorter than that keeps the compact column, where the layouts for a short screen stop at 540px.
// The same query opens every PC rule in the CSS (docs/design.md). Resize without navigating.
const desktop = '(min-width: 1024px) and (min-height: 540px)';
const query = typeof window !== 'undefined' && window.matchMedia?.(desktop);
function subscribe(change: () => void) {
  if (!query) return () => {};
  query.addEventListener('change', change);
  return () => query.removeEventListener('change', change);
}
export function useDesktop() {
  return useSyncExternalStore(subscribe, () => !!query && query.matches, () => false);
}
