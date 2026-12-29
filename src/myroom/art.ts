import { sprites, type Box } from './sprites';
import { distance, ids, piece, position, tile, type Id, type Layout, type Pose } from './layout';

// Clay renders on the 1254px board (scripts/myroom-art). The plain file is
// sharp enough for a phone at 100%; `@2x` takes over once the room is enlarged.
export type SpriteName = keyof typeof sprites;
export type { Box };

export const asset = (file: string) => `/myroom/${file}`;
export const spriteSrc = (name: string, sharp = false) => asset(`${name}${sharp ? '@2x' : ''}.webp`);
export const boxOf = (name: SpriteName): Box => sprites[name];
/** The floor and the walls are two pictures, drawn for each size of the room. */
export const floorOf = ({ look, size }: Layout) => `floor-${look.floor}-${size}` as SpriteName;
export const wallsOf = ({ look, size }: Layout) => `walls-${look.paper}-${size}` as SpriteName;

/** How many quarter turns are drawn. A round stool looks the same from every side. */
const drawn: Record<Exclude<Id, 'girl'>, 1 | 2 | 4> = {
  sofa: 4, shelf: 4, desk: 4, trophy: 4, computer: 4, books: 4, table: 2, plant: 2, rug: 2, cake: 2, mug: 2,
  window: 2, drawing: 2, stocks: 2, door: 2, stool: 1, pencils: 1,
  pudding: 4, bed: 4, nap: 4, closet: 4, fridge: 4, books2: 4, macaron: 1, lamp: 1, cloudpot: 2, marsh: 1, butter: 2, daisy: 1,
  jam: 1, fishbowl: 1, radio: 4, clock: 2, mirror: 2, garland: 2,
  cherrychair: 4, cafetable: 1, showcase: 4, cherrytart: 4, tulip: 4, menuboard: 2,
  navysofa: 4, writingdesk: 4, starmap: 2, moonlamp: 2, inkbottle: 4, moonrug: 4,
  rattanbench: 4, plantstand: 4, lemontree: 4, mister: 4, ivy: 2, leafrug: 4,
  dome: 1,
};
/** The picture frame has an empty copy that the player's own drawing is laid into. */
export interface Looks { framed?: boolean }

export function art(id: Exclude<Id, 'girl'>, turn = 0, { framed }: Looks = {}): SpriteName {
  const view = turn % drawn[id];
  if (id === 'drawing' && framed) return `frame-${view}` as SpriteName;
  return `${id}-${view}` as SpriteName;
}
/** Whether turning it has changed nothing that can be seen: it is round, stays where it is and carries nothing. */
export const looksTheSame = (before: Layout, after: Layout, id: Exclude<Id, 'girl'>) => {
  const [length, depth] = piece(id).size;
  return art(id, before[id].turn) === art(id, after[id].turn) && length === depth
    && distance(position(before, id), position(after, id)) < .01 && ids.every(key => key === id || before[key] === after[key]);
};
/** In the room the cabinet is drawn empty wherever its front can be seen, and the player's
 * own dolls are put into it (`Dolls` in Scene.tsx). Of the glass case it is only the foot: the
 * doll stands on that, and `glass` goes over both. */
export const inRoom = (id: Exclude<Id, 'girl'>, turn: number, looks: Looks): SpriteName =>
  id === 'shelf' && turn < 2 ? `shelf-empty-${turn}` as SpriteName : id === 'dome' ? 'dome-base-0' : art(id, turn, looks);
