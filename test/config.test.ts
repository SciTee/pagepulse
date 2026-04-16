import { describe, it, expect } from "vitest";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  ConfigError,
  loadConfig,
  normalizeConfig,
  parseDuration,
  validateConfig,
} from "../src/config.js";

const here = dirname(fileURLToPath(import.meta.url));
const fixture = (name: string) => join(here, "fixtures", "config", name);

describe("parseDuration", () => {
  it("understands s/m/h suffixes", () => {
    expect(parseDuration("90s")).toBe(90_000);
    expect(parseDuration("30m")).toBe(1_800_000);
    expect(parseDuration("2h")).toBe(7_200_000);
  });

  it("treats a bare number as milliseconds", () => {
    expect(parseDuration(500)).toBe(500);
  });

  it("rejects garbage", () => {
    expect(() => parseDuration("soon")).toThrow();
  });
});

describe("normalizeConfig", () => {
  it("fills defaults and inherits the global interval", () => {
    const cfg = normalizeConfig({
      watchers: [{ id: "a", url: "https://example.com", selector: "#x" }],
    });
    expect(cfg.database).toBe("./data/pagepulse.db");
    expect(cfg.feedDir).toBe("./feeds");
    expect(cfg.interval).toBe(3_600_000);
    expect(cfg.watchers[0]?.interval).toBe(3_600_000);
    expect(cfg.watchers[0]?.name).toBe("a");
  });

  it("lets a watcher override the interval", () => {
    const cfg = normalizeConfig({
      interval: "1h",
      watchers: [{ id: "a", url: "https://example.com", selector: "#x", interval: "5m" }],
    });
    expect(cfg.watchers[0]?.interval).toBe(300_000);
  });
});

describe("validateConfig", () => {
  it("accepts a well-formed config", () => {
    const cfg = normalizeConfig({
      watchers: [{ id: "a", url: "https://example.com", selector: "#x" }],
    });
    expect(() => validateConfig(cfg)).not.toThrow();
  });

  it("reports every problem at once", () => {
    const cfg = normalizeConfig({
      watchers: [
        { selector: "" },
        { id: "dup", url: "not-a-url", selector: ".x" },
        { id: "dup", url: "https://example.com", selector: ".y", ignore: ["(unclosed"] },
      ],
    });
    try {
      validateConfig(cfg);
      expect.unreachable("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(ConfigError);
      const issues = (err as ConfigError).issues;
      expect(issues.some((m) => m.includes("missing 'id'"))).toBe(true);
      expect(issues.some((m) => m.includes("missing 'url'"))).toBe(true);
      expect(issues.some((m) => m.includes("invalid url"))).toBe(true);
      expect(issues.some((m) => m.includes("duplicate watcher id"))).toBe(true);
      expect(issues.some((m) => m.includes("invalid ignore pattern"))).toBe(true);
    }
  });
});

describe("loadConfig", () => {
  it("loads a valid file from disk", async () => {
    const cfg = await loadConfig(fixture("valid.yaml"));
    expect(cfg.watchers).toHaveLength(2);
    expect(cfg.watchers[0]?.interval).toBe(1_800_000);
    expect(cfg.watchers[1]?.interval).toBe(cfg.interval);
  });

  it("rejects an invalid file", async () => {
    await expect(loadConfig(fixture("invalid.yaml"))).rejects.toBeInstanceOf(ConfigError);
  });
});
