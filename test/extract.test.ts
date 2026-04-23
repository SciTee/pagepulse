import { describe, it, expect, beforeAll } from "vitest";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { extract } from "../src/extract.js";
import { normalizeText } from "../src/normalize.js";

const here = dirname(fileURLToPath(import.meta.url));
const fixture = (name: string) => join(here, "fixtures", "extract", name);

let before = "";
let after = "";

beforeAll(async () => {
  before = await readFile(fixture("page-before.html"), "utf8");
  after = await readFile(fixture("page-after.html"), "utf8");
});

describe("normalizeText", () => {
  it("collapses whitespace and trims", () => {
    expect(normalizeText("  a \n\t b   c ")).toBe("a b c");
  });

  it("treats non-breaking spaces as whitespace", () => {
    expect(normalizeText("price:  $19.99")).toBe("price: $19.99");
  });
});

describe("extract", () => {
  it("reads the text of the matched element, normalized", () => {
    expect(extract(before, { selector: "#price" })).toBe("$19.99");
    expect(extract(after, { selector: "#price" })).toBe("$24.99");
  });

  it("reads an attribute when asked", () => {
    expect(extract(before, { selector: "#price", attr: "data-price" })).toBe("19.99");
    expect(extract(after, { selector: "#price", attr: "data-price" })).toBe("24.99");
  });

  it("picks up the real availability change", () => {
    expect(extract(before, { selector: ".availability" })).toBe("In stock");
    expect(extract(after, { selector: ".availability" })).toBe("Out of stock");
  });

  it("returns empty string when the selector matches nothing", () => {
    expect(extract(before, { selector: ".does-not-exist" })).toBe("");
  });
});
