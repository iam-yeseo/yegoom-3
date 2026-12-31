import { describe, expect, it } from 'vitest';
import {
  CLUBS, COURSE, GOLF, GREENWAY, MAX_SHOTS, cleanGolf, courseFor, golfAim, golfInput, golfWinds, hitGolf, judgeGolf,
  landMargin, lieAt, practiceGolfSeed, reachOf, startGolf, type Club, type GolfGame, type GolfHole, type GolfInput, type GolfWind, type Spot,
} from '../shared/olympics/golf';
import { hazardPaths } from '../shared/olympics/golf-hazards';
import { greenHeight, greenSlope } from '../shared/olympics/golf-slope';
import { judgeOlympic, olympicSeed } from '../shared/olympics/judge';
import { OLYMPICS } from '../shared/olympics/rules';

const clubs: Club[] = ['driver', 'wood', 'iron', 'putter'];
const tee = { x: 180, y: 560 }, cup = { x: 180, y: 60 };
const straight: GolfHole = {
  ...COURSE[0]!, tee, cup, path: [tee, cup], width: 70,
  green: { ...cup, rx: 40, ry: 40 }, slope: { x: 0, y: 0 }, sand: [], water: [], trees: [],
};
const calm: GolfWind = { x: 1, y: 0, turn: 0, force: 0 };
const wind: GolfWind = { ...calm, force: 50 };
const drive = golfInput(0, -1, 100, 'driver');
const putt = (distance: number, power: number, offset = 0) =>
  hitGolf(straight, { x: cup.x + offset, y: cup.y + distance }, 'green', golfInput(0, -1, power, 'putter'), wind);

