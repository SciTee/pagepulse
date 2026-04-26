import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import type { Config, WatcherConfig } from "./types.js";
import { httpFetcher, type Fetcher } from "./fetcher.js";
import { Store } from "./store.js";
import { extract } from "./extract.js";
import { detectChange } from "./diff.js";
import { writeFeeds, type FeedFormat } from "./feed.js";
import { notifyChange } from "./notify.js";

export interface RunOptions {
  /** Injectable HTTP, defaults to the real undici-based fetcher. */
  fetcher?: Fetcher;
  /** Reuse an existing store (tests pass an in-memory one). */
  store?: Store;
  format?: FeedFormat;
  /** Set to false to skip firing webhooks (handy in tests / dry runs). */
  notify?: boolean;
}

export interface WatcherResult {
  id: string;
  changed: boolean;
  status: number;
  error?: string;
}

export interface RunSummary {
  results: WatcherResult[];
  feeds: string[];
}

async function ensureDir(databasePath: string): Promise<void> {
  if (databasePath === ":memory:") return;
  await mkdir(dirname(databasePath), { recursive: true });
}

async function runWatcher(
  watcher: WatcherConfig,
  config: Config,
  fetcher: Fetcher,
  store: Store,
  options: RunOptions,
): Promise<WatcherResult> {
  store.upsertWatcher(watcher);
  try {
    const res = await fetcher(watcher.url, { userAgent: config.userAgent });
    if (!res.ok) {
      return { id: watcher.id, changed: false, status: res.status, error: `HTTP ${res.status}` };
    }

    const current = extract(res.body, { selector: watcher.selector, attr: watcher.attr });
    const previous = store.getLatestSnapshot(watcher.id);
    const change = detectChange(previous, current, watcher.ignore);
    if (!change.changed) {
      return { id: watcher.id, changed: false, status: res.status };
    }

    const record = store.recordChange(watcher.id, change.previous, change.current);
    if (options.notify !== false) {
      await notifyChange(watcher, record);
    }
    return { id: watcher.id, changed: true, status: res.status };
  } catch (err) {
    return { id: watcher.id, changed: false, status: 0, error: (err as Error).message };
  }
}

/**
 * Run a single pass over every watcher: fetch, extract, compare to the last
 * snapshot, persist real changes and (re)write the feeds. Never throws for a
 * single failing watcher — the failure is captured in its result instead.
 */
export async function runOnce(config: Config, options: RunOptions = {}): Promise<RunSummary> {
  const fetcher = options.fetcher ?? httpFetcher;
  const ownStore = !options.store;
  if (ownStore) await ensureDir(config.database);
  const store = options.store ?? new Store(config.database);

  try {
    const results: WatcherResult[] = [];
    for (const watcher of config.watchers) {
      results.push(await runWatcher(watcher, config, fetcher, store, options));
    }
    const feeds = await writeFeeds(config, store, options.format ?? "rss");
    return { results, feeds };
  } finally {
    if (ownStore) store.close();
  }
}
