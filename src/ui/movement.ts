/**
 * Movement (GitHub #39, round 20 M): a short fade when a title's page opens or
 * closes, and a fade with a slide from the right when a panel beside the film
 * opens or closes. The owner picked these from a draft (2026-12-19); the
 * card's lift along a row stays as it was (120 ms).
 *
 * Movement is **off** for the system's "reduce motion", for the Light look, and
 * with the one switch in Settings; and behind mpv's own window, where nothing
 * would move (noTicks.ts). All of it comes down to one root attribute,
 * `data-motion='on'|'off'`, which `movement.css` and the card rules in `ui.css`
 * read and nothing else.
 *
 * Never delays a key press: focus and the screens themselves change at the
 * key, as before. Opening is a CSS animation on the new element; closing is a
 * copy of the leaving element left behind for a moment (`leaveBehind`), so the
 * real one is gone, and the ring already elsewhere, at the press. Nothing
 * waits for an animation to end.
 */
import { useLayoutEffect, type RefObject } from 'react';
import { getSetting, setSetting } from '../metadata/api';
import { isLightLook, onLookChange } from './lightLook';
import { noTicks, onNoTicksChange } from './noTicks';

export const MOVEMENT_KEY = 'movement';
export type MovementSetting = 'on' | 'off';

/** How long a leaving copy stays, at most, if its animation never ends. */
const GHOST_LIMIT_MS = 600;

let setting: MovementSetting = 'on';
/** Whether `setting` is the person's own yet, not the default it starts with. */
let known = false;
const listeners = new Set<() => void>();

function systemReduces(): boolean {
  try {
    return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  } catch {
    return false;
  }
}

/** Whether things move now: the switch on, the Light look off, the system not asking for less, frames to be had. */
export function moves(): boolean {
  return setting === 'on' && !isLightLook() && !systemReduces() && !noTicks();
}

function apply(): void {
  // The look can be decided before the switch is read: nothing moves on a guess.
  if (!known) return;
  document.documentElement.dataset.motion = moves() ? 'on' : 'off';
  for (const l of listeners) l();
}

/** Once at start: the setting, and the two things that can switch movement off on their own. */
export async function loadMovement(): Promise<void> {
  const stored = await getSetting(MOVEMENT_KEY).catch(() => null);
  setting = stored === 'off' ? 'off' : 'on';
  known = true;
  apply();
}

let watching = false;
/** The Light look and the system setting change while Skrin runs. */
export function watchMovement(): void {
  if (watching) return;
  watching = true;
  onLookChange(apply);
  onNoTicksChange(apply);
  try {
    window.matchMedia?.('(prefers-reduced-motion: reduce)').addEventListener?.('change', apply);
  } catch {
    /* no media queries: the switch and the Light look still count */
  }
}

/** Apply at once, persist in the background. */
export function setMovement(next: MovementSetting): void {
  setting = next;
  known = true;
  apply();
  void setSetting(MOVEMENT_KEY, next).catch((e) => console.warn('movement: could not save setting', e));
}

export const movementSetting = (): MovementSetting => setting;

/**
 * A still copy of `el`, on top of where it was, that fades out by itself and
 * is then removed. Nothing waits for it: it cannot take focus or a click, and
 * the real element is already gone.
 */
export function leaveBehind(el: HTMLElement, kind: 'fade' | 'slide'): void {
  // `data-motion` is set once the setting has loaded: before it, a copy would
  // have no animation and stay opaque for the whole limit (R27-07).
  if (!moves() || document.documentElement.dataset.motion !== 'on') return;
  if (!el.isConnected || !el.parentElement) return;
  const box = el.getBoundingClientRect();
  if (box.width < 2 || box.height < 2) return;
  const copy = el.cloneNode(true) as HTMLElement;
  // cloneNode drops scroll positions: note them, put them back once attached.
  const scrolled: [number, number][] = [];
  [el, ...Array.from(el.querySelectorAll<HTMLElement>('*'))].forEach((node, i) => {
    if (node.scrollTop > 0) scrolled.push([i, node.scrollTop]);
  });
  for (const node of [copy, ...Array.from(copy.querySelectorAll<HTMLElement>('*'))]) {
    node.removeAttribute('id');
    node.removeAttribute('autofocus');
    for (const a of Array.from(node.attributes)) if (a.name.startsWith('data-focus')) node.removeAttribute(a.name);
    node.classList.remove('focused');
  }
  copy.setAttribute('inert', '');
  copy.setAttribute('aria-hidden', 'true');
  copy.removeAttribute('aria-label');
  copy.classList.add('leaving', kind === 'slide' ? 'leaving-slide' : 'leaving-fade');
  const s = copy.style;
  s.position = 'fixed';
  s.left = `${box.left}px`;
  s.top = `${box.top}px`;
  s.width = `${box.width}px`;
  s.height = `${box.height}px`;
  s.right = 'auto';
  s.bottom = 'auto';
  s.margin = '0';
  s.pointerEvents = 'none';
  const done = () => copy.remove();
  copy.addEventListener('animationend', done, { once: true });
  window.setTimeout(done, GHOST_LIMIT_MS);
  el.parentElement.appendChild(copy);
  if (scrolled.length > 0) {
    const nodes = [copy, ...Array.from(copy.querySelectorAll<HTMLElement>('*'))];
    for (const [i, top] of scrolled) if (nodes[i]) nodes[i].scrollTop = top;
  }
}

/**
 * Leaving `ref`'s element when its component goes away: it fades (a page) or
 * fades and slides (a panel) out. Runs in the cleanup, after the key press has
 * already changed the screen, and only draws.
 */
export function useLeaveMovement(ref: RefObject<HTMLElement | null>, kind: 'fade' | 'slide'): void {
  useLayoutEffect(() => {
    return () => {
      // The element is still attached when a layout cleanup runs (React removes it after).
      // eslint-disable-next-line react-hooks/exhaustive-deps
      const el = ref.current;
      if (el) leaveBehind(el, kind);
    };
  }, [ref, kind]);
}