describe('golf clubs and ball motion', () => {
  it('saves a normalized direction, integer power and the actual club on every shot', () => {
    expect(golfInput(-3, 4, 55.6, 'wood')).toEqual({ dx: -600, dy: 800, power: 56, club: 'wood' });
    expect(golfInput(1, 1, 0, 'putter').power).toBe(1);
    expect(golfInput(1, 1, 101, 'iron').power).toBe(100);
    expect(cleanGolf([{ ...drive, holed: true }])).toEqual([drive]);
    for (const change of [
      { club: undefined }, { club: 'wedge' }, { club: 'toString' }, { dx: 0, dy: 0 }, { dy: -500 },
      { dx: 1000, dy: 1000 }, { dx: .1 }, { power: 0 }, { power: 101 }, { power: 18.5 },
    ]) expect(typeof cleanGolf([{ ...drive, ...change }])).toBe('string');
    expect(MAX_SHOTS).toBe(24);
    expect(typeof cleanGolf(Array(MAX_SHOTS + 1).fill(drive))).toBe('string');
  });

  it('matches the aim without wind, rolls after landing and responds to the wind only in flight', () => {
    expect(clubs.map(club => reachOf('fairway', 100, club))).toEqual([235, 190, 135, 30]);
    for (const club of clubs) {
      const input = golfInput(0, -1, 100, club);
      const shot = hitGolf(straight, tee, 'fairway', input, calm);
      const windy = hitGolf(straight, tee, 'fairway', input, wind);
      const target = golfAim(tee, 'fairway', input);
      expect(shot.roll.at(-1)).toEqual(shot.to);
      expect(shot.putt).toBe(club === 'putter');
      if (club === 'putter') {
        expect(shot.flight).toBeNull();
        expect(shot.to.y).toBeCloseTo(target.y);
        expect(windy).toEqual(shot);
      } else {
        expect(shot.flight!.to).toEqual(target);
        expect(shot.roll[0]).toEqual(target);
        expect(target.y - shot.to.y).toBeCloseTo(CLUBS[club].roll);
        expect(windy.flight!.to.x).toBeGreaterThan(shot.flight!.to.x);
      }
    }
    expect(hitGolf(straight, { x: 180, y: 80 }, 'green', golfInput(0, 1, 50, 'driver'), calm).putt).toBe(false);
  });

  it('catches a measured putt and lets a fast one pass', () => {
    expect(putt(10, 34)).toMatchObject({ holed: true, to: cup });
    expect(putt(10, 100)).toMatchObject({ holed: false });
    expect(putt(10, 100).to.y).toBeLessThan(cup.y);
    // At the far rim, a 12.9 m putt has less than 2.5 m of roll left, a 13.2 m putt has more.
    expect(putt(10, 43).holed).toBe(true);
    expect(putt(10, 44).holed).toBe(false);
  });

  it('requires the ball centre to enter the circular rim, even if the ball overlaps it', () => {
    expect(GREENWAY).toMatchObject({ cup: .54, ball: .215 });
    for (const side of [-1, 1]) {
      expect(putt(3, 10, side * (GREENWAY.cup - .01))).toMatchObject({ holed: true, to: cup });
      expect(putt(3, 10, side * (GREENWAY.cup + .01))).toMatchObject({ holed: false, lie: 'green' });
    }
    // A 3 m putt finishes 40 cm short. Its lateral offset also counts.
    expect(putt(3.4, 10, .35).holed).toBe(true);
    expect(putt(3.4, 10, .4).holed).toBe(false);
  });

  it('leaves a short miss on the green for a minimum-power tap-in', () => {
    const short = putt(.86, 1);
    expect(short.holed).toBe(false);
    expect(short.to.y - cup.y).toBeCloseTo(.56);
    const tap = hitGolf(straight, short.to, short.lie, golfInput(0, -1, 1, 'putter'), calm);
    expect(tap).toMatchObject({ holed: true, to: cup });
  });

  it('slows down in bunkers and trees, with the iron more useful than the driver in sand', () => {
    const landing = { x: tee.x, y: tee.y - CLUBS.driver.metres };
    const sand = hitGolf({ ...straight, sand: [{ ...landing, rx: 8, ry: 8 }] }, tee, 'fairway', drive, calm);
    const tree = hitGolf({ ...straight, trees: [{ ...landing, r: 8 }] }, tee, 'fairway', drive, calm);
    expect(sand.lie).toBe('sand');
    expect(tree.lie).toBe('tree');
    expect(sand.to.y).toBeGreaterThan(tree.to.y);
    expect(tree.to.y).toBeGreaterThan(hitGolf(straight, tee, 'fairway', drive, calm).to.y);
    expect(reachOf('sand', 100, 'iron')).toBeGreaterThan(reachOf('sand', 100, 'driver'));
    for (const club of clubs) for (const lie of ['rough', 'tree', 'sand'] as const) {
      expect(reachOf(lie, 100, club)).toBeGreaterThan(0);
      expect(reachOf(lie, 100, club)).toBeLessThan(reachOf('fairway', 100, club));
    }
  });

  it('flies over water but drops back to the original spot on a wet landing or roll', () => {
    const pond = (y: number) => ({ ...straight, water: [{ x: tee.x, y, rx: 12, ry: 4 }] });
    expect(hitGolf(pond(440), tee, 'fairway', drive, calm).splash).toBe(false);
    for (const hole of [pond(325), pond(315)]) {
      const shot = hitGolf(hole, tee, 'fairway', drive, calm);
      expect(shot).toMatchObject({ splash: true, holed: false, to: tee, lie: 'fairway' });
      expect(lieAt(hole, shot.roll.at(-1)!)).toBe('water');
    }
  });
});

