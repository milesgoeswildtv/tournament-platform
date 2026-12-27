CREATE TABLE arcade_lobbies (
  id TEXT PRIMARY KEY,
  invite_code TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL CHECK (category IN ('duel', 'ffa', 'sabotage')),
  pool TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('public', 'private', 'practice', 'callout')),
  phase TEXT NOT NULL,
  occupied INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX arcade_public_lobbies ON arcade_lobbies (mode, phase, category, updated_at DESC);

CREATE TABLE arcade_members (
  room_id TEXT NOT NULL REFERENCES arcade_lobbies(id) ON DELETE CASCADE,
  player_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (room_id, player_id)
);
CREATE INDEX arcade_members_by_player ON arcade_members (player_id, room_id);

CREATE TABLE arcade_callouts (
  room_id TEXT NOT NULL REFERENCES arcade_lobbies(id) ON DELETE CASCADE,
  player_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (room_id, player_id)
);
CREATE INDEX arcade_callouts_by_player ON arcade_callouts (player_id, created_at DESC);

CREATE TABLE arcade_results (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL,
  category TEXT NOT NULL,
  game TEXT NOT NULL,
  ended_at INTEGER NOT NULL,
  practice INTEGER NOT NULL,
  result TEXT NOT NULL
);
CREATE TABLE arcade_result_players (
  match_id TEXT NOT NULL REFERENCES arcade_results(id) ON DELETE CASCADE,
  player_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('win', 'loss', 'draw', 'left')),
  PRIMARY KEY (match_id, player_id)
);
CREATE INDEX arcade_result_players_by_player ON arcade_result_players (player_id, match_id);
