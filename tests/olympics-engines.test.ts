import { describe, expect, it } from 'vitest';
import { ARCHERY, ARCHERY_TOTAL, archeryTie, archeryWindAt, archeryWinds, cleanArchery, judgeArchery, ringPoints, shootArrow, swayAt } from '../shared/olympics/archery';
import { BOWLING, judgeBowling, scoreFrame, startBowling, type BowlInput } from '../shared/olympics/bowling';
import { COURSE, GOLF, GREENWAY, golfInput, judgeGolf, lieAt, reachOf, startGolf, type GolfInput } from '../shared/olympics/golf';
import { judgeOlympic, olympicSeed } from '../shared/olympics/judge';
import { OLYMPICS, OLYMPIC_DAY_MAX, OLYMPIC_END, OLYMPIC_SPORTS, OLYMPIC_START, ceremoniesDue, olympicMoment, placesOf } from '../shared/olympics/rules';
import { BOOTH, SHOOTING, judgeShooting, openRange, zoneOf, type GunInput } from '../shared/olympics/shooting';
import { SPRINT, gunAt, judgeSprint, startRun } from '../shared/olympics/sprint';
import { dayMedals, standingsOf } from '../shared/olympics/standings';
import { recordText, resultText } from '../shared/olympics/text';
import { olympicsCard } from '../src/olympics/words';
import { previewOlympicsSummary, summaryAt } from '../src/olympics/summary';
import { createOlympicsPreview } from '../src/olympics/preview';
import { olympicsDepth, olympicsPage } from '../src/olympics/path';

const at = (text: string) => Date.parse(`${text}+09:00`);

describe('the days of the Olympics', () => {
  it('opens at midnight, changes at noon and gives the medals at 22:00', () => {
    expect(olympicMoment(OLYMPIC_START - 1)).toMatchObject({ phase: 'before', date: null, changesAt: OLYMPIC_START });
    expect(olympicMoment(OLYMPIC_START)).toMatchObject({ phase: 'play', date: '2027-01-04', day: 1, half: 'am', changesAt: at('2027-01-04T12:00:00') });
    expect(olympicMoment(at('2027-01-04T12:00:00'))).toMatchObject({ half: 'pm', changesAt: at('2027-01-04T22:00:00') });
    expect(olympicMoment(at('2027-01-04T22:00:00'))).toMatchObject({ phase: 'ceremony', date: '2027-01-04', half: null, changesAt: at('2027-01-05T00:00:00') });
    expect(olympicMoment(at('2027-01-10T21:59:59'))).toMatchObject({ phase: 'play', day: 7 });
    expect(olympicMoment(OLYMPIC_END)).toMatchObject({ phase: 'ended', changesAt: null });
    expect(ceremoniesDue(at('2027-01-05T21:00:00'))).toEqual(['2027-01-04']);
  });
  it('gives equal records the same place and skips the next one', () => {
    expect(placesOf([{ n: 5 }, { n: 7 }, { n: 7 }, { n: 1 }], (a, b) => b.n - a.n).map(row => row.place)).toEqual([1, 1, 3, 4]);
  });
  it('takes the better half, pays 4-3-2-1 and breaks a tie by medals', () => {
    const detail = { sport: 'bowling', points: 0, strikes: 0, spares: 0, frames: [] } as const;
    const game = (userId: string, half: 'am' | 'pm', score: number) => ({ userId, sport: 'bowling' as const, half, score, tie: 0, detail: { ...detail, points: score, frames: [] } });
    const medals = dayMedals([game('a', 'am', 90), game('a', 'pm', 120), game('b', 'am', 120), game('c', 'pm', 100), game('d', 'am', 20)]);
    expect(medals.map(medal => [medal.userId, medal.place, medal.points, medal.gold])).toEqual(expect.arrayContaining([['a', 1, 4, 1000], ['b', 1, 4, 1000], ['c', 3, 2, 300], ['d', 4, 1, 100]]));
    expect(medals.find(medal => medal.userId === 'a')!.half).toBe('pm');
    expect(standingsOf(['a', 'b', 'c', 'd', 'e'], medals).map(row => [row.userId, row.place])).toEqual([['a', 1], ['b', 1], ['c', 3], ['d', 4], ['e', 5]]);
    expect(OLYMPIC_DAY_MAX).toBe(32);
  });
});

