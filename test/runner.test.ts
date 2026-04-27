import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { runOnce } from "../src/runner.js";
import { Store } from "../src/store.js";
import type { Fetcher } from "../src/fetcher.js";
import type { Config } from "../src/types.js";

const here = dirname(fileURLToPath(import.meta.url));
const fixture = (name: string) => join(here, "fixtures", "extract", name);

describe("runOnce (end to end)", () => {
  let store: Store;
  let dir: string;
  let before = "";
  let after = "";
  let page = "";

  const fetcher: Fetcher = async () => ({ status: 200, ok: true, body: page });

  const config = (feedDir: string): Config => ({
    database: ":memory:",
    feedDir,
    interval: 60_000,
    userAgent: "test",
    watchers: [
      {
        id: "avail",
        name: "Availability",
        url: "https://example.com/widget",
        selector: ".availability",
        interval: 60_000,
      },
    ],
  });

  beforeEach(async () => {
    store = new Store(":memory:");
    dir = await mkdtemp(join(tmpdir(), "pagepulse-e2e-"));
    before = await readFile(fixture("page-before.html"), "utf8");
    after = await readFile(fixture("page-after.html"), "utf8");
    page = before;
  });

  afterEach(async () => {
    store.close();
    await rm(dir, { recursive: true, force: true });
  });

  it("captures, then detects a real change, then settles", async () => {
    const opts = { fetcher, store, notify: false as const, format: "rss" as const };

    // First pass: initial capture counts as a change.
    const first = await runOnce(config(dir), opts);
    expect(first.results[0]?.changed).toBe(true);
    expect(store.getChanges("avail")).toHaveLength(1);

    // Page changes: "In stock" -> "Out of stock".
    page = after;
    const second = await runOnce(config(dir), opts);
    expect(second.results[0]?.changed).toBe(true);
    const log = store.getChanges("avail");
    expect(log).toHaveLength(2);
    expect(log[0]?.current).toBe("Out of stock");

    // Feeds on disk reflect the change.
    const feed = await readFile(join(dir, "avail.xml"), "utf8");
    expect(feed).toContain("Out of stock");
    const combined = await readFile(join(dir, "all.xml"), "utf8");
    expect(combined).toContain("Out of stock");

    // Nothing new: no further change recorded.
    const third = await runOnce(config(dir), opts);
    expect(third.results[0]?.changed).toBe(false);
    expect(store.getChanges("avail")).toHaveLength(2);
  });

  it("captures a failed fetch as an error result without throwing", async () => {
    const failing: Fetcher = async () => ({ status: 503, ok: false, body: "" });
    const summary = await runOnce(config(dir), { fetcher: failing, store, notify: false });
    expect(summary.results[0]?.changed).toBe(false);
    expect(summary.results[0]?.error).toContain("503");
    expect(store.getChanges("avail")).toHaveLength(0);
  });
});
