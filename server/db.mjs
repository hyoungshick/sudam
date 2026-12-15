// The server's records: players, their sessions (and, from step 4, ratings and games). One SQLite file.
import { DatabaseSync } from 'node:sqlite';

export function openDb(file = process.env.SUDAM_DB || ':memory:') {
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS players (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      gsub TEXT UNIQUE,                 -- the Google account, as a keyed hash (never the account itself)
      nick TEXT UNIQUE COLLATE NOCASE,  -- null until chosen
      created_at INTEGER NOT NULL,
      nick_at INTEGER,                  -- when the name was last changed
      deleted_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,           -- a hash of the session key
      player INTEGER NOT NULL REFERENCES players(id),
      expires_at INTEGER NOT NULL,
      device TEXT
    );
    CREATE INDEX IF NOT EXISTS sessions_player ON sessions(player);
  `);
  return db;
}