describe('the five new sports', () => {
  it('scores a bowling frame at once', () => {
    expect(scoreFrame([10])).toMatchObject({ kind: 'strike', points: 30 });
    expect(scoreFrame([7, 3])).toMatchObject({ kind: 'spare', points: 17 });
    expect(scoreFrame([7, 2])).toMatchObject({ kind: 'open', points: 9 });
    expect(scoreFrame([7])).toMatchObject({ kind: null, points: null });
  });
  it('bowls the same game from the same throws, ten frames long', () => {
    const inputs: BowlInput[] = [], game = startBowling(11);
    while (!game.over) { const input = { pos: (inputs.length * 7) % 21 - 10, aim: (inputs.length * 5) % 15 - 7, power: 60 + inputs.length }; inputs.push(input); game.roll(input); }
    const judged = judgeBowling(inputs, 11);
    expect(judged).toMatchObject({ complete: true, used: inputs.length });
    expect(judged.frames).toEqual(game.scores());
    expect(judged.points).toBeLessThanOrEqual(BOWLING.frames * BOWLING.strike);
    expect(judgeBowling(inputs.slice(0, -1), 11).complete).toBe(false);
    // A straight, brisk ball down the middle is worth something.
    expect(startBowling(3).roll({ pos: 3, aim: 0, power: 75 }).fallen.length).toBeGreaterThan(4);
    expect(startBowling(3).roll({ pos: 100, aim: 100, power: 75 }).gutterAt).not.toBeNull();
  });
  it('shoots arrows into rings, with the wind and a tiring arm', () => {
    expect([0, ARCHERY.x10Radius, ARCHERY.ring, ARCHERY.ring + .01, ARCHERY.face, ARCHERY.face + .01].map(ringPoints)).toEqual([10, 10, 10, 9, 1, 0]);
    const winds = archeryWinds(5);
    expect(winds).toHaveLength(ARCHERY.rounds);
    // The wind carries an arrow its own way.
    for (const [round, wind] of winds.entries()) if (Math.abs(wind) > 5) expect(Math.sign(shootArrow({ x: 0, y: 0, hold: 500 }, round * 3, 5).x)).toBe(Math.sign(wind));
    const drift = (hold: number) => Math.max(...Array.from({ length: 12 }, (_, i) => { const sway = swayAt(5, 0, hold + i * 90); return Math.hypot(sway.x, sway.y); }));
    expect(drift(6_000)).toBeGreaterThan(drift(200));
    const arrows = Array.from({ length: ARCHERY_TOTAL }, () => ({ x: 0, y: 0, hold: 900 }));
    expect(judgeArchery(arrows, 5)).toMatchObject({ complete: true });
    expect(judgeArchery(arrows.slice(0, 7), 5).complete).toBe(false);
  });
  it('replays the same changing wind at release, including across a saved round', () => {
    const seed = 5;
    for (const [round, base] of archeryWinds(seed).entries()) {
      const index = round * ARCHERY.arrows;
      const samples = Array.from({ length: 141 }, (_, i) => archeryWindAt(seed, index, i * 100));
      expect(new Set(samples).size).toBeGreaterThan(1);
      expect(samples.every(value => Number.isInteger(value) && Math.abs(value - base) <= 5 && Math.sign(value) === Math.sign(base))).toBe(true);
      expect(archeryWindAt(seed, index + 2, 1_000)).toBe(samples[10]);
    }
    const inputs = Array.from({ length: ARCHERY_TOTAL }, (_, i) => ({ x: 0, y: 0, hold: 800, elapsedMs: (i + 1) * 3_000 }));
    const result = judgeArchery(inputs, seed);
    expect(result.playedMs).toBe(45_000);
    expect(judgeArchery(inputs.slice(0, 4), seed).arrows).toEqual(result.arrows.slice(0, 4));
    inputs.forEach((input, index) => {
      const wind = archeryWindAt(seed, index, input.elapsedMs);
      expect(result.arrows[index]!.x).toBe(Math.round(swayAt(seed, index, input.hold).x + wind / 10 * ARCHERY.windMm));
    });
  });
  it('requires increasing release times on new records and preserves them through cleaning', () => {
    const arrow = { x: 0, y: 0, hold: 800 }, first = { ...arrow, elapsedMs: 1_000 };
    expect(cleanArchery([first])).toEqual([first]);
    expect(typeof cleanArchery([arrow])).toBe('string');
    for (const elapsedMs of [0, 1_000, 1_500.5, ARCHERY.maxElapsedMs + 1, NaN]) {
      expect(typeof cleanArchery([first, { ...arrow, elapsedMs }])).toBe('string');
    }
  });
  it('counts X10s as tens and judges the ring on the unrounded radius', () => {
    const seed = 19;
    const atPoint = (x: number, y: number, index: number) => {
      const shot = { x: 0, y: 0, hold: 900, elapsedMs: 2_500 * (index + 1) };
      const drift = shootArrow(shot, index, seed);
      return { ...shot, x: x - drift.x, y: y - drift.y };
    };
    expect(shootArrow(atPoint(30, 5, 0), 0, seed)).toMatchObject({ x10: true, points: 10 });
    expect(shootArrow(atPoint(30, 6, 0), 0, seed)).toMatchObject({ x10: false, points: 10 });
    expect(shootArrow(atPoint(61, 1, 0), 0, seed)).toMatchObject({ gap: 61, points: 9 });
    const arrows = Array.from({ length: ARCHERY_TOTAL }, (_, i) => atPoint(i < 5 ? 0 : 61, 0, i));
    const result = judgeArchery(arrows, seed);
    expect(result).toMatchObject({ points: 150, tens: 15, x10: 5 });
    expect(judgeOlympic('archery', arrows, seed)).toMatchObject({
      detail: { sport: 'archery', points: 150, tens: 15, x10: 5 },
      rank: { score: 150, tie: archeryTie(15, 5, result.average) },
    });
    expect(archeryTie(10, 0, 1_000)).toBeGreaterThan(archeryTie(9, 9, 0));
    expect(archeryTie(10, 2, 1_000)).toBeGreaterThan(archeryTie(10, 1, 0));
    expect(archeryTie(10, 2, 20)).toBeGreaterThan(archeryTie(10, 2, 21));
  });
  it('hits a doll only while it stands, and its vital spots for two', () => {
    const range = openRange(21), inputs: GunInput[] = [];
    for (let t = SHOOTING.firstMs; inputs.length < BOOTH.bullets && t < 60_000; t += 60) {
      const doll = range.dolls(t).find(view => view.standing);
      if (!doll || (inputs.length && t - inputs[inputs.length - 1]!.t < SHOOTING.reloadMs)) continue;
      const hole = BOOTH.holes[doll.hole]!, shelf = BOOTH.shelves[hole.shelf]!;
      let spot: { x: number; y: number } | null = null;
      for (let y = shelf.y - shelf.doll; y < shelf.y && !spot; y += 2) if (zoneOf(doll.hole, hole.x, y) === 'head') spot = { x: hole.x, y: y + 4 };
      const input = { ...spot!, t };
      inputs.push(input);
      expect(range.shoot(input).points).toBe(SHOOTING.points.head);
    }
    expect(judgeShooting(inputs, 21)).toMatchObject({ complete: true, points: 20, vital: 10 });
    expect(judgeShooting([{ x: 2, y: 2, t: 4_000 }], 21)).toMatchObject({ points: 0, complete: false });
  });
  it('plays three holes, each with a tee on the fairway and a cup on the green', () => {
    for (const hole of COURSE) { expect(lieAt(hole, hole.tee)).toBe('fairway'); expect(lieAt(hole, hole.cup)).toBe('green'); }
    // Aiming at the cup every time gets round, within the most strokes of each hole.
    const game = startGolf(8), inputs: GolfInput[] = [];
    while (!game.over) {
      const cup = game.course[game.hole]!.cup, dx = cup.x - game.ball.x, dy = cup.y - game.ball.y, far = Math.hypot(dx, dy);
      const club = game.lie === 'green' ? 'putter' : far <= 135 ? 'iron' : far <= 190 ? 'wood' : 'driver';
      const input = golfInput(dx, dy, 100 * far / reachOf(game.lie, 100, club), club);
      inputs.push(input); game.hit(input);
    }
    const judged = judgeGolf(inputs, 8);
    expect(judged).toMatchObject({ complete: true, used: inputs.length });
    expect(judged.holes).toHaveLength(3);
    expect(judged.holes).toEqual(game.scores);
    expect(judged.strokes).toBeLessThan(GREENWAY.holes * GOLF.maxStrokes);
    expect(judged.holes.every(hole => hole.strokes >= 1 && hole.strokes <= GOLF.maxStrokes)).toBe(true);
  });
  it('runs on taps, warns once before the gun and then disqualifies', () => {
    const run = (every: number, seed = 4, round = 0) => Array.from({ length: Math.ceil(20_000 / every) }, (_, i) => gunAt(seed, round) + 120 + i * every).slice(0, SPRINT.maxTaps);
    const quick = judgeSprint([run(90)], 4), slow = judgeSprint([run(180)], 4);
    expect(quick.status).toBe('finish'); expect(slow.status).toBe('finish');
    expect(quick.cs!).toBeLessThan(slow.cs!);
    const early = [SPRINT.settleMs + 50];
    expect(judgeSprint([early, run(90, 4, 1)], 4)).toMatchObject({ status: 'finish', warnings: 1 });
    expect(judgeSprint([early, early], 4)).toMatchObject({ status: 'out', cs: null });
    const still = startRun(); still.advance(3_000);
    expect(still.x).toBe(0);
  });
});

