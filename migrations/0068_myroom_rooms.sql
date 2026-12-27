-- 마이룸. The kept room of each account: its furniture, the dolls on show and the drawing in the frame.
-- A room of the trial (lab = 1) is never read again once the game is released. Released rooms are rows
-- of their own, so everyone begins with the first room and nothing has to be deleted that day.
CREATE TABLE myroom_rooms (
  user_id TEXT NOT NULL REFERENCES users(id),
  lab INTEGER NOT NULL CHECK (lab IN (0, 1)),
  -- One more with every save. A save that was made from an older room is refused.
  revision INTEGER NOT NULL CHECK (revision >= 1),
  room_json TEXT NOT NULL CHECK (json_valid(room_json)),
  saved_at TEXT NOT NULL,
  PRIMARY KEY (user_id, lab)
);
