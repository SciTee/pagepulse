import * as cheerio from "cheerio";
import { normalizeText } from "./normalize.js";

export interface ExtractOptions {
  selector: string;
  /** When set, read this attribute of the matched element instead of its text. */
  attr?: string;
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
