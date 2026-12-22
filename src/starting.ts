/**
 * The start screen (`#starting` in index.html): shown only by a start that takes
 * long, and what it is waiting for. Each step goes into the log as it begins too
 * (`startup.rs`), so a start that hangs leaves the name of the step it hung on.
 */
import { invoke } from '@tauri-apps/api/core';

/** `what` begins now: on the start screen, in words a person can read, and in the log. */
export function startStep(what: string): void {
  const line = document.getElementById('starting-step');
  if (line) line.textContent = what;
  void invoke('start_step', { what: `page: ${what}` }).catch(() => undefined);
}

/** The first view is on screen: the start is over. */
export function startDrawn(): void {
  const screen = document.getElementById('starting');
  if (!screen) return;
  // Taken away, not hidden: an interface that later fails must not say "starting".
  screen.remove();
  void invoke('start_step', { what: 'drawn' }).catch(() => undefined);
}
