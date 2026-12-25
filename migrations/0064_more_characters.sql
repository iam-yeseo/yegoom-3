-- Four more characters. SQLite cannot change a CHECK in place, so the column is
-- rebuilt under the same name; the running worker reads it by name throughout.
-- Both triggers name the column and must be dropped before it can be.
DROP TRIGGER catchmind_profile_version;
DROP TRIGGER yacht_profile_version;

ALTER TABLE users ADD COLUMN character_next TEXT CHECK (character_next IN (
  'axolotl', 'drop', 'cat', 'bunny', 'bread', 'manta', 'moon', 'monkey', 'sheep', 'frog', 'hedgehog', 'chick'));
UPDATE users SET character_next = character;
ALTER TABLE users DROP COLUMN character;
ALTER TABLE users RENAME COLUMN character_next TO character;

-- As in 0012 and 0055.
CREATE TRIGGER catchmind_profile_version AFTER UPDATE OF username, display_name, character, photo_version, role, active ON users
WHEN OLD.username IS NOT NEW.username OR OLD.display_name IS NOT NEW.display_name OR OLD.character IS NOT NEW.character
  OR OLD.photo_version IS NOT NEW.photo_version OR OLD.role IS NOT NEW.role OR OLD.active IS NOT NEW.active
BEGIN
  UPDATE catchmind_turn SET version = version + 1 WHERE id = 1;
END;
CREATE TRIGGER yacht_profile_version AFTER UPDATE OF username, display_name, character, photo_version, role, active ON users
WHEN OLD.username IS NOT NEW.username OR OLD.display_name IS NOT NEW.display_name OR OLD.character IS NOT NEW.character
  OR OLD.photo_version IS NOT NEW.photo_version OR OLD.role IS NOT NEW.role OR OLD.active IS NOT NEW.active
BEGIN
  UPDATE yacht_state SET version = version + 1 WHERE id = 1;
END;
