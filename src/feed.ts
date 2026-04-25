import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Feed } from "feed";
import type { ChangeRecord, Store } from "./store.js";
import type { Config } from "./types.js";

export interface FeedMeta {
  title: string;
  /** Stable feed id (a URL or urn). */
  id: string;
  /** Where a reader should send people who click through. */
  link: string;
}

function truncate(value: string, max = 80): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

function itemTitle(change: ChangeRecord): string {
  return change.previous === null
    ? `New: ${truncate(change.current)}`
    : `Changed: ${truncate(change.current)}`;
}

function itemContent(change: ChangeRecord): string {
  if (change.previous === null) {
    return `First capture:\n${change.current}`;
  }
  return `Before:\n${change.previous}\n\nAfter:\n${change.current}`;
}

function buildFeed(meta: FeedMeta, changes: ChangeRecord[]): Feed {
  const updated = changes[0] ? new Date(changes[0].detectedAt) : new Date(0);
  const feed = new Feed({
    title: meta.title,
    id: meta.id,
    link: meta.link,
    copyright: "",
    generator: "PagePulse",
    updated,
  });

  for (const change of changes) {
    feed.addItem({
      title: itemTitle(change),
      id: `${meta.id}#${change.id}`,
      link: meta.link,
      content: itemContent(change),
      date: new Date(change.detectedAt),
    });
  }

  return feed;
}

export type FeedFormat = "rss" | "atom";

/** Render the change log as an RSS 2.0 document. */
export function renderRss(meta: FeedMeta, changes: ChangeRecord[]): string {
  return buildFeed(meta, changes).rss2();
}

/** Render the change log as an Atom 1.0 document. */
export function renderAtom(meta: FeedMeta, changes: ChangeRecord[]): string {
  return buildFeed(meta, changes).atom1();
}

/** Render in whichever format the caller picked. */
export function renderFeed(
  format: FeedFormat,
  meta: FeedMeta,
  changes: ChangeRecord[],
): string {
  return format === "atom" ? renderAtom(meta, changes) : renderRss(meta, changes);
}

const EXTENSION: Record<FeedFormat, string> = { rss: "xml", atom: "atom" };

/**
 * Write one feed file per watcher plus a combined `all` feed into the
 * configured feed directory. Returns the list of paths written, so the CLI can
 * report them.
 */
export async function writeFeeds(
  config: Config,
  store: Store,
  format: FeedFormat = "rss",
): Promise<string[]> {
  await mkdir(config.feedDir, { recursive: true });
  const ext = EXTENSION[format];
  const written: string[] = [];

  for (const watcher of config.watchers) {
    const meta: FeedMeta = {
      title: `PagePulse — ${watcher.name}`,
      id: watcher.url,
      link: watcher.url,
    };
    const path = join(config.feedDir, `${watcher.id}.${ext}`);
    await writeFile(path, renderFeed(format, meta, store.getChanges(watcher.id)), "utf8");
    written.push(path);
  }

  const combinedMeta: FeedMeta = {
    title: "PagePulse — all changes",
    id: "pagepulse:all",
    link: "https://github.com/SciTee/pagepulse",
  };
  const combinedPath = join(config.feedDir, `all.${ext}`);
  await writeFile(combinedPath, renderFeed(format, combinedMeta, store.getAllChanges()), "utf8");
  written.push(combinedPath);

  return written;
}
