import Database from "better-sqlite3";
import type { WatcherConfig } from "./types.js";

export interface ChangeRecord {
  id: number;
  watcherId: string;
  previous: string | null;
  current: string;
  detectedAt: string;
}

interface ChangeRow {
  id: number;
  watcher_id: string;
  previous: string | null;
  current: string;
  detected_at: string;
}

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

  /** Remember a watcher's metadata so `list` can show it even before a change. */
  upsertWatcher(watcher: WatcherConfig): void {
    this.db
      .prepare(
        `INSERT INTO watchers (id, name, url, selector)
         VALUES (@id, @name, @url, @selector)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           url = excluded.url,
           selector = excluded.selector`,
      )
      .run({
        id: watcher.id,
        name: watcher.name,
        url: watcher.url,
        selector: watcher.selector,
      });
  }

  /** The last content we stored for a watcher, or null if we've never seen it. */
  getLatestSnapshot(watcherId: string): string | null {
    const row = this.db
      .prepare(`SELECT content FROM snapshots WHERE watcher_id = ?`)
      .get(watcherId) as { content: string } | undefined;
    return row ? row.content : null;
  }

  private saveSnapshot(watcherId: string, content: string, capturedAt: string): void {
    this.db
      .prepare(
        `INSERT INTO snapshots (watcher_id, content, captured_at)
         VALUES (?, ?, ?)
         ON CONFLICT(watcher_id) DO UPDATE SET
           content = excluded.content,
           captured_at = excluded.captured_at`,
      )
      .run(watcherId, content, capturedAt);
  }

  /**
   * Persist a detected change: store the new content as the latest snapshot and
   * append a row to the change log. Both happen in one transaction so the log
   * and the snapshot can never drift apart.
   */
  recordChange(
    watcherId: string,
    previous: string | null,
    current: string,
    detectedAt: string = new Date().toISOString(),
  ): ChangeRecord {
    const insert = this.db.transaction(() => {
      this.saveSnapshot(watcherId, current, detectedAt);
      const info = this.db
        .prepare(
          `INSERT INTO changes (watcher_id, previous, current, detected_at)
           VALUES (?, ?, ?, ?)`,
        )
        .run(watcherId, previous, current, detectedAt);
      return Number(info.lastInsertRowid);
    });
    const id = insert();
    return { id, watcherId, previous, current, detectedAt };
  }

  /** Most recent changes for one watcher, newest first. */
  getChanges(watcherId: string, limit = 50): ChangeRecord[] {
    const rows = this.db
      .prepare(
        `SELECT id, watcher_id, previous, current, detected_at
         FROM changes WHERE watcher_id = ?
         ORDER BY id DESC LIMIT ?`,
      )
      .all(watcherId, limit) as ChangeRow[];
    return rows.map(toChangeRecord);
  }

  /** Most recent changes across every watcher, newest first (combined feed). */
  getAllChanges(limit = 200): ChangeRecord[] {
    const rows = this.db
      .prepare(
        `SELECT id, watcher_id, previous, current, detected_at
         FROM changes ORDER BY id DESC LIMIT ?`,
      )
      .all(limit) as ChangeRow[];
    return rows.map(toChangeRecord);
  }

  close(): void {
    this.db.close();
  }
}

function toChangeRecord(row: ChangeRow): ChangeRecord {
  return {
    id: row.id,
    watcherId: row.watcher_id,
    previous: row.previous,
    current: row.current,
    detectedAt: row.detected_at,
  };
}
