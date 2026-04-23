/**
 * Collapse runs of whitespace into single spaces and trim the ends. Without
 * this, re-indented HTML or a stray newline would look like a "change" every
 * time the page is fetched.
 *
 * Non-breaking spaces (&nbsp;, U+00A0) are treated as ordinary whitespace —
 * pages are full of them and otherwise they read as a phantom change.
 */
export function normalizeText(input: string): string {
  return input
    .replace(/\u00a0/g, " ")
    .replace(/[ \t\r\n]+/g, " ")
    .trim();
}
