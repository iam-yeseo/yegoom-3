import { readFile, readdir } from 'node:fs/promises';

export async function seedPushDatabase(db: D1Database) {
  const players = ['min', 'siwon', 'yeseo'];
  const dir = new URL('../migrations/', import.meta.url);
  for (const file of (await readdir(dir)).filter(name => name.endsWith('.sql')).sort()) {
    const statements: D1PreparedStatement[] = [];
    let sql = '';
    for (const source of (await readFile(new URL(file, dir), 'utf8')).split('\n')) {
      const line = source.trim();
      if (!line || line.startsWith('--')) continue;
      sql += line + '\n';
      if (line.endsWith(';') && (!/^CREATE TRIGGER\b/i.test(sql) || /\bEND;$/i.test(line))) {
        statements.push(db.prepare(sql));
        sql = '';
      }
    }
    if (sql) throw new Error('Incomplete migration ' + file);
    await db.batch(statements);
  }
  await db.batch([...players, 'admin'].map(id =>
    db.prepare("INSERT INTO users (id, username, display_name, password_hash, role) VALUES (?, ?, ?, 'x', ?)")
      .bind(id, id, id, id === 'admin' ? 'admin' : 'player')));
}
