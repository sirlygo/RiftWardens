CREATE TABLE IF NOT EXISTS players (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  seals INTEGER NOT NULL DEFAULT 0 CHECK (seals >= 0),
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS daily_runs (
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
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'finished')),
  UNIQUE (player_id, day, party_size)
);

CREATE INDEX IF NOT EXISTS daily_runs_rank
  ON daily_runs(day, party_size, floors DESC, rounds ASC, kills DESC, updated_at ASC);

CREATE TABLE IF NOT EXISTS daily_awards (
  day TEXT NOT NULL,
  party_size INTEGER NOT NULL CHECK (party_size BETWEEN 1 AND 4),
  player_id TEXT NOT NULL REFERENCES players(id),
  place INTEGER NOT NULL CHECK (place BETWEEN 1 AND 3),
  seals INTEGER NOT NULL CHECK (seals > 0),
  credited INTEGER NOT NULL DEFAULT 0 CHECK (credited IN (0, 1)),
  PRIMARY KEY (day, party_size, player_id),
  UNIQUE (day, party_size, place)
);
