import { fetch } from "undici";
import type { WebhookConfig } from "./types.js";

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
}

function buildRequest(webhook: WebhookConfig, payload: WebhookPayload): PostRequest {
  return {
    url: webhook.url,
    method: webhook.method ?? "POST",
    headers: { "content-type": "application/json", ...(webhook.headers ?? {}) },
    body: JSON.stringify(payload),
  };
}

/** POST the change as a JSON payload to the watcher's webhook. */
export async function notify(
  webhook: WebhookConfig,
  payload: WebhookPayload,
  opts: NotifyOptions = {},
): Promise<boolean> {
  const transport = opts.transport ?? defaultTransport;
  const res = await transport(buildRequest(webhook, payload));
  return res.ok;
}
