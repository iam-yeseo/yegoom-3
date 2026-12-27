import { people, sprites, type Box } from './sprites';
import { tile, type Id, type Pose } from './layout';

// Clay renders on the 1254px board (scripts/myroom-art). The plain file is
// sharp enough for a phone at 100%; `@2x` takes over once the room is enlarged.
export type SpriteName = keyof typeof sprites;
export type SheetName = keyof typeof people;
export type { Box };

export const asset = (file: string) => `/myroom/${file}`;
export const spriteSrc = (name: string, sharp = false) => asset(`${name}${sharp ? '@2x' : ''}.webp`);
export const boxOf = (name: SpriteName): Box => sprites[name];

/** How many quarter turns are drawn. A round stool looks the same from every side. */
const drawn: Record<Exclude<Id, 'girl'>, 1 | 2 | 4> = {
  sofa: 4, shelf: 4, desk: 4, trophy: 4, computer: 4, books: 4, table: 2, plant: 2, rug: 2, cake: 2, mug: 2,
  window: 2, drawing: 2, stocks: 2, door: 2, stool: 1, pencils: 1,
};
/** The picture frame has an empty copy for the player's own drawing, the cabinet one without dolls. */
export interface Looks { framed?: boolean; emptyShelf?: boolean }

export function art(id: Exclude<Id, 'girl'>, turn = 0, { framed, emptyShelf }: Looks = {}): SpriteName {
  const view = turn % drawn[id];
  if (id === 'drawing' && framed) return `frame-${view}` as SpriteName;
  if (id === 'shelf' && emptyShelf && view < 2) return `shelf-empty-${view}` as SpriteName;
  return `${id}-${view}` as SpriteName;
}

// Furniture standing against a wall also casts its shadow up that wall. Each
// entry is one render: which way the piece faces, how far it stands from the
// wall, and how near the corner of the room it has to be.
const againstWall: { id: Id; turn: number; wall: 'left' | 'right'; gap: number; along?: number; name: SpriteName }[] = [
  { id: 'shelf', turn: 0, wall: 'left', gap: .514, along: 2.051, name: 'shelf-0.corner.shadow' },
  { id: 'shelf', turn: 0, wall: 'left', gap: .514, name: 'shelf-0.wall.shadow' },
  { id: 'shelf', turn: 1, wall: 'right', gap: .514, name: 'shelf-1.wall.shadow' },
  { id: 'sofa', turn: 0, wall: 'left', gap: .756, name: 'sofa-0.wall.shadow' },
  { id: 'sofa', turn: 1, wall: 'right', gap: .756, name: 'sofa-1.wall.shadow' },
  { id: 'desk', turn: 0, wall: 'right', gap: .701, name: 'desk-0.wall.shadow' },
  { id: 'desk', turn: 3, wall: 'left', gap: .701, name: 'desk-3.wall.shadow' },
];
export type ShadowArea = 'floor' | 'left' | 'right' | 'room';

export function shadow(id: Exclude<Id, 'girl'>, pose: Pose): { name: SpriteName; area: ShadowArea } {
  const { u, v } = tile(pose), turn = pose.turn % drawn[id];
  const match = againstWall.find(row => row.id === id && row.turn === turn
    && Math.abs((row.wall === 'left' ? u : v) - row.gap) < .13
    && (row.along === undefined || Math.abs((row.wall === 'left' ? v : u) - row.along) < .2));
  if (match) return { name: match.name, area: match.along === undefined ? match.wall : 'room' };
  return { name: `${id}-${turn}.shadow` as SpriteName, area: 'floor' };
}

// ---------- 불러오기 ----------
// Kept by reference, so that a turned piece is drawn in the very same frame.
const loaded = new Map<string, HTMLImageElement>();
export const isLoaded = (src: string) => loaded.has(src);

/** Resolves once the picture can be drawn without a gap, rejects when it cannot be fetched. */
export function load(src: string): Promise<void> {
  if (loaded.has(src)) return Promise.resolve();
  const image = new Image();
  image.src = src;
  return image.decode().then(() => { loaded.set(src, image); });
}
/** The same in the background, a few at a time and without minding what fails. */
export async function loadQuietly(names: Iterable<string>, live: () => boolean) {
  const queue = [...new Set(names)].filter(name => !loaded.has(spriteSrc(name)));
  const next = async () => {
    for (let name = queue.shift(); name && live(); name = queue.shift()) await load(spriteSrc(name)).catch(() => {});
  };
  await Promise.all([next(), next(), next()]);
}
export const everyTurn = (Object.keys(drawn) as Exclude<Id, 'girl'>[]).flatMap(id =>
  Array.from({ length: drawn[id] }, (_, turn) => [art(id, turn), `${id}-${turn}.shadow`]).flat());
export const everyPose = Object.keys(people).map(name => 'girl-' + name);
