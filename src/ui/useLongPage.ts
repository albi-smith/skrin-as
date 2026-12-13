/** Whether a page is longer than the window, followed as it changes. */
import { useCallback, useState } from 'react';

/** The ref goes on any direct child of the page that is measured. */
export function useLongPage(): [boolean, (marker: HTMLElement | null) => void] {
  const [long, setLong] = useState(false);
  const ref = useCallback((marker: HTMLElement | null) => {
    const page = marker?.parentElement;
    if (!page) return;
    const measure = () => setLong(page.offsetTop + page.offsetHeight > window.innerHeight);
    const sizes = new ResizeObserver(measure);
    sizes.observe(page);
    window.addEventListener('resize', measure);
    measure();
    return () => {
      sizes.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);
  return [long, ref];
}
