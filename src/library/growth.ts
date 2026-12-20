/**
 * "The library has more in it than a moment ago", said while a scan is still
 * running, so Home can show a title the moment it has a name instead of when
 * the whole scan (minutes on a first evening, longer on a network drive) ends.
 *
 * Measured on a first run (notes/research/FIRST-EVENING-BASELINE.md): the first
 * title was in the database about 10 s after the Scan press and on Home 12 s
 * after, because a timer read it every four seconds on the first run and
 * nothing read it at all on a startup scan or a folder added later. One
 * notice, throttled, for all three.
 *
 * Kept apart from pipeline.ts so a screen and the mock backend can hear it
 * (or say it) without importing the whole pipeline.
 */

/** At most one notice a second: Home reads the whole library each time. */
export const GROWTH_EVERY_MS = 1000;
/** ...and never less than a second apart per thousand titles, to this much at most. */
const GROWTH_EVERY_MAX_MS = 5000;

let every = GROWTH_EVERY_MS;

/**
 * How big the library is now, so a big one is read less often: a read of 2000
 * titles took about 45 ms at the bridge with two more beside it (measured
 * 2026-12-20), and a weak box takes several times that. A second for up to a
 * thousand titles, two for two thousand, five at most; the last change is
 * always shown, a moment later.
 */
export function sizeOfLibrary(titles: number): void {
  every = Math.min(GROWTH_EVERY_MAX_MS, Math.max(GROWTH_EVERY_MS, titles));
}

const listeners = new Set<() => void>();
let last = -Infinity;
let timer: ReturnType<typeof setTimeout> | null = null;

function tell(): void {
  last = performance.now();
  for (const listener of [...listeners]) listener();
}

/**
 * Something was added that Home can show. Told at once when the last notice
 * was a second ago or more, otherwise once, when the second is up.
 */
export function libraryGrew(): void {
  if (timer !== null) return;
  // A monotonic clock: the wall clock can be set back by an hour (R27-05).
  const wait = every - (performance.now() - last);
  if (wait <= 0) {
    tell();
    return;
  }
  timer = setTimeout(() => {
    timer = null;
    tell();
  }, wait);
}

/** Hear the library grow. Returns the way to stop. */
export function onLibraryGrew(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * "Latest start wins" for reads that can overlap: `begin()` returns a check
 * that is true only while no later read has begun. A read that finds its check
 * false drops its answer, so an older list never covers a newer one (R27-06).
 */
export function latestRead(): { begin: () => () => boolean } {
  let n = 0;
  return {
    begin() {
      const mine = ++n;
      return () => mine === n;
    },
  };
}
