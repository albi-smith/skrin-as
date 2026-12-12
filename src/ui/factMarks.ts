/**
 * What each fact mark draws (FactMark.tsx draws it): Skrin's own family of
 * marks for what a file holds, used on film, show and video pages.
 *
 * A mark carries the file's real values, never a stand-in: the picture's
 * frame has the film's own proportions, the room has the speakers the track
 * is made for, and a fact that is not known has no mark at all. They are not
 * the formats' logos, which are licensed trademarks, and do not resemble
 * them: names are written, the drawing beside them is ours (docs/HISTORY.md,
 * "The fact marks").
 */

/** Where one speaker stands in the room, seen from above: 0–1 from the left and from the screen. */
export interface Speaker {
  x: number;
  y: number;
  /** In the ceiling. */
  high?: boolean;
  /** The subwoofer: a box, not a direction. */
  sub?: boolean;
}

export type Mark =
  | { kind: 'resolution'; lines: string; scan: string; grade: string | null }
  | { kind: 'hdr'; name: string; detail: string | null; moving: boolean }
  | { kind: 'stereo'; detail: string }
  | { kind: 'shape'; ratio: number; text: string; other: { ratio: number; text: string } | null }
  | { kind: 'rate'; frames: string }
  | { kind: 'codec'; name: string; depth: string | null; chroma: string | null }
  | { kind: 'sound'; name: string; objects: string | null; channels: string | null; speakers: Speaker[] | null }
  | { kind: 'source'; from: SourceKind; name: string; detail: string | null }
  | { kind: 'subtitles'; count: string; detail: string | null }
  | { kind: 'bitrate'; amount: string; unit: string }
  | { kind: 'written'; name: string };

export type SourceKind = 'disc' | 'web' | 'broadcast' | 'other';

/** `4K UHD` → a large `4K` and a small `UHD`; `1080p` → `1080`, `p` and `HD`. */
export function resolutionMark(label: string): Mark {
  const [size, grade] = label.split(' ');
  const scan = size.match(/^(\d+)([ip])$/);
  if (!scan) return { kind: 'resolution', lines: size, scan: '', grade: grade ?? (size === '8K' ? 'UHD' : null) };
  const high = Number(scan[1]) >= 720;
  return { kind: 'resolution', lines: scan[1], scan: scan[2], grade: high ? 'HD' : 'SD' };
}

/**
 * The speakers a layout names, or null when it does not say where they are:
 * six channels of unknown arrangement are written as "6 ch" and not drawn as
 * a 5.1 room. ffmpeg's names for layouts, with its `(side)` and `(back)`.
 */
export function speakersOf(layout: string | null | undefined): Speaker[] | null {
  const names = layout ? LAYOUTS[layout] : undefined;
  return names ? names.split(' ').map((name) => PLACES[name]) : null;
}

const PLACES: Record<string, Speaker> = {
  L: { x: 0.2, y: 0.04 },
  C: { x: 0.5, y: 0 },
  R: { x: 0.8, y: 0.04 },
  Lc: { x: 0.35, y: 0.02 },
  Rc: { x: 0.65, y: 0.02 },
  Lw: { x: 0, y: 0.31 },
  Rw: { x: 1, y: 0.31 },
  Ls: { x: 0, y: 0.6 },
  Rs: { x: 1, y: 0.6 },
  Lb: { x: 0.22, y: 1 },
  Rb: { x: 0.78, y: 1 },
  Cb: { x: 0.5, y: 1 },
  Sub: { x: 0, y: 0.08, sub: true },
  Tfl: { x: 0.27, y: 0.32, high: true },
  Tfr: { x: 0.73, y: 0.32, high: true },
  Tml: { x: 0.25, y: 0.54, high: true },
  Tmr: { x: 0.75, y: 0.54, high: true },
  Tbl: { x: 0.27, y: 0.74, high: true },
  Tbr: { x: 0.73, y: 0.74, high: true },
};

/** A 7.1 room, whose speakers a track with fewer leaves empty. */
export const ROOM: Speaker[] = ['L', 'C', 'R', 'Ls', 'Rs', 'Lb', 'Rb'].map((name) => PLACES[name]);

const FIVE = 'L C R Ls Rs';
const SEVEN = 'L C R Ls Rs Lb Rb';
const LAYOUTS: Record<string, string> = {
  mono: 'C',
  stereo: 'L R',
  '2.1': 'L R Sub',
  '3.0': 'L C R',
  '3.0(back)': 'L R Cb',
  '3.1': 'L C R Sub',
  '3.1.2': 'L C R Sub Tml Tmr',
  '4.0': 'L C R Cb',
  '4.1': 'L C R Cb Sub',
  quad: 'L R Lb Rb',
  'quad(side)': 'L R Ls Rs',
  '5.0': 'L C R Lb Rb',
  '5.0(side)': FIVE,
  '5.1': 'L C R Lb Rb Sub',
  '5.1(side)': `${FIVE} Sub`,
  '5.1.2': `${FIVE} Sub Tml Tmr`,
  '5.1.2(back)': 'L C R Lb Rb Sub Tml Tmr',
  '5.1.4': `${FIVE} Sub Tfl Tfr Tbl Tbr`,
  '6.0': `${FIVE} Cb`,
  '6.0(front)': 'L Lc Rc R Ls Rs',
  hexagonal: 'L C R Lb Rb Cb',
  '6.1': `${FIVE} Cb Sub`,
  '6.1(back)': 'L C R Lb Rb Cb Sub',
  '7.0': SEVEN,
  '7.1': `${SEVEN} Sub`,
  '7.1(wide)': 'L C R Lw Rw Lb Rb Sub',
  '7.1(wide-side)': `${FIVE} Lw Rw Sub`,
  '7.1.2': `${SEVEN} Sub Tml Tmr`,
  '7.1.4': `${SEVEN} Sub Tfl Tfr Tbl Tbr`,
  '9.1.4': `${SEVEN} Lw Rw Sub Tfl Tfr Tbl Tbr`,
  octagonal: `${SEVEN} Cb`,
};

/** `UHD Blu-ray remux` → a disc, the name, and how it was treated. */
export function sourceMark(label: string): Mark {
  const disc = label.match(/^(UHD Blu-ray|Blu-ray|HD DVD|DVD) (remux|encode|disc)$/);
  if (disc) return { kind: 'source', from: 'disc', name: disc[1], detail: disc[2] };
  if (label === 'Disc image') return { kind: 'source', from: 'disc', name: label, detail: null };
  const web = label.match(/^(WEB-DL|WEBRip)(?: · (.+))?$/);
  if (web) return { kind: 'source', from: 'web', name: web[2] ?? web[1], detail: web[2] ? web[1] : null };
  const air = /^(UHDTV|HDTV|TV|Satellite|DVB|PDTV)$/i.test(label);
  return { kind: 'source', from: air ? 'broadcast' : 'other', name: label, detail: null };
}

/** The shortest and longest frames a mark draws to scale: past these the number says the rest. */
const NARROWEST = 0.5;
const WIDEST = 4;

/** How wide a frame of this shape is drawn, for a height of 1. */
export const frameWidth = (ratio: number) => Math.min(WIDEST, Math.max(NARROWEST, ratio));

/** Whether the number fits inside the frame; a nearly square or upright one has it beside. */
export const numberFits = (ratio: number) => ratio >= 1.3;
