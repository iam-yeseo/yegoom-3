import type { Guest } from '../../../shared/case';
import type { Floor, Point, Rect } from './walk';

export interface Place { id: string; name: string; room: string; mark: Point; stand: Point; who?: Guest }
export const place = (id: string, name: string, room: string, mark: Point, stand: Point, who?: Guest): Place => ({ id, name, room, mark, stand, who });
export interface Room { id: string; name: string; at: Rect; pin: Point }
/** One floor of the building: its painting, and where everything in it is on the painting's own scale. */
export interface Level {
  /** The first part of the names of its pictures. `<art>map` is the painting. */
  art: string;
  floor: Floor;
  /** Pieces of the painting that hide whoever walks behind them: the height of their foot, then the outline. */
  front: [number, Point[]][];
  rooms: Room[];
  /** The room that begins where no other one does. */
  hall: string;
  /** Rooms that stay dark until they are entered or lit. */
  dark: Partial<Record<string, Rect>>;
  places: Place[];
  /** How tall everybody is drawn. */
  tall: Partial<Record<Guest | 'goi', number>>;
  start: Point;
  /** Where the walker is brought back to after being caught. */
  returned: Point;
  waiting: string;
}
/** The picture of a face. Each belongs to the episode in which its owner first appears. */
export const faceArt = (who: Guest | 'goi', face: number) => ({ han: 'c2-', dam: 'c3-' }[who as string] ?? 'c1-') + who + face;
