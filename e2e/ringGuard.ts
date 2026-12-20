/**
 * The ring guard (round 20, item I; owner INBOX 28 and 29): for a focused
 * control, the ring as it is painted (outline plus offset, box-shadow spread,
 * the focus zoom already in the box) must not
 *   (a) cover any visible text outside the control, or any other control, and
 *   (b) reach past the clip box of any ancestor that clips it (a scrolling
 *       list, `overflow: hidden`) or past the window.
 * Round 19's nav checks only measured where focus went, never what the ring
 * covered; `ringCovers` (kb.ts) did look at text but only on the few screens
 * somebody had once seen it on. This one runs from the nav walk, for every
 * control of every screen the walk reaches (navmap.nav.ts).
 *
 * All tolerances live here, in one place.
 */
import type { Page } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const RING_TOLERANCE = {
  /** Overlap with text or another control under this many px (both axes) is not counted. */
  overlapPx: 1.5,
  /** A ring cut by a clipping ancestor or the window by no more than this is not counted. */
  clipPx: 1,
};

/** The sizes the guard runs at; which of them per system is in navmap.nav.ts. */
export interface RingVariant {
  name: string;
  width: number;
  height: number;
  tv: boolean;
}
export const RING_DESKTOP: RingVariant = { name: 'desktop 1920x1080', width: 1920, height: 1080, tv: false };
export const RING_TV: RingVariant = { name: 'TV 1920x1080', width: 1920, height: 1080, tv: true };
// Android TV's web view: 1080p at 2x density, so 960x540 CSS px, TV look on.
export const RING_ANDROID_TV: RingVariant = { name: 'Android TV 960x540', width: 960, height: 540, tv: true };

