-- One resumable pilot run and one personal best per account or guest browser.
-- Guest owners are hashes of opaque random cookie values, never arcade ids.
CREATE TABLE escape_runs (
  audience TEXT NOT NULL CHECK (audience IN ('arcade', 'public')),
  owner TEXT NOT NULL,
  run_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  state TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (audience, owner)
);
CREATE INDEX escape_expiry ON escape_runs(updated_at);

CREATE TABLE escape_bests (
  audience TEXT NOT NULL CHECK (audience IN ('arcade', 'public')),
  owner TEXT NOT NULL,
  name TEXT NOT NULL,
  ms INTEGER NOT NULL CHECK (ms >= 0),
  hints INTEGER NOT NULL CHECK (hints >= 0),
  finished INTEGER NOT NULL,
  PRIMARY KEY (audience, owner)
);
CREATE INDEX escape_times ON escape_bests(audience, ms, finished, owner);
