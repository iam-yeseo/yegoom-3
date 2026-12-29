import { ROOM_RULES } from '../shared/balance';
import { DOLL_PLACES, domeOwned, isPhoto, withinOwned, type HungPicture, type RoomRecord, type VisitAnswer, type VisitList } from '../shared/myroom';
import { outside, visible } from '../shared/room-layout';
import { getClawCollection } from './claw';
import { hangs, RoomError, type RoomActor } from './myroom';

// Everyone who is signed in can look at the room of every player, as it was last kept. Reading one writes
// nothing at all, and what a visitor gets is put together here: never the record itself.

const parsed = (json: string | null) => json ? JSON.parse(json) as RoomRecord : null;

/** The rooms of all the others, those that were changed last first. */
export async function readVisits(db: D1Database, user: RoomActor, { lab } = ROOM_RULES): Promise<VisitList> {
  const { results } = await db.prepare(`SELECT a.room_id, u.display_name, r.saved_at, json_extract(r.room_json, '$.layout.look') AS look, json_extract(r.room_json, '$.layout.size') AS size
    FROM users u JOIN myroom_addresses a ON a.user_id = u.id AND a.lab = ?1 LEFT JOIN myroom_rooms r ON r.user_id = u.id AND r.lab = ?1
    WHERE u.role = 'player' AND u.active = 1 AND u.id <> ?2 ORDER BY r.saved_at DESC NULLS LAST, u.display_name, a.room_id`)
    .bind(Number(lab), user.id).all<{ room_id: string; display_name: string; saved_at: string | null; look: string | null; size: number | null }>();
  return { rooms: results.map(row => {
    const layout = visible(row.look ? { look: JSON.parse(row.look), size: row.size } : null);
    return { roomId: row.room_id, name: row.display_name, look: row.look ? { ...layout.look } : null, size: layout.size, savedAt: row.look ? row.saved_at : null };
  }) };
}

export async function visitRoom(db: D1Database, user: RoomActor, roomId: string, { lab } = ROOM_RULES): Promise<VisitAnswer> {
  const row = await db.prepare(`SELECT u.id, u.display_name, u.active, u.role, r.room_json FROM myroom_addresses a JOIN users u ON u.id = a.user_id
    LEFT JOIN myroom_rooms r ON r.user_id = a.user_id AND r.lab = a.lab WHERE a.room_id = ? AND a.lab = ?`)
    .bind(roomId, Number(lab)).first<{ id: string; display_name: string; active: number; role: string; room_json: string | null }>();
  if (row?.id === user.id) return { mine: true };
  // One answer for an address that never was, one of the trial and one of a player who has left.
  if (!row?.active || row.role !== 'player') throw new RoomError(404, 'ROOM_NOT_FOUND', '지금은 들어갈 수 없는 방이에요.');
  const saved = parsed(row.room_json), layout = visible(saved?.layout ?? null), shelf = !layout.shelf.stored, frame = layout.drawing.stored ? null : saved?.frame ?? null;
  const kept = saved?.dolls, inShelf = shelf && kept?.dolls.some(doll => doll !== null), inDome = !layout.dome.stored && kept?.dome;
  const [counts, picture] = await Promise.all([
    inShelf || inDome ? getClawCollection(db, { id: row.id, role: 'player' }).then(({ counts }) => counts) : {},
    frame ? hung(db, user, row.id, lab, frame) : null,
  ]);
  return { room: { roomId, name: row.display_name, layout: outside(layout), picture,
    // Only what can really be there: never more of a doll than its owner has, wherever the others stand.
    dolls: !shelf ? null : inShelf ? withinOwned(kept!.dolls, counts, kept!.dome) : Array<null>(DOLL_PLACES).fill(null),
    dome: inDome ? domeOwned(inDome, counts) : null } };
}
async function hung(db: D1Database, viewer: RoomActor, ownerId: string, lab: boolean, frame: string): Promise<HungPicture | null> {
  const picture = await hangs(db, ownerId, lab, frame);
  if (!picture) return null;
  if (!isPhoto(frame)) return { kind: 'drawing', answer: picture.answer!, image: picture.image! };
  // Whoever has told the operators about a photo does not have to see it again.
  const told = await db.prepare('SELECT 1 FROM myroom_photo_reports WHERE photo_id = ? AND user_id = ?').bind(frame, viewer.id).first();
  return told ? null : { kind: 'photo', id: frame };
}
