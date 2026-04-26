import { fetch } from "undici";
import type { WatcherConfig, WebhookConfig } from "./types.js";
import type { ChangeRecord } from "./store.js";

export interface WebhookPayload {
  watcherId: string;
  name: string;
  url: string;
  previous: string | null;
  current: string;
  detectedAt: string;
}

export interface PostRequest {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string;
}

/** The single HTTP call a notifier makes — injectable so tests stay offline. */
export type Transport = (req: PostRequest) => Promise<{ status: number; ok: boolean }>;

const defaultTransport: Transport = async (req) => {
  const res = await fetch(req.url, {
    method: req.method,
    headers: req.headers,
    body: req.body,
    signal: AbortSignal.timeout(10_000),
  });
  return { status: res.status, ok: res.ok };
};

export interface NotifyOptions {
  transport?: Transport;
  /** How many extra attempts after the first one (default 2). */
  retries?: number;
  /** Base delay between attempts in ms; grows linearly per attempt. */
  retryDelayMs?: number;
  /** Injectable sleep so tests don't actually wait. */
  sleep?: (ms: number) => Promise<void>;
}

const realSleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

function buildRequest(webhook: WebhookConfig, payload: WebhookPayload): PostRequest {
  return {
    url: webhook.url,
    method: webhook.method ?? "POST",
    headers: { "content-type": "application/json", ...(webhook.headers ?? {}) },
    body: JSON.stringify(payload),
  };
}

/**
 * POST the change as a JSON payload to the webhook, retrying a few times on a
 * failed/refused request with a small linear backoff. Returns whether any
 * attempt succeeded.
 */
export async function notify(
  webhook: WebhookConfig,
  payload: WebhookPayload,
  opts: NotifyOptions = {},
): Promise<boolean> {
  const transport = opts.transport ?? defaultTransport;
  const retries = opts.retries ?? 2;
  const retryDelayMs = opts.retryDelayMs ?? 500;
  const sleep = opts.sleep ?? realSleep;
  const req = buildRequest(webhook, payload);

  for (let attempt = 0; ; attempt += 1) {
    try {
      const res = await transport(req);
      if (res.ok) return true;
    } catch {
      // network error — treated the same as a failed response, retry below
    }
    if (attempt >= retries) return false;
    await sleep(retryDelayMs * (attempt + 1));
  }
}

/**
 * Convenience wrapper: build the payload from a watcher + detected change and
 * fire its webhook. Returns null when the watcher has no webhook configured.
 */
export function notifyChange(
  watcher: WatcherConfig,
  change: ChangeRecord,
  opts: NotifyOptions = {},
): Promise<boolean> | null {
  if (!watcher.webhook) return null;
  return notify(
    watcher.webhook,
    {
      watcherId: watcher.id,
      name: watcher.name,
      url: watcher.url,
      previous: change.previous,
      current: change.current,
      detectedAt: change.detectedAt,
    },
    opts,
  );
}
