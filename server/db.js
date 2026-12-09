import Database from 'better-sqlite3'
import fs from 'node:fs'
import path from 'node:path'

const DEFAULT_DB_PATH = path.resolve(process.cwd(), 'data', 'collection.db')

export function createDatabase(dbPath = DEFAULT_DB_PATH) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true })
  }

  const db = new Database(dbPath)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')

  db.exec(`
    CREATE TABLE IF NOT EXISTS albums (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      external_id TEXT UNIQUE,
      title TEXT NOT NULL,
      artist TEXT NOT NULL,
      release_year INTEGER,
      cover_url TEXT,
      in_queue INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS tracks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      album_id INTEGER NOT NULL,
      disc_number INTEGER NOT NULL DEFAULT 1,
      track_number INTEGER NOT NULL,
      title TEXT NOT NULL,
      duration_ms INTEGER,
      rating REAL CHECK (rating IS NULL OR (rating >= 0.5 AND rating <= 5 AND rating * 2 = CAST(rating * 2 AS INTEGER))),
      rank_order INTEGER,
      is_interlude INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (album_id) REFERENCES albums(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_tracks_album_id ON tracks(album_id);

    CREATE TABLE IF NOT EXISTS battle_results (
      album_id INTEGER NOT NULL,
      track_id INTEGER NOT NULL,
      elo INTEGER NOT NULL,
      wins INTEGER NOT NULL DEFAULT 0,
      losses INTEGER NOT NULL DEFAULT 0,
      rank_position INTEGER NOT NULL,
      completed_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (album_id, track_id),
      FOREIGN KEY (album_id) REFERENCES albums(id) ON DELETE CASCADE,
      FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS daily_picks (
      pick_date TEXT PRIMARY KEY,
      revisit_album_id INTEGER,
      queue_album_id INTEGER,
      FOREIGN KEY (revisit_album_id) REFERENCES albums(id) ON DELETE SET NULL,
      FOREIGN KEY (queue_album_id) REFERENCES albums(id) ON DELETE SET NULL
    );
  `)

  // Safe migrations for existing databases
  const albumColumns = db.prepare('PRAGMA table_info(albums)').all()
  if (!albumColumns.some((col) => col.name === 'in_queue')) {
    db.exec('ALTER TABLE albums ADD COLUMN in_queue INTEGER NOT NULL DEFAULT 0')
  }

  const trackColumns = db.prepare('PRAGMA table_info(tracks)').all()
  if (!trackColumns.some((col) => col.name === 'rank_order')) {
    db.exec('ALTER TABLE tracks ADD COLUMN rank_order INTEGER')
  }
  if (!trackColumns.some((col) => col.name === 'is_interlude')) {
    db.exec('ALTER TABLE tracks ADD COLUMN is_interlude INTEGER NOT NULL DEFAULT 0')
  }

  // Migrate legacy tracks table (rating INTEGER 1..5) to support 0.5 increments (rating REAL 0.5..5)
  const tracksTable = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'tracks'")
    .get()
  if (tracksTable?.sql && !tracksTable.sql.includes('rating REAL')) {
    db.pragma('foreign_keys = OFF')
    const migrateTracks = db.transaction(() => {
      db.exec(`
        CREATE TABLE tracks_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          album_id INTEGER NOT NULL,
          disc_number INTEGER NOT NULL DEFAULT 1,
          track_number INTEGER NOT NULL,
          title TEXT NOT NULL,
          duration_ms INTEGER,
          rating REAL CHECK (rating IS NULL OR (rating >= 0.5 AND rating <= 5 AND rating * 2 = CAST(rating * 2 AS INTEGER))),
          rank_order INTEGER,
          is_interlude INTEGER NOT NULL DEFAULT 0,
          FOREIGN KEY (album_id) REFERENCES albums(id) ON DELETE CASCADE
        );

        INSERT INTO tracks_new (id, album_id, disc_number, track_number, title, duration_ms, rating, rank_order, is_interlude)
        SELECT id, album_id, disc_number, track_number, title, duration_ms, rating, rank_order, is_interlude
        FROM tracks;

        DROP TABLE tracks;
        ALTER TABLE tracks_new RENAME TO tracks;
        CREATE INDEX IF NOT EXISTS idx_tracks_album_id ON tracks(album_id);
      `)
    })
    migrateTracks()
    db.pragma('foreign_keys = ON')
  }

  return db
}
