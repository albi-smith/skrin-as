/**
 * mpv can stop for good on a change of sound track: it goes to fetch the new
 * track from where the film is, waits for that data (`paused-for-cache`), and
 * the reader never fetches it. The picture stands still until something seeks.
 * With mpv 0.37 (Ubuntu 24.04's) a few changes in a hundred, whether
 * the person chose the track or Skrin did when the sound output would not open;
 * not seen with the mpv Skrin ships for Windows (0.42).
 *
 * mpv says the same in this state as when it waits for a slow drive, so the
 * sign is the time: held, and not moved, from one look to the next. The cure is
 * a seek to where the film already is, once per change: harmless to a drive
 * that is only slow.
 */

/** Between two looks. A change that goes well is over long before the first. */
export const LOOK_EVERY_MS = 400;
/** Looks after a change; the stop comes within the first half second. */
const LOOKS = 5;

export interface Film {
  /** Held for data? */
  held(): Promise<boolean | null>;
  position(): Promise<number | null>;
  /** Seek to where the film is. */
  nudge(): Promise<void>;
  wait(ms: number): Promise<void>;
}

/** Watch the film after a change of sound track; true when it had to be freed. */
export async function freeStuckSwitch(film: Film): Promise<boolean> {
  let stoodAt: number | null = null;
  for (let i = 0; i < LOOKS; i++) {
    await film.wait(LOOK_EVERY_MS);
    const at = (await film.held()) === true ? await film.position() : null;
    if (at !== null && at === stoodAt) {
      await film.nudge();
      return true;
    }
    stoodAt = at;
  }
  return false;
}
