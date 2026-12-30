import type { Look } from '../../shared/room-looks';
import { isLoaded, spriteSrc } from './art';
import { ids, isRound, isSingle, seats, type Layout, type SeatId } from './layout';
import { heads, people, seatFronts, wears, type Box } from './sprites';

// Whoever it is, they are drawn as one picture or as two on top of each other: the clothes with
// the arms and legs, and over them the head. Between the two goes what the seat has in front of
// whoever sits there. This is the one place that knows which files those are.

export type Heading = 'e' | 'se' | 's' | 'sw' | 'w' | 'nw' | 'n' | 'ne';
export const headings: Heading[] = ['e', 'se', 's', 'sw', 'w', 'nw', 'n', 'ne'];
export type Person = Pick<Look, 'who' | 'parts'>;

/** A strip with every pose in the same direction, or with `poses: null` a still piece of a seat. */
export interface Layer { key: 'body' | 'front' | 'head' | 'back'; name: string; box: Box; poses: readonly string[] | null }
export interface Place { id: SeatId; turn: number; slot: number }

type Sheets = Record<string, Record<string, { box: Box; poses: readonly string[] }>>;
const strip = (key: Layer['key'], from: Sheets, prefix: string, name: string, sheet: string): Layer =>
  ({ key, name: `${prefix}${name}-${sheet}`, ...from[name]![sheet]! });
const headOf = ({ who, parts }: Person) => parts ? `${parts.hair}-${parts.acc}` : who;

/** On their feet. The boxes are measured from the point between the feet. */
export function standing(person: Person, heading: Heading): Layer[] {
  const { who, parts } = person;
  return parts ? [strip('body', wears, 'wear-', parts.wear, heading), strip('head', heads, 'head-', headOf(person), heading)]
    : [strip('body', people, '', who, heading)];
}

const fronts: Record<string, { box: Box; hip: readonly [number, number] }> = seatFronts;
/** On a seat. The boxes are measured from the middle of it. */
export function seated(person: Person, { id, turn, slot }: Place): Layer[] {
  const { who, parts } = person, round = isRound(id);
  // The first seats have pictures of their own of each ready-made character, cut out around the seat.
  if (!parts && (round || id === 'sofa' || id === 'pudding')) return [strip('body', people, '', who, round ? 'stool00' : `sofa${turn}${slot}`)];
  // Both round seats have the same shape, and so do both pink and yellow sofas but for their colour.
  const front = round ? 'stool-0.over0' : `${id}-${turn}.over${isSingle(id) ? 0 : slot}`, { hip } = fronts[front]!, sheet = `sit${round ? 's' : turn}`;
  const sat = (layer: Layer): Layer => {
    const [left, top, width, height] = layer.box;
    return { ...layer, box: [left + hip[0], top + hip[1], width, height] };
  };
  const of = (key: Layer['key'], name: string): Layer[] => fronts[name]?.box[2] ? [{ key, name, box: fronts[name].box, poses: null }] : [];
  return [
    sat(strip('body', wears, 'wear-', parts?.wear ?? who, sheet)), ...of('front', front),
    sat(strip('head', heads, 'head-', headOf(person), sheet)), ...(parts ? [] : of('back', `${front}-${who}`)),
  ];
}
// The middle of the hand that is up in the first picture of a wave. Whoever has clothes of their own holds it out further.
type Raised = Record<'stand' | 'round' | 0 | 1 | 2 | 3, readonly [number, number]>;
const raised: Record<'ready' | 'parts', Raised> = {
  ready: { stand: [-114, -127], round: [-153, -196], 0: [-100, -112], 1: [-108, -238], 2: [100, -243], 3: [106, -117] },
  parts: { stand: [-150, -148], round: [-156, -161], 0: [-106, -72], 1: [-111, -198], 2: [105, -203], 3: [110, -75] },
};
/** Where that is, measured like the layers: from between the feet, or from the middle of the seat. */
export function handOf({ parts }: Person, place?: Place): readonly [number, number] {
  const hands = raised[parts ? 'parts' : 'ready'];
  if (!place) return hands.stand;
  if (isRound(place.id)) return hands.round;
  const [x, y] = hands[place.turn as 0], { hip } = fronts[`${place.id}-${place.turn}.over${isSingle(place.id) ? 0 : place.slot}`]!;
  return [x + hip[0], y + hip[1]];
}
/** The shade under whoever sits there. The two sofas share theirs. */
export const seatShade = ({ id, turn, slot }: Place) =>
  `girl-${isRound(id) ? 'stool00' : `${id === 'pudding' ? 'sofa' : id}${turn}${isSingle(id) ? 0 : slot}`}.shadow`;

/** The smallest box around all of them. */
export function around(layers: readonly Layer[]): Box {
  const left = Math.min(...layers.map(({ box }) => box[0])), top = Math.min(...layers.map(({ box }) => box[1]));
  return [left, top, Math.max(...layers.map(({ box }) => box[0] + box[2])) - left, Math.max(...layers.map(({ box }) => box[1] + box[3])) - top];
}
export const isHere = (layers: readonly Layer[]) => layers.every(({ name }) => isLoaded(spriteSrc(name)));

/** What the character needs before the room is shown: how they stand there, or sit. */
export function posed({ look, girl, ...layout }: Layout): string[] {
  const names = standing(look, 's').map(({ name }) => name), { seat } = girl;
  if (seat && seats.includes(seat.id)) {
    const place = { ...seat, turn: (layout as Omit<Layout, 'look' | 'girl'>)[seat.id].turn };
    names.push(...seated(look, place).map(({ name }) => name), seatShade(place));
  }
  return names;
}
/** Every direction they may walk in, and how they sit wherever there is a seat in the room. Not one of
 * the other sixty-three characters. */
export function everyPose(layout: Layout): string[] {
  const { look } = layout, places = ids.filter((id): id is SeatId => (seats as readonly string[]).includes(id) && !layout[id].stored)
    .flatMap(id => (isSingle(id) ? [0] : [0, 1]).map(slot => ({ id, turn: layout[id].turn, slot })));
  return [...new Set([
    ...headings.flatMap(heading => standing(look, heading)), ...places.flatMap(place => seated(look, place)),
  ].map(({ name }) => name).concat(places.map(seatShade)))];
}
