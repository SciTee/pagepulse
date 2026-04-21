import { describe, it, expect } from "vitest";
import { detectChange, stripIgnored } from "../src/diff.js";

describe("stripIgnored", () => {
  it("removes matches and collapses leftover whitespace", () => {
    expect(stripIgnored("updated at 12:30:01 — price $10", ["\\d{2}:\\d{2}:\\d{2}"])).toBe(
      "updated at — price $10",
    );
  });

  it("returns the text untouched when there are no patterns", () => {
    expect(stripIgnored("hello", undefined)).toBe("hello");
  });
});

describe("detectChange", () => {
  it("counts the first capture as a change", () => {
    const r = detectChange(null, "anything");
    expect(r.changed).toBe(true);
    expect(r.previous).toBeNull();
  });

  it("reports no change when content is identical", () => {
    expect(detectChange("In stock", "In stock").changed).toBe(false);
  });

  it("detects a real change", () => {
    expect(detectChange("In stock", "Out of stock").changed).toBe(true);
  });

  it("ignores volatile noise that matches an ignore pattern", () => {
    const before = "Rendered at 10:31:07 — In stock";
    const after = "Rendered at 14:02:55 — In stock";
    expect(detectChange(before, after, ["\\d{2}:\\d{2}:\\d{2}"]).changed).toBe(false);
  });

  it("still detects a real change alongside ignored noise", () => {
    const before = "Rendered at 10:31:07 — In stock";
    const after = "Rendered at 14:02:55 — Out of stock";
    expect(detectChange(before, after, ["\\d{2}:\\d{2}:\\d{2}"]).changed).toBe(true);
  });
});
