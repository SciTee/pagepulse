import * as cheerio from "cheerio";

export interface ExtractOptions {
  selector: string;
  /** When set, read this attribute of the matched element instead of its text. */
  attr?: string;
}

/**
 * Collapse runs of whitespace into single spaces and trim the ends. Without
 * this, re-indented HTML or a stray newline would look like a "change" every
 * time the page is fetched.
 */
export function normalizeText(input: string): string {
  // Treat non-breaking spaces (&nbsp;, U+00A0) like ordinary whitespace —
  // pages are full of them and otherwise they read as a phantom change.
  return input
    .replace(/\u00a0/g, " ")
    .replace(/[ \t\r\n]+/g, " ")
    .trim();
}

/**
 * Pull the text of the first element matching `selector` out of an HTML
 * document. Returns an empty string when nothing matches, so a selector that
 * suddenly stops matching reads as "content went away" rather than crashing.
 */
export function extract(html: string, options: ExtractOptions): string {
  const $ = cheerio.load(html);
  const el = $(options.selector).first();
  if (el.length === 0) return "";
  const raw = options.attr ? (el.attr(options.attr) ?? "") : el.text();
  return normalizeText(raw);
}
