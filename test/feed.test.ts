import { describe, it, expect } from "vitest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderRss, renderAtom, writeFeeds } from "../src/feed.js";
import { Store } from "../src/store.js";
import type { ChangeRecord } from "../src/store.js";
import type { Config } from "../src/types.js";

const meta = { title: "Test feed", id: "https://example.com/", link: "https://example.com/" };

const changes: ChangeRecord[] = [
  {
    id: 2,
    watcherId: "a",
    previous: "In stock",
    current: "Out of stock",
    detectedAt: "2026-04-25T12:00:00.000Z",
  },
  {
    id: 1,
    watcherId: "a",
    previous: null,
    current: "In stock",
    detectedAt: "2026-04-25T10:00:00.000Z",
  },
];

describe("renderRss", () => {
  it("produces a well-formed RSS document with the changes", () => {
    const xml = renderRss(meta, changes);
    expect(xml).toContain("<?xml");
    expect(xml).toContain("<rss");
    expect(xml).toContain("Changed: Out of stock");
    expect(xml).toContain("New: In stock");
    expect(xml).toContain("In stock");
  });

  it("still renders a valid feed with no changes", () => {
    const xml = renderRss(meta, []);
    expect(xml).toContain("<rss");
    expect(xml).not.toContain("<item>");
  });
});

describe("renderAtom", () => {
  it("produces an Atom document", () => {
    const xml = renderAtom(meta, changes);
    expect(xml).toContain("<feed");
    expect(xml).toContain("http://www.w3.org/2005/Atom");
    expect(xml).toContain("Changed: Out of stock");
  });
});

describe("writeFeeds", () => {
  it("writes a per-watcher feed and a combined feed", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pagepulse-feed-"));
    const store = new Store(":memory:");
    try {
      const config: Config = {
        database: ":memory:",
        feedDir: dir,
        interval: 60_000,
        userAgent: "test",
        watchers: [
          { id: "a", name: "Alpha", url: "https://example.com/a", selector: "#x", interval: 60_000 },
        ],
      };
      store.upsertWatcher(config.watchers[0]!);
      store.recordChange("a", null, "In stock", "2026-04-25T10:00:00.000Z");
      store.recordChange("a", "In stock", "Out of stock", "2026-04-25T12:00:00.000Z");

      const written = await writeFeeds(config, store, "rss");
      expect(written).toHaveLength(2);

      const perWatcher = await readFile(join(dir, "a.xml"), "utf8");
      expect(perWatcher).toContain("Out of stock");

      const combined = await readFile(join(dir, "all.xml"), "utf8");
      expect(combined).toContain("Out of stock");
    } finally {
      store.close();
      await rm(dir, { recursive: true, force: true });
    }
  });
});
