import fetch from "node-fetch";

export interface FetchResult {
  status: number;
  ok: boolean;
  body: string;
}

export interface FetchOptions {
  userAgent?: string;
}

// The whole HTTP surface the rest of the app depends on, kept deliberately
// small so tests can hand in a fake fetcher and never touch the network.
export type Fetcher = (url: string, opts?: FetchOptions) => Promise<FetchResult>;

export const httpFetcher: Fetcher = async (url, opts = {}) => {
  const res = await fetch(url, {
    headers: opts.userAgent ? { "user-agent": opts.userAgent } : undefined,
    redirect: "follow",
  });
  const body = await res.text();
  return { status: res.status, ok: res.ok, body };
};
