/**
 * The browsing pages' icons, drawn by the same hand as the player's
 * (player/icons.tsx): a 24-unit square, one 2-unit line with round ends, in
 * the colour of the words beside them. Decorative: what carries one also
 * carries its name in words.
 */
import type { ReactNode } from 'react';

const DRAWN = {
  play: <path d="M7 4.5v15a.5.5 0 0 0 .77.42l11.5-7.5a.5.5 0 0 0 0-.84L7.77 4.08A.5.5 0 0 0 7 4.5z" fill="currentColor" />,
  restart: (
    <>
      <path d="M5 12a7 7 0 1 0 2.05-4.95" />
      <path d="M5 4v4h4" />
    </>
  ),
  subtitles: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2.5" />
      <path d="M7 14.5h5M15.5 14.5H17M7 11h1.5M12 11h5" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  film: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2.5" />
      <path d="M10 9.2v5.6l4.8-2.8z" fill="currentColor" />
    </>
  ),
  more: <path d="M5.5 12h.01M12 12h.01M18.5 12h.01" strokeWidth={3.6} />,
  back: <path d="M19 12H5M11 6l-6 6 6 6" />,
  files: (
    <>
      <rect x="8" y="4" width="12" height="13" rx="2" />
      <path d="M16 20H6a2 2 0 0 1-2-2V8" />
    </>
  ),
  list: (
    <>
      <path d="M4 6.5h11M4 12h7M4 17.5h7" />
      <path d="M17.5 11v7M14 14.5h7" />
    </>
  ),
  pencil: <path d="M4.5 19.5l1-4.2L16 4.8a1.6 1.6 0 0 1 2.3 0l.9.9a1.6 1.6 0 0 1 0 2.3L8.7 18.5z" />,
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="M15 15l5 5" />
    </>
  ),
  tag: (
    <>
      <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H12l8 8-7.5 7.5L4 11.5z" />
      <path d="M8.3 8.3h.01" strokeWidth={3} />
    </>
  ),
  text: <path d="M4 6.5h16M4 12h16M4 17.5h9" />,
  down: <path d="M6 9.5l6 6 6-6" />,
  up: <path d="M6 14.5l6-6 6 6" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  sleep: <path d="M19.5 14.2A8 8 0 0 1 9.8 4.5a8 8 0 1 0 9.7 9.7z" />,
  power: <path d="M12 3.5V11M7 6.6a7.5 7.5 0 1 0 10 0" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof DRAWN;

export default function Icon({ name }: { name: IconName }) {
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {DRAWN[name]}
    </svg>
  );
}
