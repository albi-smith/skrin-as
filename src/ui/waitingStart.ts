/**
 * The film Play was pressed on, while Skrin waits to start it.
 *
 * Play asks first: which file, whether it is there (a drive that sleeps takes
 * seconds to say), and on a child's profile whether there is watch time left.
 * The answer used to start the film whenever it came. Play pressed twice put
 * two players on top of each other, and Back from the one started the other;
 * and Play, then Back, started a film seconds later on another page.
 *
 * So one start waits at a time. Another Play takes its place, and leaving
 * where it was pressed drops it. Kept pure so the rules can be tested without
 * a page; `Browse` says when the page is left.
 */
export interface Start {
  /** Whether it is still wanted: asked after every wait. */
  wanted(): boolean;
  /** Its answer is here: true once, if it is still wanted. */
  take(): boolean;
}

export interface WaitingStart {
  /**
   * Play was pressed on `what`. Pressed again on the same thing it is the same
   * start, which opens once, for whichever answer comes first: an answer that
   * got lost must not leave Play dead.
   */
  begin(what: string): Start;
  /** Where it was pressed has been left. True if a start was given up. */
  drop(): boolean;
}

/** `who` is the profile in use: another one is never given what the first asked for. */
export function waitingStart(who: () => number | null): WaitingStart {
  let waiting: { what: string; by: number | null; start: Start } | null = null;
  return {
    begin(what) {
      const by = who();
      if (waiting?.what === what && waiting.by === by) return waiting.start;
      const wanted = () => waiting?.start === start && who() === by;
      const start: Start = {
        wanted,
        take() {
          if (!wanted()) return false;
          waiting = null;
          return true;
        },
      };
      waiting = { what, by, start };
      return start;
    },
    drop() {
      const was = waiting !== null;
      waiting = null;
      return was;
    },
  };
}
