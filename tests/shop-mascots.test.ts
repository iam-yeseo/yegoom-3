import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { previewGame } from '../src/sample';
import { ART_KEYS } from '../shared/characters';
import { isShopMascot, resolveShopMascot, SHOP_MASCOTS } from '../shared/shop-mascots';

describe('shop mascot selection', () => {
  it('accepts the five shop choices and gives an explicit choice precedence over the avatar', () => {
    expect(SHOP_MASCOTS).toEqual(['bear', 'rabbit', 'fox', 'cat', 'puppy']);
    for (const choice of SHOP_MASCOTS) {
      expect(isShopMascot(choice)).toBe(true);
      expect(resolveShopMascot(choice, 'bunny')).toBe(choice);
    }
    for (const invalid of [undefined, null, 'bunny', 'CAT', 'cat ', 0, ['cat'], {}]) {
      expect(isShopMascot(invalid)).toBe(false);
    }
  });

  it('carries over only matching legacy avatars and defaults to the bear for an unset choice', () => {
    expect(resolveShopMascot(undefined, 'bunny')).toBe('rabbit');
    expect(resolveShopMascot(null, 'cat')).toBe('cat');
    for (const avatar of [...ART_KEYS.filter(key => key !== 'bunny' && key !== 'cat'), null]) {
      expect(resolveShopMascot(undefined, avatar)).toBe('bear');
    }
  });

  it('shows the prediction author’s choice to a preview player with another mascot', () => {
    const mascots = { min: 'puppy', siwon: 'fox', yeseo: 'rabbit' } as const;
    expect(previewGame('wake', undefined, mascots).authorMascot).toBe('puppy');
    expect(previewGame('offwork', undefined, mascots).authorMascot).toBe('fox');
    expect(previewGame('luck', undefined, mascots).authorMascot).toBe('rabbit');
    expect(previewGame('offwork', undefined, { yeseo: 'fox' }).authorMascot).toBe('cat');
  });

  it('migrates existing accounts and stores the five choices independently of their avatars', () => {
    const db = new DatabaseSync(':memory:');
    try {
      db.exec("CREATE TABLE users (id INTEGER PRIMARY KEY, character TEXT); INSERT INTO users VALUES (1, 'bunny'), (2, 'cat')");
      db.exec(readFileSync(new URL('../migrations/0044_shop_mascot.sql', import.meta.url), 'utf8'));
      const read = db.prepare('SELECT character, shop_mascot FROM users WHERE id = ?');
      const save = db.prepare('UPDATE users SET shop_mascot = ? WHERE id = ?');
      expect(read.get(1)).toMatchObject({ character: 'bunny', shop_mascot: null });
      for (const choice of SHOP_MASCOTS) {
        save.run(choice, 1);
        expect(read.get(1)).toMatchObject({ character: 'bunny', shop_mascot: choice });
      }
      expect(() => save.run('manta', 1)).toThrow();
      expect(read.get(1)).toMatchObject({ character: 'bunny', shop_mascot: 'puppy' });
      expect(read.get(2)).toMatchObject({ character: 'cat', shop_mascot: null });
    } finally {
      db.close();
    }
  });
});
