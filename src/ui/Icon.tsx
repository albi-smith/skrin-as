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
  info: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 11.5v4.5M12 8h.01" />
    </>
  ),
  dice: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="3.5" />
      <path d="M8.7 8.7h.01M15.3 8.7h.01M12 12h.01M8.7 15.3h.01M15.3 15.3h.01" strokeWidth={2.6} />
    </>
  ),
  alert: (
    <>
      <path d="M12 4.2L21 19.5H3z" />
      <path d="M12 10v4.2M12 16.9h.01" />
    </>
  ),
  help: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M9.7 9.6a2.4 2.4 0 1 1 3.5 2.2c-.8.4-1.2.9-1.2 1.7M12 16.3h.01" />
    </>
  ),
  screen: (
    <>
      <rect x="3" y="5" width="18" height="12" rx="2" />
      <path d="M8.5 20.5h7" />
    </>
  ),
  movies: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="2.5" />
      <path d="M8.5 4v16M15.5 4v16M4 9h4.5M4 15h4.5M15.5 9H20M15.5 15H20" />
    </>
  ),
  tv: (
    <>
      <rect x="3" y="7" width="18" height="12.5" rx="2.5" />
      <path d="M8 3l4 4 4-4" />
    </>
  ),
  videos: (
    <>
      <rect x="3" y="7" width="12.5" height="10.5" rx="2.5" />
      <path d="M15.5 11l5.5-3v9l-5.5-3" />
    </>
  ),
  sound: <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" />,
  folder: <path d="M3.5 7.5A1.5 1.5 0 0 1 5 6h4.3l2 2.3H19a1.5 1.5 0 0 1 1.5 1.5v7.7A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5z" />,
  shelf: (
    <>
      <rect x="4" y="4" width="4.5" height="16" rx="1" />
      <rect x="11" y="4" width="4.5" height="16" rx="1" />
      <path d="M18.5 5l2 14.5" />
    </>
  ),
  shuffle: <path d="M4 7h3.5c4.5 0 4.5 10 9 10H20M4 17h3.5c1.5 0 2.5-1.1 3.3-2.6M13.2 9.6C14 8.1 15 7 16.5 7H20M17.5 4.5L20 7l-2.5 2.5M17.5 14.5L20 17l-2.5 2.5" />,
  repeat: <path d="M5 11V9.5A2.5 2.5 0 0 1 7.5 7H19M16.5 4.5L19 7l-2.5 2.5M19 13v1.5a2.5 2.5 0 0 1-2.5 2.5H5M7.5 19.5L5 17l2.5-2.5" />,
  outside: <path d="M13.5 5H19v5.5M19 5l-8.5 8.5M17 14.5V18a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 18V8.5A1.5 1.5 0 0 1 6 7h3.5" />,
  bin: <path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 12.5h9l1-12.5M10.5 10.5v5.5M13.5 10.5v5.5" />,
  bringIn: <path d="M12 4v10M7.5 10l4.5 4.5 4.5-4.5M5 19.5h14" />,
  takeOut: <path d="M12 14.5V4.5M7.5 9L12 4.5 16.5 9M5 19.5h14" />,
  ascending: <path d="M12 19V5M6.5 10.5L12 5l5.5 5.5" />,
  descending: <path d="M12 5v14M6.5 13.5L12 19l5.5-5.5" />,
  bookmark: <path d="M7 4.5h10v15l-5-3.7-5 3.7z" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  eye: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="2.8" />
    </>
  ),
  page: (
    <>
      <rect x="4.5" y="4.5" width="15" height="15" rx="2.5" />
      <path d="M8.5 9h7M8.5 12h7M8.5 15h4" />
    </>
  ),
  playlist: <path d="M4 6.5h13M4 12h8M4 17.5h8M15 11.5v7l5.5-3.5z" />,
  power: <path d="M12 3.5V11M7 6.6a7.5 7.5 0 1 0 10 0" />,
  filter: <path d="M4 6.5h16M7 12h10M10 17.5h4" />,
  collection: (
    <>
      <rect x="3" y="8" width="18" height="12" rx="2.5" />
      <path d="M6 4.5h12M12 11.5v5M9.5 14h5" />
    </>
  ),
  right: <path d="M9.5 6l6 6-6 6" />,
  home: <path d="M4 11.5L12 5l8 6.5M6.5 10v9h11v-9" />,
  lock: (
    <>
      <rect x="5.5" y="10.5" width="13" height="9" rx="2" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof DRAWN;

export default function Icon({ name, className }: { name: IconName; className?: string }) {
  return (
    <svg
      className={className ? `icon ${className}` : 'icon'}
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
