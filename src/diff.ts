import { normalizeText } from "./normalize.js";

export interface ChangeResult {
  changed: boolean;
  /** The previously stored value, or null on the very first capture. */
  previous: string | null;
  current: string;
}

/**
 * Remove volatile substrings (matched by the given regex sources) before
 * comparing — think clock-like timestamps, CSRF tokens or "X people viewing".
 * Whitespace left behind by the removal is collapsed so it doesn't itself
 * count as a difference. Invalid patterns are skipped rather than thrown,
 * because the config layer has already validated them.
 */
export function stripIgnored(text: string, patterns: string[] | undefined): string {
  if (!patterns || patterns.length === 0) return text;
  let out = text;
  for (const pattern of patterns) {
    try {
      out = out.replace(new RegExp(pattern, "g"), "");
    } catch {
      // ignore an unparseable pattern here; validateConfig reports it
    }
  }
  return normalizeText(out);
}

/**
 * Decide whether the extracted content changed since last time, ignoring any
 * volatile noise. The first time we ever see a watcher (`previous === null`)
 * counts as a change, so the feed gets an initial "now watching" entry instead
 * of staying empty.
 */
export function detectChange(
  previous: string | null,
  current: string,
  ignore?: string[],
): ChangeResult {
  if (previous === null) {
    return { changed: true, previous: null, current };
  }
  const changed = stripIgnored(previous, ignore) !== stripIgnored(current, ignore);
  return { changed, previous, current };
}
