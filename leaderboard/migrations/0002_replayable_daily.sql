CREATE TABLE daily_runs_new (
  id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL REFERENCES players(id),
  day TEXT NOT NULL,
  party_size INTEGER NOT NULL CHECK (party_size BETWEEN 1 AND 4),
  started_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  finished_at INTEGER,
  floors INTEGER NOT NULL DEFAULT 0 CHECK (floors >= 0),
  rounds INTEGER NOT NULL DEFAULT 0 CHECK (rounds >= 0),
  kills INTEGER NOT NULL DEFAULT 0 CHECK (kills >= 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'finished'))
);

INSERT INTO daily_runs_new (id, player_id, day, party_size, started_at, updated_at, finished_at, floors, rounds, kills, status)
  SELECT id, player_id, day, party_size, started_at, updated_at, finished_at, floors, rounds, kills, status FROM daily_runs;

DROP TABLE daily_runs;
ALTER TABLE daily_runs_new RENAME TO daily_runs;

CREATE INDEX daily_runs_rank
  ON daily_runs(day, party_size, floors DESC, rounds ASC, kills DESC, updated_at ASC);
CREATE INDEX daily_runs_player_day
  ON daily_runs(player_id, day, party_size, started_at DESC);
