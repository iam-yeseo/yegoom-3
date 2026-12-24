import { describe, expect, it } from 'vitest';
import { GESTURE } from '../src/freethrow/gesture';
import { BALL_REST_RADIUS, REST, STAGE, shownBall } from '../src/freethrow/render';

describe('the ball in the hand', () => {
  const pulled = (share: number) => shownBall(REST.y + share * GESTURE.pullDown * STAGE.height, BALL_REST_RADIUS);

  it('rests where the swipe expects it, and leaves balls in the air alone', () => {
    expect(pulled(0).y).toBeCloseTo(REST.y, 1);
    expect(pulled(0).squash).toBeCloseTo(0, 3);
    expect(shownBall(200, 20)).toEqual({ y: 200, squash: 0 });
  });

  it('stays whole, 8px inside the court, however far it is pulled, and never jumps on the way back', () => {
    let last = pulled(0).y;
    for (let share = 0; share <= 1; share += .01) {
      const { y, squash } = pulled(share);
      expect(y + BALL_REST_RADIUS).toBeLessThanOrEqual(STAGE.height - 8);
      expect(y).toBeGreaterThanOrEqual(last - 1e-9);
      expect(y - last).toBeLessThan(1);
      expect(squash).toBeLessThanOrEqual(.14);
      last = y;
    }
  });
});