describe('words and the preview', () => {
  it('says every kind of record', () => {
    expect(recordText({ sport: 'golf', strokes: 12, holes: [3, 4, 5] })).toBe('12타');
    expect(recordText({ sport: 'sprint', status: 'finish', cs: 1084, warnings: 0, metres: 100 })).toBe('10.84초');
    expect(resultText({ sport: 'sprint', status: 'out', cs: null, warnings: 2, metres: 0 }).title).toBe('실격했어요');
  });
  it('opens the next session on the home card without a new read', () => {
    const summary = previewOlympicsSummary(), name = (id: string) => id;
    expect(olympicsCard(summaryAt(summary, summary.serverNow)!, summary.serverNow, name)).toMatchObject({ sub: '낮 12시까지 5종목', action: '참가하기' });
    const noon = at('2027-01-06T12:00:01');
    expect(olympicsCard(summaryAt(summary, noon)!, noon, name)).toMatchObject({ sub: '22시까지 8종목' });
    const evening = at('2027-01-06T22:00:01');
    expect(olympicsCard(summaryAt(summary, evening)!, evening, name)).toMatchObject({ title: '오늘 시상이 끝났어요', to: '/olympics/day/2027-01-06' });
    expect(summaryAt(summary, OLYMPIC_END + 25 * 3_600_000)).toBeNull();
  });
  it('reads addresses, and an unknown one as the main screen', () => {
    expect(olympicsPage('/olympics')).toEqual({ page: 'main' });
    expect(olympicsPage('/olympics/archery')).toEqual({ page: 'sport', sport: 'archery' });
    expect(olympicsPage('/olympics/day/2027-01-06/golf')).toEqual({ page: 'day', date: '2027-01-06', sport: 'golf' });
    expect(olympicsPage('/olympics/day/2027-02-06')).toEqual({ page: 'main' });
    expect(olympicsPage('/olympics/medals/days')).toEqual({ page: 'medals', days: true });
    expect(['/olympics', '/olympics/golf', '/olympics/day/2027-01-06', '/olympics/day/2027-01-06/golf'].map(olympicsDepth)).toEqual([1, 2, 3, 4]);
  });
  it('plays one official game in the preview and hides friends\' records until 22:00', async () => {
    const event = createOlympicsPreview('me');
    const before = await event.state();
    expect(before).toMatchObject({ phase: 'play', half: 'am', day: 3, left: 5, finals: null });
    expect(before.settled).toEqual(['2027-01-04', '2027-01-05']);
    for (const row of before.daily) expect(row.points).toBeLessThanOrEqual(OLYMPIC_DAY_MAX);
    const input = { sport: 'archery' as const, requestId: 'request-0001', expectedUserId: 'me', expectedEngine: OLYMPICS.engine, date: before.date!, half: before.half! };
    const { attempt } = await event.start(input);
    expect((await event.start(input)).attempt.id).toBe(attempt.id);
    await expect(event.start({ ...input, requestId: 'request-0002' })).rejects.toMatchObject({ code: 'GAME_USED' });
    const inputs = Array.from({ length: ARCHERY_TOTAL }, (_, i) => ({ x: 0, y: 0, hold: 700, elapsedMs: (i + 1) * 2_200 }));
    const done = await event.finish(attempt.id, inputs);
    expect(done.attempt.detail).toEqual((judgeOlympic('archery', inputs, olympicSeed('archery', attempt.date, attempt.half, attempt.id)) as { detail: unknown }).detail);
    expect(done.state.left).toBe(4);
    await expect(event.day(before.date!)).rejects.toMatchObject({ code: 'NOT_SETTLED' });
    event.setScene('ended');
    const ended = await event.state();
    expect(ended.finals!.map(row => row.place)[0]).toBe(1);
    expect(ended.champions.length).toBeGreaterThan(0);
    expect((await event.day('2027-01-10')).sports.map(entry => entry.sport)).toEqual([...OLYMPIC_SPORTS]);
  });
});
