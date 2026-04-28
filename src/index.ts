#!/usr/bin/env node
import { writeFile, access, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { Command } from "commander";
import { loadConfig, ConfigError } from "./config.js";
import { runOnce, watch, type RunSummary } from "./runner.js";
import { Store } from "./store.js";
import type { FeedFormat } from "./feed.js";

const CONFIG_TEMPLATE = `# pagepulse.yaml — see https://github.com/SciTee/pagepulse
database: ./data/pagepulse.db
feedDir: ./feeds
interval: 1h
userAgent: "PagePulse/0.1 (+https://github.com/SciTee/pagepulse)"

watchers:
  - id: example
    name: "Something worth watching"
    url: https://example.com/
    # CSS selector for the part of the page that matters.
    selector: "#content"
    # attr: data-price        # read an attribute instead of the text
    # interval: 30m           # override the global interval
    # ignore:                 # regexes stripped before comparing
    #   - "\\\\d{2}:\\\\d{2}:\\\\d{2}"
    # webhook:
    #   url: https://example.com/hook
`;

const program = new Command();

program
  .name("pagepulse")
  .description("Turn any web page into an RSS/Atom feed by watching it for changes.")
  .version("0.1.0");

interface RunCliOptions {
  config: string;
  format: string;
  notify: boolean;
}

function truncate(value: string, max = 70): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

function reportRun(summary: RunSummary): void {
  for (const result of summary.results) {
    const status = result.error
      ? `! ${result.error}`
      : result.changed
        ? "changed"
        : "no change";
    console.log(`  ${result.id}: ${status}`);
  }
  const changed = summary.results.filter((r) => r.changed).length;
  console.log(`${changed} change(s); wrote ${summary.feeds.length} feed file(s).`);
}

program
  .command("run")
  .description("run a single pass over all watchers and update the feeds")
  .option("-c, --config <path>", "path to the config file", "pagepulse.yaml")
  .option("-f, --format <format>", "feed format: rss or atom", "rss")
  .option("--no-notify", "do not fire webhooks for this run")
  .action(async (opts: RunCliOptions) => {
    const config = await loadConfig(opts.config);
    const summary = await runOnce(config, {
      format: opts.format as FeedFormat,
      notify: opts.notify,
    });
    reportRun(summary);
  });

program
  .command("watch")
  .description("keep polling watchers on their interval and update feeds")
  .option("-c, --config <path>", "path to the config file", "pagepulse.yaml")
  .option("-f, --format <format>", "feed format: rss or atom", "rss")
  .option("--no-notify", "do not fire webhooks")
  .action(async (opts: RunCliOptions) => {
    const config = await loadConfig(opts.config);
    const controller = new AbortController();
    const stop = (): void => {
      console.log("\nShutting down — finishing the current pass…");
      controller.abort();
    };
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);

    console.log(`Watching ${config.watchers.length} page(s). Press Ctrl+C to stop.`);
    await watch(config, {
      format: opts.format as FeedFormat,
      notify: opts.notify,
      signal: controller.signal,
      onPass: reportRun,
    });
  });

program
  .command("init")
  .description("write a starter pagepulse.yaml you can edit")
  .argument("[path]", "where to write the config", "pagepulse.yaml")
  .action(async (path: string) => {
    const exists = await access(path).then(
      () => true,
      () => false,
    );
    if (exists) {
      console.error(`${path} already exists — not overwriting.`);
      process.exit(1);
    }
    await writeFile(path, CONFIG_TEMPLATE, "utf8");
    console.log(`Wrote ${path}. Edit the watchers, then run: pagepulse run`);
  });

program
  .command("list")
  .description("show configured watchers and their last detected change")
  .option("-c, --config <path>", "path to the config file", "pagepulse.yaml")
  .action(async (opts: { config: string }) => {
    const config = await loadConfig(opts.config);
    if (config.database !== ":memory:") await mkdir(dirname(config.database), { recursive: true });
    const store = new Store(config.database);
    try {
      for (const watcher of config.watchers) {
        const last = store.getChanges(watcher.id, 1)[0];
        const summary = last
          ? `${last.detectedAt} — ${truncate(last.current)}`
          : "no changes yet";
        console.log(`${watcher.id}  (${watcher.url})`);
        console.log(`   ${summary}`);
      }
    } finally {
      store.close();
    }
  });

program.parseAsync().catch((err: unknown) => {
  if (err instanceof ConfigError) {
    console.error(err.message);
  } else {
    console.error(err instanceof Error ? err.message : String(err));
  }
  process.exit(1);
});
