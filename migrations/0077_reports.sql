-- 신고: players can tell the operators about a message in 수다방 or a note in a 방명록, as they already can about a
-- photo in a frame (0071's myroom_photo_reports). What an operator hides keeps its words, so it can be shown again.
ALTER TABLE chat_messages ADD COLUMN hidden_at INTEGER;
ALTER TABLE myroom_guestbook ADD COLUMN hidden_at INTEGER;
CREATE TABLE reports (
  kind TEXT NOT NULL CHECK (kind IN ('chat', 'guestbook')),
  item_id INTEGER NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  reason TEXT NOT NULL CHECK (reason IN ('privacy', 'upsetting', 'other')),
  created_at INTEGER NOT NULL,
  -- An operator has looked at it, whether they hid it or left it where it is.
  settled_at INTEGER,
  PRIMARY KEY (kind, item_id, user_id)
) WITHOUT ROWID;
CREATE INDEX reports_open_idx ON reports(created_at) WHERE settled_at IS NULL;
