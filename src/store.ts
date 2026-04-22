import Database from "better-sqlite3";

/**
 * Thin wrapper around a SQLite file. Holds three tables: the watchers we know
 * about, the latest snapshot per watcher, and an append-only log of detected
 * changes (which is what the feed is built from).
 */
export class Store {
  private readonly db: Database.Database;

  constructor(filename: string) {
    this.db = new Database(filename);
    this.db.pragma("journal_mode = WAL");
    this.migrate();
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS watchers (
        id       TEXT PRIMARY KEY,
        name     TEXT NOT NULL,
        url      TEXT NOT NULL,
        selector TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS snapshots (
        watcher_id  TEXT PRIMARY KEY,
        content     TEXT NOT NULL,
        captured_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS changes (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        watcher_id  TEXT NOT NULL,
        previous    TEXT,
        current     TEXT NOT NULL,
        detected_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_changes_watcher
        ON changes (watcher_id, id DESC);
    `);
  }

  close(): void {
    this.db.close();
  }
}