describe('golf rebounds', () => {
  it('loses height and distance on each rebound and rolls after the last one', () => {
    const shot = hitGolf(straight, tee, 'fairway', drive, calm);
    expect(shot.bounces).toHaveLength(3);
    let height = shot.flight!.height, travel = CLUBS.driver.roll, last = 0;
    for (const arc of shot.bounces) {
      expect(arc.start).toBe(last);
      expect(arc.height).toBeGreaterThan(0);
      expect(arc.height).toBeLessThan(height);
      const distance = shot.roll[arc.start]!.y - shot.roll[arc.end]!.y;
      expect(distance).toBeGreaterThan(0);
      expect(distance).toBeLessThan(travel);
      height = arc.height; travel = distance; last = arc.end;
    }
    expect(shot.roll[last]!.y).toBeGreaterThan(shot.to.y);
    expect(hitGolf(straight, tee, 'fairway', drive, calm)).toEqual(shot);
    expect(putt(8, 35).bounces).toHaveLength(0);
  });

  it('damps a bounce in the rough and absorbs it in sand and water', () => {
    const landing = { x: tee.x, y: tee.y - CLUBS.driver.metres, rx: 16, ry: 16 };
    for (const kind of ['sand', 'water'] as const) {
      const shot = hitGolf({ ...straight, [kind]: [landing] }, tee, 'fairway', drive, calm);
      expect(shot.bounces).toHaveLength(0);
      expect(shot.splash).toBe(kind === 'water');
    }
    const rough = hitGolf(straight, { x: tee.x + 39, y: tee.y }, 'fairway', drive, calm);
    expect(rough.lie).toBe('rough');
    expect(rough.bounces).toHaveLength(2);
    expect(rough.bounces[0]!.height).toBeLessThan(hitGolf(straight, tee, 'fairway', drive, calm).bounces[0]!.height);
  });

  it('skips the hole in mid-air but catches the same chip at a low-speed touchdown', () => {
    const iron = golfInput(0, -1, 66, 'iron');
    // A glancing shot spanning a short chord of the opening in one hop.
    const from = { x: cup.x + .43, y: cup.y + reachOf('fairway', iron.power, 'iron') + .46 };
    const skipped = hitGolf(straight, from, 'fairway', iron, calm);
    expect(skipped.bounces.length).toBeGreaterThan(0);
    const arc = skipped.bounces[0]!;
    expect(skipped.roll.slice(arc.start + 1, arc.end).some(p => Math.hypot(p.x - cup.x, p.y - cup.y) < GREENWAY.cup)).toBe(true);
    expect(skipped.holed).toBe(false);
    const caught = hitGolf(straight, { x: from.x, y: from.y - .25 }, 'fairway', iron, calm);
    expect(caught.holed).toBe(true);
    expect(caught.bounces).toHaveLength(0);
  });
});

describe('putting on sloped greens', () => {
  // Roll across the centre with the flag well off the line of the putt.
  const from = { x: cup.x, y: cup.y + 6 };
  const roll = (x: number, y: number) => hitGolf(
    { ...straight, cup: { x: cup.x + 16, y: cup.y }, slope: { x, y } },
    from, 'green', golfInput(0, -1, 40, 'putter'), calm,
  );

  it('curves progressively to either side on a cross slope', () => {
    for (const side of [-1, 1]) {
      const shot = roll(side * .02, 0), mid = shot.roll[Math.floor(shot.roll.length / 2)]!;
      const bend = side * (shot.to.x - from.x);
      expect(bend).toBeGreaterThan(0);
      // A fixed change of aim would follow the chord from start to finish.
      const fraction = (from.y - mid.y) / (from.y - shot.to.y);
      expect(side * (mid.x - from.x)).toBeLessThan(bend * fraction);
    }
  });

  it('rolls farther downhill and stops sooner uphill at the same power', () => {
    const flat = roll(0, 0);
    expect(flat.to.x).toBe(from.x);
    expect(from.y - flat.to.y).toBeCloseTo(reachOf('green', 40, 'putter'));
    expect(roll(0, -.02).to.y).toBeLessThan(flat.to.y);
    expect(roll(0, .02).to.y).toBeGreaterThan(flat.to.y);
  });

  it('matches the downhill gradient of the rendered height across all 18 greens', () => {
    const step = .001;
    for (const hole of COURSE) {
      const { green, slope, tee } = hole;
      const centre = greenSlope(hole, green.x, green.y);
      expect(Math.hypot(centre.x, centre.y), hole.name).toBeGreaterThan(0);
      expect(centre.x).toBeCloseTo(slope.x, 5);
      expect(centre.y).toBeCloseTo(slope.y, 5);
      expect(greenSlope(hole, tee.x, tee.y)).toEqual({ x: 0, y: 0 });
      expect(greenHeight(hole, tee.x, tee.y)).toBeCloseTo(0);
      for (const [u, v] of [[0, 0], [.3, -.4], [-.8, .25], [1, 0], [0, -1]]) {
        const x = green.x + green.rx * u, y = green.y + green.ry * v;
        const down = greenSlope(hole, x, y);
        const height = (dx: number, dy: number) => greenHeight(hole, x + dx, y + dy);
        expect(down.x, hole.name).toBeCloseTo((height(-step, 0) - height(step, 0)) / (2 * step), 5);
        expect(down.y, hole.name).toBeCloseTo((height(0, -step) - height(0, step)) / (2 * step), 5);
      }
    }
  });

  it('replays every green with the same path even in a different wind', () => {
    const input = golfInput(0, -1, 24, 'putter');
    for (const hole of COURSE) {
      const start = { x: hole.green.x + 6, y: hole.green.y + 4 };
      const shot = hitGolf(hole, start, 'green', input, calm);
      expect(hitGolf(structuredClone(hole), start, 'green', input, wind), hole.name).toEqual(shot);
    }
  });
});

