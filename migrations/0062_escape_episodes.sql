-- The published pilot keeps its original tables, including every active guest run.
-- Additional episodes have independent saves and leaderboards for the same owner.
CREATE TABLE escape_episode_runs (
  episode INTEGER NOT NULL CHECK (episode >= 2),
  audience TEXT NOT NULL CHECK (audience IN ('arcade', 'public')),
  owner TEXT NOT NULL,
  run_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  state TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (audience, owner, episode)
);
CREATE INDEX escape_episode_expiry ON escape_episode_runs(updated_at);
CREATE TABLE escape_episode_bests (
  episode INTEGER NOT NULL CHECK (episode >= 2),
  audience TEXT NOT NULL CHECK (audience IN ('arcade', 'public')),
  owner TEXT NOT NULL,
  name TEXT NOT NULL,
  ms INTEGER NOT NULL CHECK (ms >= 0),
  hints INTEGER NOT NULL CHECK (hints >= 0),
  finished INTEGER NOT NULL,
  PRIMARY KEY (audience, owner, episode)
);
CREATE INDEX escape_episode_times ON escape_episode_bests(episode, audience, ms, finished, owner);
