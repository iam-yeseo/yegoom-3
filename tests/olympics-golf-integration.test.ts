import { expect, it } from 'vitest';
import { createLocalD1 } from '../scripts/local-d1.mjs';
import { type GolfInput, startGolf } from '../shared/olympics/golf';
import { olympicSeed } from '../shared/olympics/judge';
import { OLYMPICS } from '../shared/olympics/rules';
import { finishOlympicGame, getOlympicsState, saveOlympicGame, startOlympicGame } from '../worker/olympics';
import { seedPushDatabase } from './push-database';

// A recorded first morning round. All four clubs are used on holes 1, 14 and 6.
const shots: GolfInput[] = [
  { dx: 109, dy: -994, power: 89, club: 'iron' },
  { dx: -50, dy: 999, power: 15, club: 'putter' },
  { dx: 349, dy: -937, power: 84, club: 'driver' },
  { dx: -577, dy: -817, power: 81, club: 'wood' },
  { dx: -851, dy: 526, power: 5, club: 'putter' },
  { dx: -187, dy: -982, power: 98, club: 'driver' },
  { dx: 448, dy: -894, power: 81, club: 'driver' },
  { dx: 21, dy: -1000, power: 54, club: 'iron' },
  { dx: 215, dy: 977, power: 18, club: 'putter' },
  { dx: 885, dy: -466, power: 3, club: 'putter' },
];

it('restores club choices from D1 and scores the morning course even when finished after noon', async () => {
  const server = createLocalD1();
  try {
    const db = await server.getD1Database('DB') as unknown as D1Database;
    await seedPushDatabase(db);
    const player = { id: 'min', role: 'player' } as const;
    const noon = Date.parse('2027-01-01T12:00:00+09:00');
    const { attempt } = await startOlympicGame(db, player, {
      sport: 'golf', requestId: 'golf-morning-0001', expectedUserId: player.id, expectedEngine: OLYMPICS.engine,
    }, noon - 60_000);
    const attemptId = attempt.id;
    const save = (inputs: unknown[]) => saveOlympicGame(db, player, { attemptId, inputs }, noon - 30_000);
    await expect(save([{ ...shots[0], club: undefined }])).rejects.toMatchObject({ code: 'INVALID_GAME' });
    await save(shots.slice(0, 3));
    await expect(save([{ ...shots[0], club: 'wood' }, ...shots.slice(1, 4)])).rejects.toMatchObject({ code: 'GAME_CONFLICT' });
    const saved = (await getOlympicsState(db, player, noon - 10_000)).mine.find(row => row.id === attemptId)!;
    expect(saved.inputs).toEqual(shots.slice(0, 3));
    const game = startGolf(olympicSeed('golf', saved.date, saved.half, saved.id));
    for (const input of saved.inputs as GolfInput[]) game.hit(input);
    expect(game.course[game.hole]!.id).toBe(14);
    expect(game.strokes).toBe(1);
    const finish = (inputs: GolfInput[]) => finishOlympicGame(db, player, { attemptId, inputs }, noon + 30_000);
    await expect(finish(shots.slice(0, -1))).rejects.toMatchObject({ code: 'NOT_FINISHED' });
    const result = await finish(shots);
    expect(result.attempt).toMatchObject({ half: 'am', finished: true, detail: { sport: 'golf', strokes: 10, holes: [2, 3, 5] } });
    expect((await finish(shots)).replayed).toBe(true);
  } finally {
    await server.dispose();
  }
});