/** Installed before the app loads (with the nav helpers): `window.__ring.check(tolerance)`. */
export const RING_HELPER = `
(() => {
  const label = (e) => {
    const t = (e.getAttribute('aria-label') || e.textContent || '').replace(/\\s+/g, ' ').trim();
    return (t || e.getAttribute('data-nav-key') || e.tagName.toLowerCase()).slice(0, 40);
  };
  const cls = (e) => {
    const c = typeof e.className === 'string' ? e.className.trim().split(/\\s+/).filter(Boolean).slice(0, 2) : [];
    return e.tagName.toLowerCase() + (c.length ? '.' + c.join('.') : '');
  };
  const clipsOf = (e) => {
    // The boxes that clip what is painted by e: each overflow ancestor's padding box, then the window.
    const out = [];
    // An absolute box is clipped only from its containing block outwards; a fixed one by nothing but the window.
    let needBlock = false;
    for (let a = e; a && a !== document.documentElement; a = a.parentElement) {
      const cs = getComputedStyle(a);
      if (cs.position === 'fixed') break;
      const block = a !== e && (cs.position !== 'static' || cs.transform !== 'none' || cs.filter !== 'none');
      if (a !== e && (!needBlock || block)) {
        const clips = cs.overflowX !== 'visible' || cs.overflowY !== 'visible' || /paint|strict|content/.test(cs.contain);
        if (clips) {
          const r = a.getBoundingClientRect();
          out.push({
            who: cls(a),
            l: r.left + a.clientLeft, t: r.top + a.clientTop,
            r: r.left + a.clientLeft + a.clientWidth, b: r.top + a.clientTop + a.clientHeight,
          });
        }
      }
      if (a === e || !needBlock || block) needBlock = cs.position === 'absolute';
    }
    return out;
  };
  const visibleBox = (box, el) => {
    // box clipped by el's clipping ancestors, or null when nothing of it shows
    let b = { l: box.left, t: box.top, r: box.right, b: box.bottom };
    for (const c of clipsOf(el)) {
      b = { l: Math.max(b.l, c.l), t: Math.max(b.t, c.t), r: Math.min(b.r, c.r), b: Math.min(b.b, c.b) };
      if (b.r <= b.l || b.b <= b.t) return null;
    }
    return b;
  };
  const px = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
  /** The focused control's ring: the element that draws it and how far it reaches past its box. */
  const ringOf = () => {
    const focused = document.querySelector('.focused');
    if (!focused) return null;
    const draws = (e) => {
      const cs = getComputedStyle(e);
      const outline = cs.outlineStyle !== 'none' && px(cs.outlineWidth) > 0;
      const spread = cs.boxShadow === 'none' ? 0 : Math.max(0, ...cs.boxShadow.split(/,(?![^(]*\\))/).filter((s) => !/inset/.test(s)).map((s) => {
        const m = s.replace(/rgba?\\([^)]*\\)/g, '').trim().split(/\\s+/).map(px);
        return m.length >= 4 ? m[3] : 0;
      }));
      return outline || spread > 0;
    };
    const el = draws(focused) ? focused : Array.from(focused.querySelectorAll('*')).find(draws);
    if (!el) return null;
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const scale = el.offsetWidth ? r.width / el.offsetWidth : 1;
    const outline = cs.outlineStyle !== 'none' ? (Math.max(0, px(cs.outlineOffset)) + px(cs.outlineWidth)) : 0;
    const shadow = cs.boxShadow === 'none' ? 0 : Math.max(0, ...cs.boxShadow.split(/,(?![^(]*\\))/).filter((s) => !/inset/.test(s)).map((s) => {
      const m = s.replace(/rgba?\\([^)]*\\)/g, '').trim().split(/\\s+/).map(px);
      return m.length >= 4 ? m[3] : 0;
    }));
    const out = Math.max(outline, shadow) * scale;
    return { focused, el, box: r, ring: { l: r.left - out, t: r.top - out, r: r.right + out, b: r.bottom + out }, out };
  };
  window.__ring = {
    async check(tol) {
      // The focus zoom and ring are transitions: look when they are done.
      await Promise.race([
        Promise.all(document.getAnimations().filter((a) => a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest('.focused, [data-nav-key]')).map((a) => a.finished.catch(() => 0))),
        new Promise((r) => setTimeout(r, 600)),
      ]);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const g = ringOf();
      if (!g) return [];
      const { focused, el, ring } = g;
      const who = label(focused);
      const fails = [];
      const dialog = focused.closest('[role="dialog"]');
      const layer = dialog || document.body;
      // Where the two boxes overlap, what is on top there: the other thing (or the focused one) covers it, a third thing (the top bar over a hero scrolled beneath it) hides it.
      const hit = (b, owner) => {
        const l = Math.max(b.l, ring.l), r = Math.min(b.r, ring.r), t = Math.max(b.t, ring.t), bt = Math.min(b.b, ring.b);
        if (r - l <= tol.overlapPx || bt - t <= tol.overlapPx) return false;
        const top = document.elementFromPoint((l + r) / 2, (t + bt) / 2);
        return !top || owner.contains(top) || focused.contains(top);
      };
      // A bar drawn over the page by design (the sticky top bar, a title page's sticky Back)
      // is over whatever scrolls beneath it: only its clipping is checked, not what it is over.
      let overlay = false;
      for (let a = focused; a && a !== document.documentElement; a = a.parentElement) {
        const cs = getComputedStyle(a);
        if ((cs.position === 'sticky' || cs.position === 'fixed') && cs.top !== 'auto') overlay = true;
      }
      // (a) text
      const seen = new Set();
      const walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const text = n.textContent.trim();
        const parent = n.parentElement;
        if (overlay || !text || !parent || focused.contains(parent) || parent.closest('script,style')) continue;
        if (!parent.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
        // A label kept for a screen reader only (a 1 px box, clipped) is not drawn.
        const pb = parent.getBoundingClientRect();
        if ((pb.width <= 2 || pb.height <= 2) && getComputedStyle(parent).overflow !== 'visible') continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        for (const rc of Array.from(range.getClientRects())) {
          const vis = visibleBox(rc, parent);
          if (vis && hit(vis, parent)) {
            const msg = 'overlaps text "' + text.replace(/\\s+/g, ' ').slice(0, 40) + '"';
            if (!seen.has(msg)) { seen.add(msg); fails.push(msg); }
            break;
          }
        }
      }
      // (a) other controls
      for (const other of layer.querySelectorAll('[data-nav-key]')) {
        if (overlay || other === focused || other.contains(focused) || focused.contains(other) || other.contains(el)) continue;
        if (!other.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
        // What the ring must leave alone is the neighbour's content (its padding is just its own paint):
        // segmented choices that sit edge to edge are fine, a ring over the words or picture in them is not.
        const ocs = getComputedStyle(other);
        const ob = other.getBoundingClientRect();
        const inner = {
          left: ob.left + px(ocs.borderLeftWidth) + px(ocs.paddingLeft), top: ob.top + px(ocs.borderTopWidth) + px(ocs.paddingTop),
          right: ob.right - px(ocs.borderRightWidth) - px(ocs.paddingRight), bottom: ob.bottom - px(ocs.borderBottomWidth) - px(ocs.paddingBottom),
        };
        if (inner.right <= inner.left || inner.bottom <= inner.top) continue;
        const vis = visibleBox(inner, other);
        if (vis && hit(vis, other)) {
          const msg = 'overlaps control "' + label(other) + '"';
          if (!seen.has(msg)) { seen.add(msg); fails.push(msg); }
        }
      }
      // (b) clipped
      const cut = (side, by, how) => fails.push('clipped by ' + by + ' (' + side + ' ' + Math.round(how * 10) / 10 + 'px)');
      for (const c of clipsOf(el)) {
        if (ring.l < c.l - tol.clipPx) cut('left', c.who, c.l - ring.l);
        if (ring.r > c.r + tol.clipPx) cut('right', c.who, ring.r - c.r);
        if (ring.t < c.t - tol.clipPx) cut('top', c.who, c.t - ring.t);
        if (ring.b > c.b + tol.clipPx) cut('bottom', c.who, ring.b - c.b);
      }
      const vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
      if (ring.l < -tol.clipPx) cut('left', 'the window', -ring.l);
      if (ring.r > vw + tol.clipPx) cut('right', 'the window', ring.r - vw);
      if (ring.t < -tol.clipPx) cut('top', 'the window', -ring.t);
      if (ring.b > vh + tol.clipPx) cut('bottom', 'the window', ring.b - vh);
      return fails.map((f) => who + ': ' + f);
    },
  };
})();
`;

export function ringCheck(page: Page): Promise<string[]> {
  return page.evaluate(`window.__ring.check(${JSON.stringify(RING_TOLERANCE)})`) as Promise<string[]>;
}

/**
 * A failure's identity: the system, screen, size, control and what it hits,
 * without how many pixels (they move a little between engines).
 */
export const ringKey = (line: string) =>
  line
    .replace(/\((left|right|top|bottom) [\d.]+px\)/, '($1)')
    .replace(/\d\d:\d\d/g, 'hh:mm')
    // React's generated ids (nav_r_1u_) change with the render order.
    .replace(/nav_r_\w+?_(?=:)/g, 'nav_r_');

/**
 * Failures found when the guard arrived (round 20) and not yet fixed, one per
 * line in e2e/ringGuard.known.txt: they are listed, not failed on. Anything
 * not in it fails the nav run; a line whose failure has gone is reported so
 * it is removed. The file only shrinks.
 */
export function knownRingFails(): Set<string> {
  const file = join(process.cwd(), 'e2e', 'ringGuard.known.txt');
  if (!existsSync(file)) return new Set();
  return new Set(
    readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .filter((l) => l.trim() && !l.startsWith('#'))
      .map(ringKey)
  );
}
