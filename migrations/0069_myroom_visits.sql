-- 마이룸 구경하기. Rooms are visited as they were last kept: there is no copy of a room for visitors and
-- nothing that says whether a room may be seen. What is added is an address for every room, the photo in
-- the frame, and what is known about the app that kept a room.

-- 1: an app from before the parts of a character, the new furniture and the photos. It would leave them
-- out of what it saves, so it may no longer write over a room that a newer one has kept.
ALTER TABLE myroom_rooms ADD COLUMN format INTEGER NOT NULL DEFAULT 1;

-- The address in an invitation. It cannot be guessed and says nothing about whose room it is. Everyone has
-- one, also without a kept room, so looking at a room never writes anything. A room of the trial has an
-- address of its own, which stops working once the game is released. An address nobody asked for must not
-- keep an account from being deleted, so it goes with it.
CREATE TABLE myroom_addresses (
  room_id TEXT PRIMARY KEY CHECK (length(room_id) = 32),
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lab INTEGER NOT NULL CHECK (lab IN (0, 1)),
  UNIQUE (user_id, lab)
) WITHOUT ROWID;
INSERT INTO myroom_addresses (room_id, user_id, lab)
SELECT lower(hex(randomblob(16))), u.id, kinds.lab FROM users u CROSS JOIN (SELECT 1 AS lab UNION ALL SELECT 0) kinds;
CREATE TRIGGER myroom_address_for_everyone AFTER INSERT ON users
BEGIN
  INSERT INTO myroom_addresses (room_id, user_id, lab) VALUES (lower(hex(randomblob(16))), NEW.id, 1);
  INSERT INTO myroom_addresses (room_id, user_id, lab) VALUES (lower(hex(randomblob(16))), NEW.id, 0);
END;

-- A photo for the frame. Which one hangs is said by the room alone (`frame`), and only that one can be seen
-- by others. One that hangs nowhere goes a day after it was last used (worker/maintenance.ts).
CREATE TABLE myroom_photos (
  id TEXT PRIMARY KEY CHECK (id GLOB 'photo-*'),
  user_id TEXT NOT NULL REFERENCES users(id),
  lab INTEGER NOT NULL CHECK (lab IN (0, 1)),
  mime TEXT NOT NULL CHECK (mime IN ('image/webp', 'image/jpeg')),
  -- The picture can go before its row does. The row still counts for how many were sent today, and tells the
  -- owner of a photo that an operator has taken down.
  data BLOB,
  created_at INTEGER NOT NULL,
  used_at INTEGER NOT NULL,
  -- Taken down by an operator.
  removed_at INTEGER,
  CHECK (removed_at IS NULL OR data IS NULL)
);
CREATE INDEX myroom_photos_owner_idx ON myroom_photos(user_id, created_at);
CREATE INDEX myroom_photos_used_idx ON myroom_photos(used_at);

-- Who has told the operators about a photo. They do not see it any more themselves.
CREATE TABLE myroom_photo_reports (
  photo_id TEXT NOT NULL REFERENCES myroom_photos(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  reason TEXT NOT NULL CHECK (reason IN ('privacy', 'upsetting', 'other')),
  created_at INTEGER NOT NULL,
  -- An operator has looked at the photo and left it where it is.
  settled_at INTEGER,
  PRIMARY KEY (photo_id, user_id)
) WITHOUT ROWID;
