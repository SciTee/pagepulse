import { describe, it, expect } from "vitest";
import { notify, notifyChange } from "../src/notify.js";
import type { PostRequest, Transport } from "../src/notify.js";
import type { ChangeRecord } from "../src/store.js";
import type { WatcherConfig, WebhookConfig } from "../src/types.js";

const webhook: WebhookConfig = { url: "https://hooks.example.com/x", method: "POST" };

const payload = {
  watcherId: "a",
  name: "Alpha",
  url: "https://example.com/a",
  previous: "In stock",
  current: "Out of stock",
  detectedAt: "2026-04-26T11:00:00.000Z",
};

const noWait = () => Promise.resolve();

describe("notify", () => {
  it("posts the payload as JSON with the right method and headers", async () => {
    const seen: PostRequest[] = [];
    const transport: Transport = async (req) => {
      seen.push(req);
      return { status: 200, ok: true };
    };

    const ok = await notify(webhook, payload, { transport });

    expect(ok).toBe(true);
    expect(seen).toHaveLength(1);
    expect(seen[0]?.method).toBe("POST");
    expect(seen[0]?.headers["content-type"]).toBe("application/json");
    expect(JSON.parse(seen[0]!.body)).toEqual(payload);
  });

  it("merges custom headers", async () => {
    let captured: PostRequest | undefined;
    const transport: Transport = async (req) => {
      captured = req;
      return { status: 204, ok: true };
    };
    await notify({ ...webhook, headers: { Authorization: "Bearer t" } }, payload, { transport });
    expect(captured?.headers.Authorization).toBe("Bearer t");
  });

  it("retries on failure and succeeds", async () => {
    let calls = 0;
    const transport: Transport = async () => {
      calls += 1;
      if (calls < 3) return { status: 500, ok: false };
      return { status: 200, ok: true };
    };
    const ok = await notify(webhook, payload, { transport, retries: 3, sleep: noWait });
    expect(ok).toBe(true);
    expect(calls).toBe(3);
  });

  it("gives up after exhausting retries", async () => {
    let calls = 0;
    const transport: Transport = async () => {
      calls += 1;
      throw new Error("connection refused");
    };
    const ok = await notify(webhook, payload, { transport, retries: 2, sleep: noWait });
    expect(ok).toBe(false);
    expect(calls).toBe(3); // first attempt + 2 retries
  });
});

describe("notifyChange", () => {
  const change: ChangeRecord = {
    id: 1,
    watcherId: "a",
    previous: "In stock",
    current: "Out of stock",
    detectedAt: "2026-04-26T11:00:00.000Z",
  };

  it("returns null when the watcher has no webhook", () => {
    const watcher: WatcherConfig = {
      id: "a",
      name: "Alpha",
      url: "https://example.com/a",
      selector: "#x",
      interval: 60_000,
    };
    expect(notifyChange(watcher, change)).toBeNull();
  });

  it("builds the payload from the watcher and change", async () => {
    let captured: PostRequest | undefined;
    const transport: Transport = async (req) => {
      captured = req;
      return { status: 200, ok: true };
    };
    const watcher: WatcherConfig = {
      id: "a",
      name: "Alpha",
      url: "https://example.com/a",
      selector: "#x",
      interval: 60_000,
      webhook,
    };
    const result = await notifyChange(watcher, change, { transport });
    expect(result).toBe(true);
    expect(JSON.parse(captured!.body)).toMatchObject({
      watcherId: "a",
      name: "Alpha",
      current: "Out of stock",
    });
  });
});
