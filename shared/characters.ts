/** The database checks the same names (migrations/0064): a new one needs a migration too. */
export const ART_KEYS = ['axolotl', 'drop', 'cat', 'bunny', 'bread', 'manta', 'moon', 'monkey',
  'sheep', 'frog', 'hedgehog', 'chick'] as const;
export type ArtKey = typeof ART_KEYS[number];

export function isArtKey(value: unknown): value is ArtKey {
  return typeof value === 'string' && (ART_KEYS as readonly string[]).includes(value);
}

export function defaultCharacter(username: string): ArtKey {
  if (username === 'min') return 'axolotl';
  if (username === 'siwon') return 'cat';
  if (username === 'yeseo') return 'bunny';
  if (username === 'soeun') return 'sheep';
  return 'monkey';
}
