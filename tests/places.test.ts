import { describe, expect, it } from 'vitest';
import { predictionPlaces, predictionRulesAt } from '../shared/game-settings';

const base = { ...predictionRulesAt('commute', 0), placeScore: [3, 1.5, .5, 0], placeGold: [300, 200, 100, 50] };
const places = (rules: Partial<typeof base>, ...differences: number[]) =>
  predictionPlaces({ ...base, ...rules }, differences).map(row => [row.place, row.score, row.gold]);

describe('prizes by place', () => {
  it('pays four places, and nobody after them', () => {
    expect(places({}, 10, 20, 30, 40, 50)).toEqual([[1, 3, 300], [2, 1.5, 200], [3, .5, 100], [4, 0, 50], [5, 0, 0]]);
  });
  it('gives every joint place the whole prize, or shares what the joint places would have had', () => {
    expect(places({ tie: 'all' }, 10, 10, 30)).toEqual([[1, 3, 300], [1, 3, 300], [3, .5, 100]]);
    expect(places({ tie: 'split' }, 10, 10, 30)).toEqual([[1, 2, 250], [1, 2, 250], [3, .5, 100]]);
  });
  it('skips everybody below the minimum number of players, and anybody too far off', () => {
    expect(places({ minPlayers: 3 }, 10, 20)).toEqual([[null, 0, 0], [null, 0, 0]]);
    expect(places({ placeWithin: 600 }, 600, 601)).toEqual([[1, 3, 300], [null, 0, 0]]);
  });
});
