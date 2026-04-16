// Core domain types shared across the app.
//
// These describe the config *after* it has been loaded and normalized:
// durations like "30m" from the YAML are turned into milliseconds, and
// defaults have already been filled in.

export interface WebhookConfig {
  url: string;
  method?: "POST" | "PUT";
  headers?: Record<string, string>;
}

export interface WatcherConfig {
  /** Stable identifier, used for storage and feed file names. */
  id: string;
  /** Human-readable label shown in feeds and `pagepulse list`. */
  name: string;
  url: string;
  /** CSS selector picking the part of the page that matters. */
  selector: string;
  /** Read this attribute instead of the element's text, when set. */
  attr?: string;
  /** Poll interval in milliseconds (used by `watch`). */
  interval: number;
  /** Regex sources removed from extracted text before comparing. */
  ignore?: string[];
  webhook?: WebhookConfig;
}

export interface Config {
  /** Path to the SQLite database file. */
  database: string;
  /** Directory the generated feeds are written to. */
  feedDir: string;
  /** Default poll interval in milliseconds. */
  interval: number;
  userAgent: string;
  watchers: WatcherConfig[];
}
