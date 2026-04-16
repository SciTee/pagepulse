import { readFile } from "node:fs/promises";
import { parse as parseYaml } from "yaml";
import type { Config, WatcherConfig } from "./types.js";

const DEFAULT_INTERVAL_MS = 60 * 60 * 1000; // 1h
const DEFAULT_DATABASE = "./data/pagepulse.db";
const DEFAULT_FEED_DIR = "./feeds";
const DEFAULT_USER_AGENT = "PagePulse/0.1 (+https://github.com/SciTee/pagepulse)";

// The shape we expect straight out of YAML, before normalization. Everything
// is optional here — turning a loose object into a real Config is this module's
// job.
interface RawWebhook {
  url?: string;
  method?: string;
  headers?: Record<string, string>;
}

interface RawWatcher {
  id?: string;
  name?: string;
  url?: string;
  selector?: string;
  attr?: string;
  interval?: string | number;
  ignore?: string[];
  webhook?: RawWebhook;
}

interface RawConfig {
  database?: string;
  feedDir?: string;
  interval?: string | number;
  userAgent?: string;
  watchers?: RawWatcher[];
}

/** Parse a duration like "30m", "2h", "90s" (or a plain number of ms) into ms. */
export function parseDuration(value: string | number): number {
  if (typeof value === "number") return value;
  const match = /^(\d+)\s*(s|m|h)?$/.exec(value.trim());
  if (!match) throw new Error(`invalid duration: "${value}"`);
  const amount = Number(match[1]);
  const unit = match[2] ?? "s";
  const factor = unit === "h" ? 3_600_000 : unit === "m" ? 60_000 : 1000;
  return amount * factor;
}

function normalizeWatcher(raw: RawWatcher, defaultInterval: number): WatcherConfig {
  return {
    id: raw.id ?? "",
    name: raw.name ?? raw.id ?? "",
    url: raw.url ?? "",
    selector: raw.selector ?? "",
    attr: raw.attr,
    interval: raw.interval != null ? parseDuration(raw.interval) : defaultInterval,
    ignore: raw.ignore,
    webhook: raw.webhook?.url
      ? {
          url: raw.webhook.url,
          method: raw.webhook.method === "PUT" ? "PUT" : "POST",
          headers: raw.webhook.headers,
        }
      : undefined,
  };
}

export function normalizeConfig(raw: RawConfig): Config {
  const interval = raw.interval != null ? parseDuration(raw.interval) : DEFAULT_INTERVAL_MS;
  return {
    database: raw.database ?? DEFAULT_DATABASE,
    feedDir: raw.feedDir ?? DEFAULT_FEED_DIR,
    interval,
    userAgent: raw.userAgent ?? DEFAULT_USER_AGENT,
    watchers: (raw.watchers ?? []).map((w) => normalizeWatcher(w, interval)),
  };
}

/** Thrown when a config is structurally fine but semantically invalid. */
export class ConfigError extends Error {
  readonly issues: string[];
  constructor(issues: string[]) {
    super(`invalid config:\n  - ${issues.join("\n  - ")}`);
    this.name = "ConfigError";
    this.issues = issues;
  }
}

function isHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

/** Collect every problem with a config so the user can fix them in one go. */
export function validateConfig(config: Config): void {
  const issues: string[] = [];

  if (config.watchers.length === 0) {
    issues.push("no watchers defined — add at least one entry under 'watchers'");
  }

  const seen = new Set<string>();
  config.watchers.forEach((w, i) => {
    const where = w.id ? `watcher "${w.id}"` : `watcher #${i + 1}`;
    if (!w.id) issues.push(`${where} is missing 'id'`);
    else if (seen.has(w.id)) issues.push(`duplicate watcher id "${w.id}"`);
    else seen.add(w.id);

    if (!w.url) issues.push(`${where} is missing 'url'`);
    else if (!isHttpUrl(w.url)) issues.push(`${where} has an invalid url: "${w.url}"`);

    if (!w.selector) issues.push(`${where} is missing 'selector'`);
    if (!Number.isFinite(w.interval) || w.interval <= 0)
      issues.push(`${where} has a non-positive interval`);

    for (const pattern of w.ignore ?? []) {
      try {
        new RegExp(pattern);
      } catch {
        issues.push(`${where} has an invalid ignore pattern: ${pattern}`);
      }
    }

    if (w.webhook && !isHttpUrl(w.webhook.url))
      issues.push(`${where} has an invalid webhook url: "${w.webhook.url}"`);
  });

  if (issues.length > 0) throw new ConfigError(issues);
}

export async function loadConfig(path: string): Promise<Config> {
  const text = await readFile(path, "utf8");
  const raw = (parseYaml(text) ?? {}) as RawConfig;
  const config = normalizeConfig(raw);
  validateConfig(config);
  return config;
}
