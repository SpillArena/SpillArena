-- ChainRoll: the solo leaderboard, one row per player and day. Fewest pieces wins.
-- Multiplayer rooms live in the chainroll-rooms Durable Object and store nothing here.
CREATE TABLE IF NOT EXISTS chainroll_scores (
  date       TEXT NOT NULL,
  username   TEXT NOT NULL COLLATE NOCASE,
  pieces     INTEGER NOT NULL,
  stars      INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (date, username)
);
CREATE INDEX IF NOT EXISTS idx_chainroll_board ON chainroll_scores (date, pieces);

INSERT OR IGNORE INTO game_settings (game, availability, beta, updated_at, updated_by) VALUES
  ('chainroll', 'coming_soon', 1, datetime('now'), 'migration');