export const glass = 'dome-glass-0' satisfies SpriteName;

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
  { id: 'pudding', turn: 0, wall: 'left', gap: .756, name: 'sofa-0.wall.shadow' },
  { id: 'pudding', turn: 1, wall: 'right', gap: .756, name: 'sofa-1.wall.shadow' },
  { id: 'bed', turn: 0, wall: 'left', gap: 1.6, name: 'bed-0.wall.shadow' },
  { id: 'bed', turn: 1, wall: 'right', gap: 1.6, name: 'bed-1.wall.shadow' },
  { id: 'closet', turn: 0, wall: 'left', gap: .55, name: 'closet-0.wall.shadow' },
  { id: 'closet', turn: 1, wall: 'right', gap: .55, name: 'closet-1.wall.shadow' },
  { id: 'fridge', turn: 0, wall: 'left', gap: .57, name: 'fridge-0.wall.shadow' },
  { id: 'fridge', turn: 1, wall: 'right', gap: .57, name: 'fridge-1.wall.shadow' },
  { id: 'books2', turn: 0, wall: 'left', gap: .48, name: 'books2-0.wall.shadow' },
  { id: 'books2', turn: 1, wall: 'right', gap: .48, name: 'books2-1.wall.shadow' },
  { id: 'nap', turn: 0, wall: 'right', gap: .63, name: 'nap-0.wall.shadow' },
  { id: 'nap', turn: 1, wall: 'left', gap: .63, name: 'nap-1.wall.shadow' },
  { id: 'nap', turn: 2, wall: 'right', gap: .63, name: 'nap-2.wall.shadow' },
  { id: 'nap', turn: 3, wall: 'left', gap: .63, name: 'nap-3.wall.shadow' },
  { id: 'cherrychair', turn: 0, wall: 'left', gap: .53, name: 'cherrychair-0.wall.shadow' },
  { id: 'cherrychair', turn: 1, wall: 'right', gap: .53, name: 'cherrychair-1.wall.shadow' },
  { id: 'showcase', turn: 0, wall: 'left', gap: .56, name: 'showcase-0.wall.shadow' },
  { id: 'showcase', turn: 1, wall: 'right', gap: .56, name: 'showcase-1.wall.shadow' },
  { id: 'navysofa', turn: 0, wall: 'left', gap: .71, name: 'navysofa-0.wall.shadow' },
  { id: 'navysofa', turn: 1, wall: 'right', gap: .71, name: 'navysofa-1.wall.shadow' },
  { id: 'rattanbench', turn: 0, wall: 'left', gap: .65, name: 'rattanbench-0.wall.shadow' },
  { id: 'rattanbench', turn: 1, wall: 'right', gap: .65, name: 'rattanbench-1.wall.shadow' },
  { id: 'plantstand', turn: 0, wall: 'left', gap: .61, name: 'plantstand-0.wall.shadow' },
  { id: 'plantstand', turn: 1, wall: 'right', gap: .61, name: 'plantstand-1.wall.shadow' },
  { id: 'writingdesk', turn: 0, wall: 'right', gap: .63, name: 'writingdesk-0.wall.shadow' },
  { id: 'writingdesk', turn: 3, wall: 'left', gap: .63, name: 'writingdesk-3.wall.shadow' },
];
/** The two sofas cover the same tiles at the same height, and so does what is under them. */
const cast = (id: Id) => id === 'pudding' ? 'sofa' : id;
export type ShadowArea = 'floor' | 'left' | 'right' | 'room';

export function shadow(id: Exclude<Id, 'girl'>, pose: Pose): { name: SpriteName; area: ShadowArea } {
  const { u, v } = tile(pose), turn = pose.turn % drawn[id];
  const match = againstWall.find(row => row.id === id && row.turn === turn
    && Math.abs((row.wall === 'left' ? u : v) - row.gap) < .13
    && (row.along === undefined || Math.abs((row.wall === 'left' ? v : u) - row.along) < .2));
  if (match) return { name: match.name, area: match.along === undefined ? match.wall : 'room' };
  return { name: `${cast(id)}-${turn}.shadow` as SpriteName, area: 'floor' };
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
export const everyTurn = (id: Exclude<Id, 'girl'>) =>
  [...Array.from({ length: drawn[id] }, (_, turn) => [inRoom(id, turn, {}), `${cast(id)}-${turn}.shadow`]).flat(), ...id === 'dome' ? [glass] : []];
