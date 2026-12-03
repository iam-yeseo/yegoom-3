import type { GameId } from '../shared/types';

/** The saved flag is public; the hidden answer and the viewer's guess are never needed for the scene. */
export function predictionScene(id: GameId, resting: boolean, revealed: boolean, answerEntered: boolean) {
  if (resting) return { action: 'sleep', loop: true } as const;
  if (revealed) {
    const action = { wake: 'wake', offwork: 'commute', luck: 'clover' } as const;
    return { action: action[id], loop: false };
  }
  // The wake button records and publishes the answer in the same transaction.
  if (id === 'wake' || !answerEntered) return { action: 'sleep', loop: true } as const;
  return { action: id === 'offwork' ? 'work' : 'coffee', loop: true } as const;
}
