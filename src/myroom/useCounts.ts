import { useEffect, useState } from 'react';
import type { ClawCollection } from '../../shared/types';
import { api } from '../api';
import type { Counts } from './dolls';

export type CollectionSource = { kind: 'account'; userId: string } | ({ kind: 'preview' } & ClawCollection);

/** What a player of the preview can look at before they have caught anything. */
const examples: Counts = { 1: 4, 2: 2, 3: 8, 5: 1, 6: 3, 7: 6, 9: 1, 10: 4, 11: 2, 13: 3, 14: 5, 15: 1 };

/** How many of each doll the player has, asked for each time that a window about them opens. Never
 * sample data on a network failure, and no answer that was meant for a window from before. */
export function useCounts(source: CollectionSource, example: boolean, open: boolean): { counts: Counts | null; failed: boolean; again: () => void } {
  const [remote, setRemote] = useState<Counts | 'failed' | null>(null), [attempt, setAttempt] = useState(0);
  const owner = source.kind === 'account' ? source.userId : null;
  useEffect(() => {
    if (owner === null || !open) return;
    let live = true;
    api.clawCollection(owner).then(result => { if (live) setRemote(result?.counts ?? 'failed'); }, () => { if (live) setRemote('failed'); });
    return () => { live = false; setRemote(null); };
  }, [owner, open, attempt]);
  const again = () => setAttempt(n => n + 1);
  if (source.kind === 'preview') return { counts: example ? examples : source.counts, failed: false, again };
  return { counts: remote === 'failed' ? null : remote, failed: remote === 'failed', again };
}
