CREATE TABLE players (id INTEGER PRIMARY KEY, name TEXT NOT NULL, best INTEGER NOT NULL, best_at INTEGER NOT NULL);
CREATE INDEX by_best ON players (best DESC, best_at);
CREATE TABLE runs (id TEXT PRIMARY KEY, player INTEGER NOT NULL, started INTEGER NOT NULL, dist INTEGER);
CREATE INDEX by_player ON runs (player, started);
