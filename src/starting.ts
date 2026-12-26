/**
 * The start screen (`#starting` in index.html): shown only by a start that takes
 * long, and what it is waiting for. Each step goes into the log as it begins too
 * (`startup.rs`), so a start that hangs leaves the name of the step it hung on.
 *
 * The start is over when the first view has something to show, not when it is
 * mounted: Home draws nothing until its lists have come, and an answer that
 * never came was a dark page for good, with nothing in the log.
 */
import { invoke } from '@tauri-apps/api/core';
import { capabilitiesNow } from './capabilities';

/** When a start still going says so, in ms after the page began. */
const SAY_AT = [5_000, 20_000, 60_000, 300_000];
/** A page that has drawn and is given no frame for this long is not being shown. */
const NO_FRAME_MS = 5_000;

/** What has been asked and not answered yet, in words a person can read. */
const unanswered = new Set<string>();
let heard = 0;
let over = false;
let timers: number[] = [];

function log(what: string): void {
  void invoke('start_step', { what }).catch(() => undefined);
}

function show(what: string): void {
  const line = document.getElementById('starting-step');
  if (line) line.textContent = what;
}

function sayWaiting(afterMs: number): void {
  const what = [...unanswered].join(', ');
  if (what) show(`Waiting for ${what}`);
  log(`page: not up after ${afterMs / 1000} s; waiting for ${what || 'nothing it asked for'}`);
}

/** The page runs: from here a start that takes long says what holds it. */
export function startBegins(): void {
  timers = SAY_AT.map((ms) => window.setTimeout(() => sayWaiting(ms), ms));
}

/** `what` begins now: on the start screen, in words a person can read, and in the log. */
export function startStep(what: string): void {
  show(what);
  log(`page: ${what}`);
}

/** `answer` is something the first view cannot do without. */
export function startAsks<T>(what: string, answer: Promise<T>): Promise<T> {
  if (over) return answer;
  unanswered.add(what);
  const done = () => {
    unanswered.delete(what);
    // How many answers have come: Android tells a slow start from one that stands
    // still by it, without the page having to say so (OpeningPage.kt).
    const screen = document.getElementById('starting');
    if (screen) screen.dataset.heard = String(++heard);
  };
  answer.then(done, done);
  return answer;
}

/** Home is there but has nothing to show yet: the words go over it. */
export function startBehindHome(): void {
  document.getElementById('starting')?.classList.add('over-home');
}

/** The first view is on screen: the start is over. */
export function startDrawn(): void {
  if (over) return;
  over = true;
  timers.forEach((id) => window.clearTimeout(id));
  // Taken away, not hidden: an interface that later fails must not say "starting".
  document.getElementById('starting')?.remove();
  log('drawn');
  // Frames are only asked for where they are shown. The second one means the
  // first was taken.
  const none = window.setTimeout(() => {
    if (!document.hidden) log(`page: drawn, but no frame asked for in ${NO_FRAME_MS / 1000} s`);
  }, NO_FRAME_MS);
  requestAnimationFrame(() => requestAnimationFrame(() => window.clearTimeout(none)));
  window.setTimeout(() => void lookAtScreen(), NO_FRAME_MS);
}

/**
 * Android: a page can have drawn and its window still be black, which only
 * Android can tell. Once more if so, to say whether it passed by itself.
 */
async function lookAtScreen(again = false): Promise<void> {
  if (capabilitiesNow()?.engine !== 'media3' || document.hidden) return;
  // A film is on a surface of its own, behind a page with nothing on it.
  if (document.querySelector('.player')) return;
  const { shows } = await invoke<{ shows: string | null }>('plugin:media3|on_screen').catch((e) => ({
    shows: `not told: ${String(e)}`,
  }));
  if (shows === null) return;
  log(`page: on the screen: ${shows}`);
  if (!again && shows !== 'a picture') window.setTimeout(() => void lookAtScreen(true), 15_000);
}
