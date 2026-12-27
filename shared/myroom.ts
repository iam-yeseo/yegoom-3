import { DOLL_TYPES } from './claw-physics';

/** 마이룸: everything that is kept of a room, for the player's other devices as well. */
export interface RoomRecord {
  /** The furniture, the look and the size. null until the player has decorated the room. */
  layout: SavedLayout | null;
  dolls: SavedDolls | null;
  /** The Catchmind round whose drawing hangs in the frame. Whose drawing it is has to be
   * checked wherever it is shown. */
  frame: string | null;
}
export type SavedLayout = Record<string, unknown> & { size: number };
export interface SavedDolls { dolls: (number | null)[]; chosen: boolean }
export interface SavedRoom {
  /** Goes up by one with every save. */
  revision: number;
  savedAt: string;
  room: RoomRecord;
}

/** The places in the doll cabinet. */
export const DOLL_PLACES = 6;
/** Far outside the largest room, in the coordinates of the artwork. */
const FAR = 9999, MOST_PIECES = 200;
const name = (value: unknown): value is string => typeof value === 'string' && /^[a-z][a-z0-9]{0,23}$/.test(value);
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const near = (value: unknown): value is number => typeof value === 'number' && Math.abs(value) <= FAR;
const count = (value: unknown, most: number): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= most;

function readPose(value: unknown) {
  if (!object(value) || !near(value.x) || !near(value.y) || !count(value.turn, 3)) return null;
  const { x, y, turn, stored, parent, slot, pivot, seat } = value;
  return {
    x, y, turn,
    ...(stored === true ? { stored } : {}),
    ...(name(parent) && count(slot, 20) ? { parent, slot } : {}),
    ...(object(pivot) && near(pivot.x) && near(pivot.y) ? { pivot: { x: pivot.x, y: pivot.y } } : {}),
    ...(object(seat) && name(seat.id) && count(seat.slot, 20) ? { seat: { id: seat.id, slot: seat.slot } } : {}),
  };
}
function readLayout(value: unknown): SavedLayout | null {
  if (!object(value) || !count(value.size, 99) || !object(value.look)) return null;
  const { who, paper, floor } = value.look, pieces = Object.entries(value).filter(([key]) => key !== 'size' && key !== 'look');
  if (![who, paper, floor].every(name) || pieces.length > MOST_PIECES) return null;
  const layout: SavedLayout = { size: value.size, look: { who, paper, floor } };
  for (const [id, saved] of pieces) {
    const pose = name(id) && readPose(saved);
    if (!pose) return null;
    layout[id] = pose;
  }
  return layout;
}
function readDolls(value: unknown): SavedDolls | null {
  if (!object(value) || !Array.isArray(value.dolls) || value.dolls.length !== DOLL_PLACES) return null;
  const dolls = value.dolls as unknown[];
  if (!dolls.every(doll => doll === null || (count(doll, DOLL_TYPES) && doll > 0))) return null;
  return { dolls: dolls as SavedDolls['dolls'], chosen: value.chosen === true };
}

/** A room with nothing in it but what a room is made of, or null when it is not one. Which piece
 * can stand where is not decided here: the app puts away what it cannot place when it opens a room. */
export function readRecord(value: unknown): RoomRecord | null {
  if (!object(value)) return null;
  const layout = value.layout === null ? null : readLayout(value.layout);
  const dolls = value.dolls === null ? null : readDolls(value.dolls), { frame } = value;
  if ((!layout && value.layout !== null) || (!dolls && value.dolls !== null)) return null;
  if (frame !== null && !(typeof frame === 'string' && /^[\w-]{1,128}$/.test(frame))) return null;
  return { layout, dolls, frame };
}