describe('golf water and bunker outlines', () => {
  it('keeps the drawn hazards on the island and the marked landing areas clear', () => {
    for (const hole of COURSE) {
      expect(hole.path.every(p => ['fairway', 'green'].includes(lieAt(hole, p))), hole.name).toBe(true);
      expect(lieAt(hole, hole.cup)).toBe('green');
      for (const kind of ['water', 'sand'] as const) {
        const paths = hazardPaths(hole, kind);
        expect(paths.length > 0, hole.name).toBe(hole[kind].length > 0);
        for (const path of paths) {
          expect(path.length).toBeGreaterThanOrEqual(3);
          expect(path.every(({ x, y }) => x >= 0 && x <= GREENWAY.width && y >= 0 && y <= GREENWAY.height
            && landMargin(hole, x, y) > 0), hole.name).toBe(true);
          const twiceArea = path.reduce((sum, p, i) => sum + p.x * path.at(i - 1)!.y - p.y * path.at(i - 1)!.x, 0);
          expect(Math.abs(twiceArea), hole.name).toBeGreaterThan(0);
        }
      }
    }
  });

  it.each(['water', 'sand'] as const)('judges shots either side of the visible %s edge', kind => {
    const hole = { ...straight, [kind]: [{ x: tee.x, y: 300, rx: 30, ry: 18 }] };
    const path = hazardPaths(hole, kind)[0]!;
    // Intersect the drawn polygon with the shot line, including its closing edge.
    const lip = Math.min(...path.flatMap((a, i) => {
      const b = path.at(i - 1)!;
      return (a.x > tee.x) === (b.x > tee.x) ? [] : [a.y + (b.y - a.y) * (tee.x - a.x) / (b.x - a.x)];
    }));
    expect(Number.isFinite(lip)).toBe(true);
    const land = (offset: number) => hitGolf(hole, { x: tee.x, y: lip + offset + reachOf('fairway', 50, 'iron') },
      'fairway', golfInput(0, -1, 50, 'iron'), calm);
    const inside = land(.3), outside = land(-.3);
    expect(lieAt(hole, inside.flight!.to)).toBe(kind);
    expect(inside).toMatchObject(kind === 'water' ? { splash: true, to: inside.from } : { splash: false, lie: 'sand' });
    expect(lieAt(hole, outside.flight!.to)).toBe('fairway');
    expect(outside).toMatchObject({ splash: false, lie: 'fairway' });
  });
});

