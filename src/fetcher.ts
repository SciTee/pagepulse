import { fetch } from "undici";

export interface FetchResult {
  status: number;
  ok: boolean;
  body: string;
}

export interface FetchOptions {
  userAgent?: string;
  timeoutMs?: number;
}

// The whole HTTP surface the rest of the app depends on, kept deliberately
// small so tests can hand in a fake fetcher and never touch the network.
export type Fetcher = (url: string, opts?: FetchOptions) => Promise<FetchResult>;

export const httpFetcher: Fetcher = async (url, opts = {}) => {
  const res = await fetch(url, {
    headers: opts.userAgent ? { "user-agent": opts.userAgent } : undefined,
    signal: AbortSignal.timeout(opts.timeoutMs ?? 15_000),
  });
  const body = await res.text();
  return { status: res.status, ok: res.ok, body };
};
