-- Both ends use the public room addresses. Trial and live rooms have distinct addresses.
CREATE TABLE myroom_guestbook (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id TEXT NOT NULL REFERENCES myroom_addresses(room_id) ON DELETE CASCADE,
  author_room_id TEXT NOT NULL REFERENCES myroom_addresses(room_id) ON DELETE CASCADE,
  request_id TEXT NOT NULL,
  -- Deletion clears the text. The request ID prevents a late retry from restoring it.
  message TEXT CHECK (length(message) BETWEEN 1 AND 40),
  created_at INTEGER NOT NULL,
  CHECK (room_id <> author_room_id),
  UNIQUE (author_room_id, request_id)
);
CREATE INDEX myroom_guestbook_latest ON myroom_guestbook(room_id, id DESC) WHERE message IS NOT NULL;
CREATE INDEX myroom_guestbook_recent ON myroom_guestbook(author_room_id, created_at);
