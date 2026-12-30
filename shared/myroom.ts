import { gradeOf, isDoll } from './dolls';

/** 마이룸: everything that is kept of a room, for the player's other devices as well. */
export interface RoomRecord {
  /** The furniture, the look and the size. null until the player has decorated the room. */
  layout: SavedLayout | null;
  dolls: SavedDolls | null;
  /** What hangs in the frame: null for the picture that was there from the beginning, a photo of
   * the player's own (`isPhoto`), or otherwise the Catchmind round of a drawing. Whose it is has
   * to be checked wherever it is shown. */
  frame: string | null;
}
/** A photo for the frame: what is picked on the device, and what is made of it before it is sent. */
export const ROOM_PHOTO = {
  pickMaxBytes: 10 * 1024 * 1024, maxSide: 1280, maxBytes: 440 * 1024,
  /** How many can be sent in a day, and how many that hang nowhere are kept, for how long. */
  perDay: 30, spare: 3, spareMs: 86_400_000,
  /** For how long its owner can be told that an operator has taken one down. */
  toldDays: 30,
} as const;
export const PHOTO_REPORTS = { privacy: '허락 없이 올린 얼굴이나 개인정보가 있어요', upsetting: '보기 불편한 사진이에요', other: '다른 문제가 있어요' };
export type PhotoReport = keyof typeof PHOTO_REPORTS;
/** How a room is written. 1 knows neither the parts of a character nor photos, and 2 not the glass
 * case. An app from before would lose what it does not know, so it cannot write over a newer room. */
export const ROOM_FORMAT = 3;
export const roomFormat = (sent: unknown): number => sent === 2 || sent === ROOM_FORMAT ? sent : 1;
export const isPhoto = (frame: string | null): frame is string => !!frame && /^photo-[\w-]{1,100}$/.test(frame);
export type SavedLayout = Record<string, unknown> & { size: number };
export interface SavedDolls {
  dolls: (number | null)[]; chosen: boolean;
  /** The legendary doll in the glass case, wherever the case is. It is not there while the case is empty. */
  dome?: number;
}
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
  const { who, paper, floor, parts } = value.look, pieces = Object.entries(value).filter(([key]) => key !== 'size' && key !== 'look');
  if (![who, paper, floor].every(name) || pieces.length > MOST_PIECES) return null;
  if (parts && !(object(parts) && [parts.hair, parts.wear, parts.acc].every(name))) return null;
  const own = parts ? { hair: (parts as Record<string, unknown>).hair, wear: (parts as Record<string, unknown>).wear, acc: (parts as Record<string, unknown>).acc } : null;
  const layout: SavedLayout = { size: value.size, look: { who, ...(parts !== undefined && { parts: own }), paper, floor } };
  for (const [id, saved] of pieces) {
    const pose = name(id) && readPose(saved);
    if (!pose) return null;
    layout[id] = pose;
  }
  return layout;
}
function readDolls(value: unknown): SavedDolls | null {
  if (!object(value) || !Array.isArray(value.dolls) || value.dolls.length !== DOLL_PLACES) return null;
  const dolls = value.dolls as unknown[], { dome } = value;
  if (!dolls.every(doll => doll === null || isDoll(doll)) || !(dome === undefined || dome === null || isDoll(dome))) return null;
  return { dolls: dolls as SavedDolls['dolls'], chosen: value.chosen === true, ...(dome && { dome: dome as number }) };
}

export type Counts = Record<number, number>;
/** Only a legendary doll goes into the glass case. */
export const LEGENDARY = 4;
export const forDome = (doll: number) => gradeOf(doll) === LEGENDARY;
/** What is in the glass case, when it is one that can be there and that the player has. */
export const domeOwned = (dome: number | null | undefined, counts: Counts): number | null =>
  dome && forDome(dome) && (counts[dome] ?? 0) > 0 ? dome : null;
/** Never more of a doll than there is. The one in the glass case is not there for the cabinet. */
export function withinOwned(dolls: SavedDolls['dolls'], counts: Counts, dome?: number | null): SavedDolls['dolls'] {
  const shown: SavedDolls['dolls'] = [], inDome = domeOwned(dome, counts);
  for (const doll of dolls) {
    const used = shown.filter(other => other === doll).length + Number(doll === inDome);
    shown.push(doll !== null && used < (counts[doll] ?? 0) ? doll : null);
  }
  return shown;
}

/** A room with nothing in it but what a room is made of, or null when it is not one. Which piece
 * can stand where is decided in room-layout.ts, and whose dolls and pictures they are by the Worker. */
export function readRecord(value: unknown): RoomRecord | null {
  if (!object(value)) return null;
  const layout = value.layout === null ? null : readLayout(value.layout);
  const dolls = value.dolls === null ? null : readDolls(value.dolls), { frame } = value;
  if ((!layout && value.layout !== null) || (!dolls && value.dolls !== null)) return null;
  if (frame !== null && !(typeof frame === 'string' && /^[\w-]{1,128}$/.test(frame))) return null;
  return { layout, dolls, frame };
}

/** Somebody else's room in the list of those that can be visited. */
export interface VisitCard {
  roomId: string;
  name: string;
  /** Whose face is on the card, and null while the room has never been kept. */
  look: SavedLayout['look'] | null;
  size: number;
  savedAt: string | null;
}
export interface VisitList { rooms: VisitCard[] }
/** What hangs in the frame, for those who may see it. */
export type HungPicture = { kind: 'drawing'; answer: string; image: string } | { kind: 'photo'; id: string };
/** A room as its visitors get it. There is nothing in it that they could not see in the room. */
export interface VisitedRoom {
  roomId: string;
  name: string;
  /** Only what stands in the room (`outside` in room-layout.ts). */
  layout: Record<string, unknown> & { size: number };
  /** null while the cabinet does not stand in the room. */
  dolls: (number | null)[] | null;
  /** The doll in the glass case that stands in the room (`layout` says whether one does). */
  dome: number | null;
  picture: HungPicture | null;
}
/** `mine`: the address is that of the reader's own room. */
export type VisitAnswer = { room: VisitedRoom } | { mine: true };

/** A photo that somebody has told the operators about. */
export interface ReportedPhoto { id: string; name: string; people: number; firstAt: number; reasons: PhotoReport[] }
