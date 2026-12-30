import { useSyncExternalStore } from 'react';

// Keep the compact layout on short landscape displays. Resize without navigating.
const desktop = '(min-width: 1024px) and (min-height: 640px)';
const query = typeof window !== 'undefined' && window.matchMedia?.(desktop);
function subscribe(change: () => void) {
  if (!query) return () => {};
  query.addEventListener('change', change);
  return () => query.removeEventListener('change', change);
}
export function useDesktop() {
  return useSyncExternalStore(subscribe, () => !!query && query.matches, () => false);
}
