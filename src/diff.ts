export interface ChangeResult {
  changed: boolean;
  /** The previously stored value, or null on the very first capture. */
  previous: string | null;
  current: string;
}

/**
 * Decide whether the extracted content changed since last time. The first
 * time we ever see a watcher (`previous === null`) counts as a change, so the
 * feed gets an initial "now watching" entry instead of staying empty.
 */
export function detectChange(previous: string | null, current: string): ChangeResult {
  if (previous === null) {
    return { changed: true, previous: null, current };
  }
  return { changed: previous !== current, previous, current };
}
