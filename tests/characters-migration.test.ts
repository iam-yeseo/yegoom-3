import { readFile, readdir } from 'node:fs/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createLocalD1 } from '../scripts/local-d1.mjs';
import { ART_KEYS } from '../shared/characters';

const MORE = '0064_more_characters.sql';
const instance = createLocalD1({ script: 'export default { fetch() { return new Response("ok"); } }' });
type Database = Awaited<ReturnType<typeof instance.getD1Database>>;
let db: Database;

async function apply(names: string[]) {
  for (const name of names) {
    const statements: string[] = [];
    let statement = '';
    for (const sourceLine of (await readFile(new URL(`../migrations/${name}`, import.meta.url), 'utf8')).split('\n')) {
      const line = sourceLine.trim();
      if (!line || line.startsWith('--')) continue;
      statement += `${line}\n`;
      if (line.endsWith(';') && (!/^CREATE TRIGGER\b/i.test(statement) || /\bEND;$/i.test(line))) { statements.push(statement); statement = ''; }
    }
    await db.batch(statements.map(sql => db.prepare(sql)));
  }
}
const triggers = async () => (await db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'trigger' ORDER BY name").all<{ name: string; sql: string }>()).results
  .map(row => [row.name, row.sql.replace(/\s+/g, ' ')]);
const choose = (character: string | null) => db.prepare("UPDATE users SET character = ? WHERE id = 'min'").bind(character).run();

describe('the four added characters', () => {
  let before: Awaited<ReturnType<typeof triggers>>;
  beforeAll(async () => {
    db = await instance.getD1Database('DB');
    const files = (await readdir(new URL('../migrations/', import.meta.url))).filter(name => name.endsWith('.sql')).sort();
    await apply(files.filter(name => name < MORE));
    for (const id of ['min', 'siwon']) await db.prepare("INSERT INTO users (id, username, display_name, password_hash, role) VALUES (?, ?, ?, 'x', 'player')").bind(id, id, id).run();
    await choose('moon');
    before = await triggers();
    await apply([MORE]);
  }, 60_000);
  afterAll(() => instance.dispose());

  it('keeps every earlier choice, and players who never chose', async () => {
    expect((await db.prepare('SELECT id, character FROM users ORDER BY id').all()).results).toEqual([
      { id: 'min', character: 'moon' }, { id: 'siwon', character: null },
    ]);
    expect(await triggers()).toEqual(before);
  });

  it('accepts exactly the characters the app offers', async () => {
    for (const key of ART_KEYS) await choose(key);
    await choose(null);
    await expect(choose('dog')).rejects.toThrow('CHECK');
  });

  it('still tells open games that a player changed character', async () => {
    const versions = async () => Promise.all(['catchmind_turn', 'yacht_state'].map(table => db.prepare(`SELECT version FROM ${table} WHERE id = 1`).first<number>('version')));
    const [catchmind, yacht] = await versions();
    await choose('sheep');
    expect(await versions()).toEqual([catchmind! + 1, yacht! + 1]);
  });
});
