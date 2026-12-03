import { describe, expect, it } from 'vitest';
import { predictionScene } from '../src/prediction-scene';

describe('daily prediction scenes', () => {
  it.each([
    ['wake', 'sleep', 'wake'],
    ['offwork', 'work', 'commute'],
    ['luck', 'coffee', 'clover'],
  ] as const)('%s uses the author’s published state at every stage', (id, posted, revealed) => {
    expect(predictionScene(id, false, false, false)).toEqual({ action: 'sleep', loop: true });
    expect(predictionScene(id, false, false, true)).toEqual({ action: posted, loop: true });
    expect(predictionScene(id, false, true, true)).toEqual({ action: revealed, loop: false });
    expect(predictionScene(id, true, false, false)).toEqual({ action: 'sleep', loop: true });
    expect(predictionScene(id, true, true, true)).toEqual({ action: 'sleep', loop: true });
  });
});
