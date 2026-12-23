import { readFile } from 'node:fs/promises';
import { createLocalD1 } from '../scripts/local-d1.mjs';
import type { EscapeRun, EscapeState } from '../shared/escape';
import { playEscape } from '../worker/escape';

/** An arcade with a real D1 database, and players of one episode who send actions straight to the game. */
export function arcade(episode: string) {
  let db: D1Database;
  const worker = createLocalD1();
  return {
    async open() {
      db = await worker.getD1Database('DB') as unknown as D1Database;
      await db.prepare('CREATE TABLE game_switches (game_id TEXT PRIMARY KEY, enabled INTEGER)').run();
      const sql = await readFile(new URL('../migrations/0061_escape.sql', import.meta.url), 'utf8') + await readFile(new URL('../migrations/0062_escape_episodes.sql', import.meta.url), 'utf8');
      for (const statement of sql.split(';')) if (statement.trim()) await db.prepare(statement).run();
    },
    close: () => worker.dispose(),
    player(owner: string) {
      let time = 1_000_000, run: EscapeRun | null = null;
      const who = { audience: 'arcade' as const, owner, displayName: '손님', admin: false };
      const send = async (input: Record<string, unknown>) => {
        const result = await playEscape(db, who, { id: run?.id ?? null, revision: run?.revision ?? 0, ...input }, time, episode) as EscapeState;
        run = result.run;
        return result;
      };
      return {
        send, read: () => playEscape(db, who, null, time, episode) as Promise<EscapeState>, wait: (ms: number) => { time += ms; },
        run: () => run!, learn: async (ids: string) => { for (const id of ids) await send({ type: 'operate', station: id, moves: [] }); },
        show: (who: string, item: string) => send({ type: 'show', who, item }),
      };
    },
  };
}
