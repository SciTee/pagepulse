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

/** Sleep that resolves early when the signal aborts, so Ctrl+C is responsive. */
function abortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = (): void => {
      clearTimeout(timer);
      resolve();
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export interface WatchOptions extends RunOptions {
  /** Abort to stop the loop after the current pass. */
  signal?: AbortSignal;
  /** Injectable sleep so the loop can be driven in tests. */
  sleep?: (ms: number) => Promise<void>;
  /** Called after every pass that actually ran a watcher. */
  onPass?: (summary: RunSummary) => void;
}

/**
 * Poll watchers on their own intervals until the process is stopped. Each
 * watcher runs again once its interval has elapsed since its last run; the
 * loop ticks at the shortest interval so nothing is polled more often than
 * asked.
 */
export async function watch(config: Config, options: WatchOptions = {}): Promise<void> {
  const { signal } = options;
  const ownStore = !options.store;
  if (ownStore) await ensureDir(config.database);
  const store = options.store ?? new Store(config.database);
  const tick = Math.max(1000, Math.min(...config.watchers.map((w) => w.interval)));
  const nextRun = new Map<string, number>();

  try {
    while (!signal?.aborted) {
      const now = Date.now();
      const dueWatchers = config.watchers.filter((w) => (nextRun.get(w.id) ?? 0) <= now);
      if (dueWatchers.length > 0) {
        const summary = await runOnce({ ...config, watchers: dueWatchers }, { ...options, store });
        options.onPass?.(summary);
        for (const w of dueWatchers) nextRun.set(w.id, now + w.interval);
      }
      if (signal?.aborted) break;
      await (options.sleep ? options.sleep(tick) : abortableSleep(tick, signal));
    }
  } finally {
    if (ownStore) store.close();
  }
}
