import * as cheerio from "cheerio";

export interface ExtractOptions {
  selector: string;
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
  return el.text();
}
