CREATE TABLE daily_dice_runs (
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

CREATE INDEX daily_dice_runs_rank
  ON daily_dice_runs(day, party_size, floors DESC, rounds ASC, kills DESC, updated_at ASC);
CREATE INDEX daily_dice_runs_player_day
  ON daily_dice_runs(player_id, day, party_size, started_at DESC);

CREATE TABLE daily_dice_awards (
  day TEXT NOT NULL,
  party_size INTEGER NOT NULL CHECK (party_size BETWEEN 1 AND 4),
  player_id TEXT NOT NULL REFERENCES players(id),
  place INTEGER NOT NULL CHECK (place BETWEEN 1 AND 3),
  seals INTEGER NOT NULL CHECK (seals > 0),
  credited INTEGER NOT NULL DEFAULT 0 CHECK (credited IN (0, 1)),
  PRIMARY KEY (day, party_size, player_id),
  UNIQUE (day, party_size, place)
);
