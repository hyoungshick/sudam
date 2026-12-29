// The server's records, in one SQLite file. The file carries its own version number (PRAGMA user_version); each step
// below takes it one version on, inside a transaction, so a newer server can open an older file and never the reverse.
import { DatabaseSync } from 'node:sqlite';

const STEPS = [
  // 1: players and sessions as first shipped
  `CREATE TABLE IF NOT EXISTS players (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     gsub TEXT UNIQUE,                 -- (version 1 only; identities took its place)
     nick TEXT UNIQUE COLLATE NOCASE,  -- null until chosen
     created_at INTEGER NOT NULL,
     nick_at INTEGER,                  -- when the name was last changed
     deleted_at INTEGER
   );
   CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, player INTEGER NOT NULL REFERENCES players(id), expires_at INTEGER NOT NULL, device TEXT);`,
  // 2: more than one way to sign in, rotating session keys, consent, guardians, leaving with a wait, sanctions, a log
  `ALTER TABLE players ADD COLUMN status TEXT NOT NULL DEFAULT 'new';   -- new (no consent yet) | pending (waiting for a guardian) | active | gone
   ALTER TABLE players ADD COLUMN minor INTEGER NOT NULL DEFAULT 0;     -- under 14 when signing up
   ALTER TABLE players ADD COLUMN delete_at INTEGER;                    -- asked to leave: forgotten at this time unless taken back
   ALTER TABLE players ADD COLUMN suspended_until INTEGER;
   ALTER TABLE players ADD COLUMN suspend_why TEXT;
   ALTER TABLE players ADD COLUMN rename INTEGER NOT NULL DEFAULT 0;    -- the name was taken away; a new one must be chosen
   CREATE TABLE identities (hash TEXT PRIMARY KEY, provider TEXT NOT NULL, player INTEGER NOT NULL REFERENCES players(id)); -- keyed hash of the provider's id
   CREATE INDEX identities_player ON identities(player);
   INSERT INTO identities SELECT 'k1$' || gsub, 'google', id FROM players WHERE gsub IS NOT NULL;
   UPDATE players SET gsub = NULL;
   DROP TABLE sessions;
   CREATE TABLE sessions (
     id INTEGER PRIMARY KEY AUTOINCREMENT, player INTEGER NOT NULL REFERENCES players(id),
     refresh TEXT NOT NULL UNIQUE,      -- hash of the long-lived key, replaced at every use
     prev TEXT, prev_at INTEGER,        -- hash of the key it replaced: seen again after a moment, it means the key was copied
     access TEXT NOT NULL UNIQUE, access_until INTEGER NOT NULL,  -- hash of the short-lived key sent with each call
     expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL, seen_at INTEGER NOT NULL, device TEXT, platform TEXT
   );
   CREATE INDEX sessions_player ON sessions(player); CREATE INDEX sessions_prev ON sessions(prev);
   CREATE TABLE consents (id INTEGER PRIMARY KEY AUTOINCREMENT, player INTEGER NOT NULL, kind TEXT NOT NULL, version TEXT, at INTEGER NOT NULL);
   CREATE INDEX consents_player ON consents(player);
   CREATE TABLE guardians (
     player INTEGER PRIMARY KEY, email TEXT NOT NULL, name TEXT,          -- both sealed (AES-GCM)
     token TEXT UNIQUE, sent_at INTEGER, sends INTEGER NOT NULL DEFAULT 1, expires_at INTEGER, -- the link in the e-mail, as a hash
     consented_at INTEGER, withdraw TEXT UNIQUE                           -- the link that takes the consent back, as a hash
   );
   CREATE TABLE tombstones (hash TEXT PRIMARY KEY, until INTEGER NOT NULL, why TEXT); -- an identity that may not sign up again yet
   CREATE TABLE audit (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, player INTEGER, what TEXT NOT NULL, detail TEXT, ip TEXT);
   CREATE INDEX audit_player ON audit(player); CREATE INDEX audit_at ON audit(at);`,
  // 3: ratings (Glicko-2) and the record of games
  `ALTER TABLE players ADD COLUMN rating REAL NOT NULL DEFAULT 1500;
   ALTER TABLE players ADD COLUMN rd REAL NOT NULL DEFAULT 350;
   ALTER TABLE players ADD COLUMN vol REAL NOT NULL DEFAULT 0.06;
   ALTER TABLE players ADD COLUMN rated_games INTEGER NOT NULL DEFAULT 0;
   ALTER TABLE players ADD COLUMN rated_at INTEGER;
   ALTER TABLE players ADD COLUMN host_flags INTEGER NOT NULL DEFAULT 0;   -- games this player ran that the other device found impossible
   ALTER TABLE players ADD COLUMN flags_raised INTEGER NOT NULL DEFAULT 0; -- games in which this player's device raised such a flag
   ALTER TABLE players ADD COLUMN disputes INTEGER NOT NULL DEFAULT 0;     -- games whose two reports disagreed
   CREATE TABLE games (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     kind TEXT NOT NULL,                  -- quick (rated) | open | friend
     a INTEGER, b INTEGER,                -- the players: a ran the game (판주), b drew it
     started_at INTEGER NOT NULL, ended_at INTEGER,
     result TEXT,                         -- a | b | draw | void | disputed
     how TEXT, rated INTEGER NOT NULL DEFAULT 0,
     a_before REAL, a_after REAL, b_before REAL, b_after REAL,
     flags TEXT,                          -- what the drawing device found impossible, if anything
     season INTEGER NOT NULL DEFAULT 0
   );
   CREATE INDEX games_a ON games(a, ended_at); CREATE INDEX games_b ON games(b, ended_at);`,
];
// What only adds to the records needs no new version: an older server opens the file as before and does not see it, so a bad
// new server can be taken back. (A step above is for what an older server could not live with.)
const ADDED = [
  // whether the pair of keys given out last has been used, so one whose reply was lost can be asked for again
  ['sessions', 'used', 'ALTER TABLE sessions ADD COLUMN used INTEGER NOT NULL DEFAULT 1'],
  // the progress of a player who turned that on: g which copy, v its version, saves the marks of the last writes
  ['progress', 'player', 'CREATE TABLE progress (player INTEGER PRIMARY KEY, g INTEGER NOT NULL, v INTEGER NOT NULL, data TEXT NOT NULL, saves TEXT NOT NULL, at INTEGER NOT NULL)'],
];
export const DB_VERSION = STEPS.length;

export function openDb(file = process.env.SUDAM_DB || ':memory:') {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 3000;');
  const v = db.prepare('PRAGMA user_version').get().user_version;
  if (v > STEPS.length) throw new Error('the database (version ' + v + ') is newer than this server');
  for (let i = v; i < STEPS.length; i++) {
    db.exec('BEGIN');
    try { db.exec(STEPS[i]); db.exec('PRAGMA user_version = ' + (i + 1)); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
  }
  for (const [table, col, sql] of ADDED) if (!db.prepare('SELECT 1 FROM pragma_table_info(?) WHERE name = ?').get(table, col)) db.exec(sql);
  return db;
}
// run f inside a transaction
export function tx(db, f) { db.exec('BEGIN IMMEDIATE'); try { const r = f(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } }
// a whole copy of the file, safe while the server runs
export function backupTo(db, file) { db.exec("VACUUM INTO '" + file.replace(/'/g, "''") + "'"); }
