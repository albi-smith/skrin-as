/**
 * Which setting's explanation stands beside the list: the row holding the
 * ring, or the one the pointer is over; the first until either has been
 * anywhere, and the last one while the ring is in the section list. Marked on
 * the row itself (`data-active`), so nothing is drawn again for it.
 */
import { useEffect, type RefObject } from 'react';

export function useActiveRow(root: RefObject<HTMLElement | null>, section: string): void {
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const mark = (row: Element) => {
      if (row.hasAttribute('data-active')) return;
      el.querySelectorAll('[data-active]').forEach((other) => other.removeAttribute('data-active'));
      row.setAttribute('data-active', '');
    };
    const follow = () => {
      const row = el.querySelector('.focused')?.closest('.choice-row');
      const first = el.querySelector('.choice-row');
      if (row) mark(row);
      else if (first && !el.querySelector('.choice-row[data-active]')) mark(first);
    };
    const over = (e: Event) => {
      const row = (e.target as Element).closest('.choice-row');
      if (row) mark(row);
    };
    // The middle and right columns start level with the list's first entry.
    const level = () => {
      const settings = el.closest<HTMLElement>('.settings');
      const first = settings?.querySelector<HTMLElement>('.settings-nav button');
      const nav = first?.parentElement;
      const page = el.closest<HTMLElement>('.browse');
      if (!settings || !first || !nav) return;
      const inList = first.getBoundingClientRect().top - nav.getBoundingClientRect().top + nav.scrollTop;
      settings.style.setProperty('--list-start', `${Math.max(0, inList)}px`);
      if (page && page.scrollTop === 0) {
        settings.style.setProperty('--explain-top', `${first.getBoundingClientRect().top}px`);
      }
    };
    level();
    follow();
    window.addEventListener('resize', level);
    const watch = new MutationObserver(follow);
    watch.observe(el, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
    el.addEventListener('pointerover', over);
    return () => {
      watch.disconnect();
      el.removeEventListener('pointerover', over);
      window.removeEventListener('resize', level);
    };
  }, [root, section]);
}
