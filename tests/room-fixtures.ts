// What a player has to have before it can be on show in their room.

/** Dolls out of the claw machine, one for each number. */
export async function catchDolls(db: D1Database, userId: string, ...types: number[]) {
  await db.batch(types.map((type, i) => db.prepare(`INSERT INTO claw_plays
      (id, user_id, request_id, generation, version, claw_x, caught, score, gold, clear_bonus, result_json, created_at)
    VALUES (?1, ?2, ?1, 1, ?3, 0, 1, 1, 10, 0, ?4, '2026-12-01T00:00:00.000Z')`)
    .bind(crypto.randomUUID(), userId, -1 - i - Math.floor(Math.random() * 1e9), JSON.stringify({ prizes: [{ type }] }))));
}
let number = 1000;
/** A drawing of theirs in Catchmind: finished, unless it is said otherwise. */
export async function draw(db: D1Database, userId: string, id: string, { status = 'ended', image = 'data:image/png;base64,iVBORw0KGgo=' } = {}) {
  number++;
  await db.prepare(`INSERT INTO catchmind_rounds (id, number, drawer_id, word, normalized_word, word_history, status, image, end_reason, round_date, published_at, ended_at, created_at)
    VALUES (?1, ?2, ?3, '우산', '우산', '[]', ?4, ?5, ?6, '2026-12-01', ?7, ?8, '2026-12-01T00:00:00.000Z')`)
    .bind(id, number, userId, status, image, status === 'ended' ? 'misses' : null, status === 'draft' ? null : '2026-12-01T01:00:00.000Z',
      status === 'ended' ? '2026-12-01T02:00:00.000Z' : null).run();
}