describe('golf island boundaries', () => {
  it('rounds both ends of the path and keeps a bank around each marked feature', () => {
    expect(landMargin(straight, tee.x, tee.y + 60)).toBeGreaterThan(0);
    expect(landMargin(straight, tee.x + 60, tee.y + 60)).toBeLessThan(0);
    expect(landMargin(straight, cup.x, cup.y - 60)).toBeGreaterThan(0);
    expect(landMargin(straight, cup.x - 60, cup.y - 60)).toBeLessThan(0);
    for (const hole of COURSE) {
      const bank = (x: number, y: number, rx: number, ry: number) => Math.min(
        landMargin(hole, x - rx, y), landMargin(hole, x + rx, y),
        landMargin(hole, x, y - ry), landMargin(hole, x, y + ry),
      );
      for (const { x, y, r } of hole.trees) expect(bank(x, y, r + 14, r + 14), hole.name).toBeGreaterThan(0);
      for (const { x, y, rx, ry } of [hole.green, ...hole.water, ...hole.sand]) {
        expect(bank(x, y, rx + 10, ry + 10), hole.name).toBeGreaterThan(0);
      }
    }
  });

  it('uses the island shoreline even when the flight crosses the old map rectangle', () => {
    const safe = hitGolf(straight, tee, 'fairway', golfInput(0, 1, 47, 'iron'), calm);
    expect(safe.to.y).toBeGreaterThan(GREENWAY.height);
    expect(safe.out).toBeFalsy();
    const wide = hitGolf(straight, tee, 'fairway', golfInput(1, 0, 100, 'driver'), calm);
    expect(wide.flight!.to.x).toBe(tee.x + CLUBS.driver.metres);
    expect(wide.roll).toEqual([wide.flight!.to]);
    expect(wide).toMatchObject({ out: true, splash: false, holed: false, to: tee, lie: 'fairway' });
  });

  it('stops a rolling ball at the first crossing and drops it back on its original lie', () => {
    const from = { x: tee.x + 72, y: tee.y };
    const shot = hitGolf(straight, from, 'rough', golfInput(1, 0, 100, 'putter'), calm);
    expect(shot).toMatchObject({ out: true, splash: false, to: from, lie: 'rough' });
    expect(landMargin(straight, shot.roll.at(-2)!.x, from.y)).toBeGreaterThan(0);
    expect(landMargin(straight, shot.roll.at(-1)!.x, from.y)).toBeLessThanOrEqual(0);
  });

  it('adds one penalty stroke per out-of-bounds shot and replays penalties separately from water', () => {
    const game = startGolf(0), input = golfInput(1, 0, 100, 'driver');
    expect(game.hit(input).out).toBe(true);
    expect(game.strokes).toBe(2);
    expect(game.ball).toEqual(game.course[0]!.tee);
    const result = judgeGolf(Array(4).fill(input), 0);
    expect(result.holes).toEqual([{ strokes: 8, water: 0, holed: false }]);
  });
});

// Pick the shortest club that can reach the flag. On a long hole, aim for the
// farthest reachable bend in the fairway first. No wind or rollout correction.
function approach(game: GolfGame): GolfInput {
  const hole = game.course[game.hole]!, ball = game.ball;
  const distance = (spot: Spot) => Math.hypot(spot.x - ball.x, spot.y - ball.y);
  const sorted = clubs.map(club => ({ club, range: reachOf(game.lie, 100, club) })).sort((a, b) => a.range - b.range);
  const longest = sorted.at(-1)!;
  const bend = hole.path.filter(point => point.y < ball.y - 30 && distance(point) <= longest.range).at(-1);
  const target = distance(hole.cup) <= longest.range ? hole.cup : bend ?? hole.cup;
  const { club, range } = sorted.find(option => option.range >= distance(target)) ?? longest;
  return golfInput(target.x - ball.x, target.y - ball.y, distance(target) * 100 / range, club);
}

