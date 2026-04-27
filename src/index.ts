#!/usr/bin/env node
import { Command } from "commander";
import { loadConfig, ConfigError } from "./config.js";
import { runOnce, watch, type RunSummary } from "./runner.js";
import type { FeedFormat } from "./feed.js";

const program = new Command();

program
  .name("pagepulse")
  .description("Turn any web page into an RSS/Atom feed by watching it for changes.")
  .version("0.0.0");

interface RunCliOptions {
  config: string;
  format: string;
  notify: boolean;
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

program.parseAsync().catch((err: unknown) => {
  if (err instanceof ConfigError) {
    console.error(err.message);
  } else {
    console.error(err instanceof Error ? err.message : String(err));
  }
  process.exit(1);
});
