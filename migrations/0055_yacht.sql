-- One shared table. Keep the finished scorecards until someone starts the
-- next game. Settlement records live permanently in the score ledger.
CREATE TABLE yacht_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  game_json TEXT,
  version INTEGER NOT NULL DEFAULT 0,
  token TEXT
);
INSERT INTO yacht_state (id) VALUES (1);

-- The common game switch owns the state and resume time. Invalidate both
-- in-flight writes and unchanged-version polls in the switch transaction.
CREATE TRIGGER yacht_switch_insert_version AFTER INSERT ON game_switches
WHEN NEW.game_id = 'yacht'
BEGIN
  UPDATE yacht_state SET version = version + 1 WHERE id = 1;
END;
CREATE TRIGGER yacht_switch_update_version AFTER UPDATE OF enabled, updated_at ON game_switches
WHEN NEW.game_id = 'yacht' AND (NEW.enabled != OLD.enabled OR NEW.updated_at != OLD.updated_at)
BEGIN
  UPDATE yacht_state SET version = version + 1 WHERE id = 1;
END;
CREATE TRIGGER yacht_switch_delete_version AFTER DELETE ON game_switches
WHEN OLD.game_id = 'yacht'
BEGIN
  UPDATE yacht_state SET version = version + 1 WHERE id = 1;
END;

-- A change of participants must invalidate both cached polls and pending
-- moves, including a final score that awards points to the active seats.
CREATE TRIGGER yacht_profile_version AFTER UPDATE OF username, display_name, character, photo_version, role, active ON users
WHEN OLD.username IS NOT NEW.username OR OLD.display_name IS NOT NEW.display_name OR OLD.character IS NOT NEW.character
  OR OLD.photo_version IS NOT NEW.photo_version OR OLD.role IS NOT NEW.role OR OLD.active IS NOT NEW.active
BEGIN
  UPDATE yacht_state SET version = version + 1 WHERE id = 1;
END;
CREATE TRIGGER yacht_roster_insert_version AFTER INSERT ON users
WHEN NEW.active = 1 AND NEW.role = 'player'
BEGIN
  UPDATE yacht_state SET version = version + 1 WHERE id = 1;
END;
CREATE TRIGGER yacht_roster_delete_version AFTER DELETE ON users
WHEN OLD.active = 1 AND OLD.role = 'player'
BEGIN
  UPDATE yacht_state SET version = version + 1 WHERE id = 1;
END;
