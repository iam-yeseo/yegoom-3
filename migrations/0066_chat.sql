-- 수다방: one group room for everyone. Messages stay; only the photos go, seven
-- days after they were sent (worker/maintenance.ts), and their row says when.
-- `version` counts every change in the room, a new message or a reaction alike,
-- so a screen asks only for what changed since the version it has.
CREATE TABLE chat_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id),
  -- The same message sent again after a lost answer is stored once.
  request_id TEXT NOT NULL,
  text TEXT CHECK (length(text) BETWEEN 1 AND 500),
  reply_to INTEGER REFERENCES chat_messages(id),
  photo_width INTEGER,
  photo_height INTEGER,
  photo_until INTEGER,
  version INTEGER NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  UNIQUE (user_id, request_id),
  -- Either words or a photo.
  CHECK ((text IS NULL) = (photo_until IS NOT NULL)),
  CHECK ((photo_until IS NULL) = (photo_width IS NULL) AND (photo_until IS NULL) = (photo_height IS NULL))
);
CREATE TABLE chat_photos (
  message_id INTEGER PRIMARY KEY REFERENCES chat_messages(id),
  mime TEXT NOT NULL CHECK (mime IN ('image/webp', 'image/jpeg')),
  data BLOB NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX chat_photos_expiry_idx ON chat_photos(expires_at);
-- One reaction from each person on a message: another one takes its place.
CREATE TABLE chat_reactions (
  message_id INTEGER NOT NULL REFERENCES chat_messages(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL CHECK (kind IN ('heart', 'thumb', 'laugh', 'wow', 'sad', 'check')),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (message_id, user_id)
) WITHOUT ROWID;
