/**
 * Whether this page is behind mpv's own window (Linux: overlay.ts photographs
 * it for mpv to draw). A desktop may give a covered window no frames at all:
 * `requestAnimationFrame` never fires and an animation stands at its start, so
 * the panels beside the film faded in from nothing and stayed there. While
 * this is so, nothing moves and nothing waits for a frame.
 */
let covered = false;
const listeners = new Set<() => void>();

export const noTicks = (): boolean => covered;

export function setNoTicks(on: boolean): void {
  if (covered === on) return;
  covered = on;
  for (const l of listeners) l();
}

export function onNoTicksChange(listener: () => void): void {
  listeners.add(listener);
}

/** Run `then` once what was just changed is drawn; at once where no frame comes. */
export function onceDrawn(then: () => void): void {
  if (covered) window.setTimeout(then, 0);
  else requestAnimationFrame(() => requestAnimationFrame(then));
}
