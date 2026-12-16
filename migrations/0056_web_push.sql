-- Preferences outlive sign-out. The browser capability and its pending sends
-- belong to one login only, including on devices shared by several accounts.
CREATE TABLE push_preferences (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  preferences_json TEXT NOT NULL CHECK (json_valid(preferences_json))
);
CREATE TABLE push_subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_hash TEXT NOT NULL UNIQUE REFERENCES sessions(token_hash) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL
);
CREATE TABLE push_queue (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  notification_id INTEGER NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
  subscription_id INTEGER NOT NULL REFERENCES push_subscriptions(id) ON DELETE CASCADE,
  preferences_json TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  ready_at INTEGER NOT NULL DEFAULT 0,
  UNIQUE (notification_id, subscription_id)
);
CREATE INDEX push_queue_device ON push_queue(subscription_id);
CREATE INDEX push_queue_ready ON push_queue(ready_at, id);

-- Some games insert directly, some use notify(). Take a snapshot of the
-- settings when the event commits. Never replay earlier inbox entries.
CREATE TRIGGER enqueue_web_push AFTER INSERT ON notifications
BEGIN
  INSERT INTO push_queue (notification_id, subscription_id, preferences_json)
  SELECT NEW.id, p.id, prefs.preferences_json
  FROM push_subscriptions p JOIN sessions s ON s.token_hash = p.session_hash
    JOIN push_preferences prefs ON prefs.user_id = s.user_id
  WHERE (NEW.audience = 'all' OR s.user_id = NEW.user_id)
    AND s.expires_at > unixepoch(NEW.created_at) * 1000;
END;