describe('three-hole rounds', () => {
  it('cycles through all the practice holes and rejects stale saved shots without a club', () => {
    const holes = Array.from({ length: 6 }, (_, i) => courseFor(practiceGolfSeed(255, i * 4258, i))).flat();
    expect(new Set(holes.map(h => h.id)).size).toBe(18);
    expect(typeof judgeOlympic('golf', [{ dx: 0, dy: -1000, power: 80 }], 0)).toBe('string');
  });

  it('gives all players the same conditions, six different holes a day and all 18 every three days', () => {
    expect(COURSE.map(hole => hole.id)).toEqual(Array.from({ length: 18 }, (_, i) => i + 1));
    expect(new Set(COURSE.map(hole => hole.name)).size).toBe(18);
    const sessions = OLYMPICS.dates.flatMap(date => (['am', 'pm'] as const).map(half => {
      const seed = olympicSeed('golf', date, half, 'first');
      expect(olympicSeed('golf', date, half, 'second')).toBe(seed);
      const course = courseFor(seed);
      expect(course.map(hole => hole.par)).toEqual([3, 4, 5]);
      expect(new Set(course.map(hole => hole.theme)).size).toBe(3);
      expect(golfWinds(seed)).toHaveLength(3);
      expect(courseFor(seed ^ 0xffff00)).toEqual(course);
      return course.map(hole => hole.id);
    }));
    for (let day = 0; day < sessions.length; day += 2) {
      expect(new Set(sessions.slice(day, day + 2).flat()).size).toBe(6);
      if (day + 6 <= sessions.length) expect(new Set(sessions.slice(day, day + 6).flat()).size).toBe(18);
    }
  });

  it('can hole out and replay saved shots in every official session', () => {
    for (const date of OLYMPICS.dates) for (const half of ['am', 'pm'] as const) {
      const seed = olympicSeed('golf', date, half, 'test'), game = startGolf(seed), inputs: GolfInput[] = [];
      while (!game.over) {
        const input = approach(game);
        inputs.push(input);
        game.hit(input);
      }
      for (const [index, score] of game.scores.entries()) {
        const hole = game.course[index]!;
        expect(score.holed, date + half + hole.name).toBe(true);
        expect(score.strokes).toBeLessThanOrEqual(hole.par + 1);
      }
      const saved = cleanGolf(JSON.parse(JSON.stringify(inputs)));
      if (typeof saved === 'string') throw new Error(saved);
      const result = judgeGolf(saved, seed);
      expect(result).toMatchObject({ holes: game.scores, complete: true, used: inputs.length, playedMs: inputs.length * GOLF.shotMs });
      expect(result.strokes).toBe(game.scores.reduce((sum, hole) => sum + hole.strokes, 0));
      expect(judgeGolf(saved.slice(0, -1), seed).complete).toBe(false);
      expect(judgeOlympic('golf', saved, seed)).toMatchObject({ complete: true, rank: { score: -result.strokes } });
      expect(typeof judgeOlympic('golf', [...saved, drive], seed)).toBe('string');
    }
  });

  it('counts one penalty stroke per splash, returns to the original lie and advances at eight', () => {
    const game = startGolf(0), brook = golfInput(0, -1, 51, 'iron');
    for (let shot = 1; shot <= 4; shot++) {
      expect(game.hit(brook)).toMatchObject({ splash: true, to: game.course[0]!.tee, lie: 'fairway' });
      if (shot < 4) expect(game.strokes).toBe(shot * 2);
    }
    expect(game.scores).toEqual([{ strokes: 8, water: 4, holed: false }]);
    expect(game.hole).toBe(1);
    expect(game.strokes).toBe(0);
    expect(game.ball).toEqual(game.course[1]!.tee);
  });

  it('caps each unfinished hole at eight strokes and stops on the third one', () => {
    const tap = golfInput(0, -1, 1, 'putter');
    const result = judgeGolf(Array(MAX_SHOTS).fill(tap), 24);
    expect(result).toMatchObject({ strokes: 24, complete: true, used: 24 });
    expect(result.holes).toEqual(Array(3).fill({ strokes: 8, water: 0, holed: false }));
    expect(GOLF.shotMs).toBeLessThanOrEqual(850);
  });
});
