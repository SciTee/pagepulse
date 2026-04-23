import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { Store } from "../src/store.js";
import type { WatcherConfig } from "../src/types.js";

const watcher = (id: string): WatcherConfig => ({
  id,
  name: `Watcher ${id}`,
  url: `https://example.com/${id}`,
  selector: "#x",
  interval: 60_000,
});

describe("Store", () => {
  let store: Store;

  beforeEach(() => {
    store = new Store(":memory:");
  });

  afterEach(() => {
    store.close();
  });

  it("returns null for a watcher it has never seen", () => {
    expect(store.getLatestSnapshot("nope")).toBeNull();
  });

  it("records a change and reads back the latest snapshot", () => {
    store.upsertWatcher(watcher("a"));
    const rec = store.recordChange("a", null, "In stock", "2026-04-23T20:00:00.000Z");
    expect(rec.id).toBeGreaterThan(0);
    expect(store.getLatestSnapshot("a")).toBe("In stock");
  });

  it("keeps the change log newest-first and honours the limit", () => {
    store.upsertWatcher(watcher("a"));
    store.recordChange("a", null, "v1", "2026-04-23T20:00:00.000Z");
    store.recordChange("a", "v1", "v2", "2026-04-23T20:05:00.000Z");
    store.recordChange("a", "v2", "v3", "2026-04-23T20:10:00.000Z");

    const all = store.getChanges("a");
    expect(all.map((c) => c.current)).toEqual(["v3", "v2", "v1"]);

    const latest = store.getChanges("a", 1);
    expect(latest).toHaveLength(1);
    expect(latest[0]?.current).toBe("v3");
    expect(latest[0]?.previous).toBe("v2");
  });

  it("combines changes across watchers, newest first", () => {
    store.upsertWatcher(watcher("a"));
    store.upsertWatcher(watcher("b"));
    store.recordChange("a", null, "a1", "2026-04-23T20:00:00.000Z");
    store.recordChange("b", null, "b1", "2026-04-23T20:01:00.000Z");

    const combined = store.getAllChanges();
    expect(combined).toHaveLength(2);
    expect(combined[0]?.watcherId).toBe("b");
    expect(combined[1]?.watcherId).toBe("a");
  });
});
