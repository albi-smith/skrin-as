/**
 * How the wide stats panel says its facts: the plain word first and the
 * engine's own term after it ("10-bit", then `p010`), and one subject to an
 * area. The facts themselves are stats.ts' and stay as they are: "Copy
 * facts", the recorded fixtures and the list on Android read those. Nothing
 * is left out here and nothing is said that the row does not say. Pure, so
 * it is tested without a player.
 */
import type { StatGroup, StatRow } from './stats';

export interface Shown {
  /** The row's name in the panel. */
  name: string;
  /** What a person came for. */
  main: string;
  /** The engine's own term, or what belongs beside the answer; drawn quieter. */
  raw: string | null;
  /** `main` is a term itself: its first letter is left alone. */
  term?: boolean;
  /** A second line of the answer, where one value is two things (the cable). */
  second?: string;
}

/** Names of the formats as they are written on a box; the engine's own id follows. */
const VIDEO: Record<string, string> = {
  hevc: 'HEVC (H.265)',
  h264: 'AVC (H.264)',
  av1: 'AV1',
  vp9: 'VP9',
  vp8: 'VP8',
  vc1: 'VC-1',
  mpeg2video: 'MPEG-2',
  mpeg4: 'MPEG-4',
};
const AUDIO: Record<string, string> = {
  truehd: 'Dolby TrueHD',
  eac3: 'Dolby Digital Plus',
  ac3: 'Dolby Digital',
  dts: 'DTS',
  aac: 'AAC',
  flac: 'FLAC',
  opus: 'Opus',
  mp3: 'MP3',
  vorbis: 'Vorbis',
  alac: 'ALAC',
};
const CURVE: Record<string, string> = { pq: 'HDR', hlg: 'HDR', 'bt.1886': 'SDR' };
const PRIMARIES: Record<string, string> = {
  'bt.2020': 'Wide',
  'display-p3': 'Wide',
  'dci-p3': 'Wide',
  'bt.709': 'Standard',
};

/** Rows whose value is the engine's word and nothing else. */
const TERMS = new Set(['Output', 'Matrix', 'Chroma siting', 'Chroma upscaling', 'Target', 'Colour-space hint']);

const NAMES: Record<string, string> = {
  'Frame drift': 'Rate mismatch',
  'Demuxer cache': 'Read ahead',
  Transfer: 'Brightness curve',
  Primaries: 'Colours',
  'Pixel format': 'Colour depth',
  'Video rectangle': 'Picture drawn at',
  'Output surface': 'Window',
  'Chroma upscaling': 'Chroma scaling',
  Queues: 'GPU time',
  Start: 'Time to start',
};
/** Two groups name a row the same: the group decides. */
const NAMES_IN: Record<string, Record<string, string>> = {
  Audio: { Source: 'In the film', 'To device': 'Sent on as', Path: 'Sound path', Codec: 'Format' },
  Rendering: { Path: 'Drawn by' },
  Colour: { 'Scene light (DV L1)': 'Dolby Vision L1', 'Scene light (HDR10+)': 'HDR10+' },
  'Reading the file': { Bitrate: 'Sound bitrate' },
};

/** mpv's sample formats, the decoder's: what one sample is stored as. */
const SAMPLES: Record<string, string> = {
  u8: '8-bit',
  s16: '16-bit',
  s32: '32-bit',
  s64: '64-bit',
  float: '32-bit float',
  double: '64-bit float',
};
const samples = (format: string) => SAMPLES[format.replace(/p$/, '')];

/** A number never parts from its unit at the end of a line. */
export const tie = (text: string) =>
  text.replace(
    /(\d) (?=(?:s|ms|Hz|kHz|fps|nits|Mb\/s|kb\/s|MB|GB|%|× |channels?\b|frames?\b)(?!\w))|(\d) × (?=\d)/g,
    (_, a: string | undefined, b: string | undefined) => (a ? `${a}\u00a0` : `${b}\u00a0×\u00a0`)
  );

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The plain name with the engine's word after it. */
function named(map: Record<string, string>, value: string): Pick<Shown, 'main' | 'raw' | 'term'> {
  const plain = map[value.toLowerCase()];
  if (!plain) return { main: value, raw: null, term: true };
  return { main: plain, raw: plain.toLowerCase() === value.toLowerCase() ? null : value };
}

function said(row: StatRow, group: string | undefined): Pick<Shown, 'main' | 'raw' | 'term' | 'second'> {
  const v = row.value;
  switch (row.label) {
    case 'Video codec':
      return named(VIDEO, v);
    case 'Codec':
      return named(AUDIO, v);
    case 'Transfer':
      return named(CURVE, v);
    case 'Primaries':
      return named(PRIMARIES, v);
    case 'Pixel format': {
      const bits = /^\d+-bit/.exec(row.note ?? '')?.[0];
      return bits ? { main: bits, raw: v } : { main: v, raw: null, term: true };
    }
    case 'Hardware decode':
      if (v === 'no') return { main: 'No, the processor does it', raw: null };
      if (!/^[a-z0-9]/i.test(v)) return { main: v, raw: null };
      return { main: 'Graphics card', raw: v };
    case 'Cadence': {
      // "3:2 pulldown, uneven", "5:5, even": the answer is the last word.
      const m = /^(.+), (even|uneven)$/.exec(v);
      return m ? { main: m[2], raw: m[1] } : { main: v, raw: null };
    }
    case 'Dropped frames': {
      const m = /^(\d+) output · (\d+) decoder$/.exec(v);
      if (!m) return { main: v, raw: null };
      return {
        main: plural(Number(m[1]) + Number(m[2]), 'frame', 'frames'),
        // Where they were lost; no number said twice.
        raw: m[2] === '0' ? (m[1] === '0' ? null : 'all at the output') : m[1] === '0' ? 'all in the decoder' : `${m[1]} at the output · ${m[2]} in the decoder`,
      };
    }
    case 'Late frames': {
      const m = /^(\d+) late(?: · (.+))?$/.exec(v);
      return m ? { main: plural(Number(m[1]), 'frame', 'frames'), raw: m[2] ?? null } : { main: v, raw: null };
    }
    case 'Queues': {
      const m = /^GPU (\d+ %)$/.exec(v);
      return m ? { main: m[1], raw: 'of a refresh' } : { main: v, raw: null };
    }
    case 'Luma scaling': {
      const m = /^(upscale|downscale) ([\d.]+×) · (.+)$/.exec(v);
      return m ? { main: `${m[1] === 'upscale' ? 'Up' : 'Down to'} ${m[2]}`, raw: m[3] } : { main: v, raw: null };
    }
    case 'Frame timing':
      if (v === 'audio') return { main: 'Follows the sound', raw: v };
      if (v.startsWith('display')) return { main: 'Follows the screen', raw: v };
      return { main: v, raw: null, term: true };
    case 'Scene light (DV L1)':
    case 'Picture now': {
      // "peak 183 nits (57 % PQ) · average 10 nits (30 % PQ)"
      const m = /^peak (\S+ nits) \((.+?)\)(?: · average (\S+ nits) \((.+?)\))?$/.exec(v);
      if (!m) return { main: v, raw: null };
      return {
        main: `${m[1]} peak${m[3] ? ` · ${m[3]} average` : ''}`,
        raw: `${m[2]}${m[4] ? ` · ${m[4]}` : ''}`,
      };
    }
    case 'Content light': {
      const m = /^MaxCLL ([\d.]+) · MaxFALL ([\d.]+) nits$/.exec(v);
      return m
        ? { main: `${m[1]} nits at most`, raw: `MaxCLL; frame average up to ${m[2]} nits, MaxFALL` }
        : { main: v, raw: null };
    }
    case 'Brightness (L1)': {
      const m = /^(\S+) · (\S+) · (\S+) nits$/.exec(v);
      return m
        ? { main: `${m[3]} nits brightest`, raw: `${m[2]} nits average · ${m[1]} nits darkest` }
        : { main: v, raw: null };
    }
    case 'HDR pipeline': {
      // "tone mapped to SDR (gamma2.2) · bt.2390": the curve and what it is made for.
      const m = /^(tone mapped to SDR) \((.+)\) · (.+)$/.exec(v);
      if (m) {
        const curve = m[3] === 'bt.2390' ? 'BT.2390' : m[3];
        const gamma = /^gamma(\d(?:\.\d)?)$/.exec(m[2]);
        return { main: m[1], raw: `curve ${curve} · ${gamma ? `gamma ${gamma[1]}` : m[2]}` };
      }
      const rest = /^(.+?)( \(.+| · .+)$/.exec(v);
      return rest ? { main: rest[1], raw: rest[2].replace(/^ ·? ?/, '') } : { main: v, raw: null };
    }
    case 'Cable': {
      // "2560 × 1600 at 59.972 Hz · 10-bit RGB · SDR": the size and rate, then the rest.
      const [size, ...rest] = v.split(' · ');
      // Without the signal itself it is the desktop's mode, and no more is said.
      const desktop = row.note?.includes('does not report the signal');
      return {
        main: size,
        second: rest.join(' · ') || undefined,
        raw: desktop ? 'the desktop’s mode' : 'the whole picture sent out',
      };
    }
    case 'Demuxer cache': {
      // "tone mapped to SDR (gamma2.2) · bt.2390", "8.8 s · reading 24 Mb/s"
      const m = /^(.+?)( \(.+| · .+)$/.exec(v);
      return m ? { main: m[1], raw: m[2].replace(/^ ·? ?/, '') } : { main: v, raw: null };
    }
    case 'Source':
    case 'To device': {
      // "7.1 · 48000 Hz · s32": the sample format is the engine's term. It is
      // the decoder's own, not something the film's track has.
      const m = /^(.+) · (.+ Hz) · (\S+)$/.exec(v);
      if (group === 'Source' || !m) return { main: v, raw: null };
      const stored = samples(m[3]);
      // "32-bit float" says `float` already.
      const named = stored?.endsWith(m[3]) ? stored : `${stored} ${m[3]}`;
      const raw = stored ? `${row.label === 'Source' ? 'decoded as ' : ''}${named}` : m[3];
      return { main: `${m[1]} · ${m[2]}`, raw };
    }
    default:
      return { main: v, raw: null, term: TERMS.has(row.label) || (row.label === 'Path' && group === 'Rendering') };
  }
}

/** A row as the panel says it. `group`: the heading it came from (stats.ts). */
export function shownRow(row: StatRow, group?: string): Shown {
  const name = (group && NAMES_IN[group]?.[row.label]) || NAMES[row.label] || row.label;
  return { name, ...said(row, group) };
}

/** Its name on the why line: the panel's, with the usual one after it where they differ. */
export function whyName(row: StatRow, group?: string): string {
  const { name } = shownRow(row, group);
  return name === row.label ? name : `${name} (${row.label.toLowerCase()})`;
}

/** "23.976 fps → 60 Hz" as what the film has and what becomes of it; null for one line of words. */
export function filmAndHere(io: string | undefined): { film: string; here: string } | null {
  if (!io) return null;
  const at = io.indexOf(' → ');
  // "HDR10 → the screen" (as mastered) has no second value to name.
  if (at < 0 || io.endsWith(' → the screen')) return null;
  const film = io.slice(0, at);
  const here = io.slice(at + 3);
  // "8 → 2 channels": the unit belongs to both numbers.
  const unit = /^\d+$/.test(film) ? /^\d+( \D+)$/.exec(here)?.[1] : undefined;
  return { film: unit ? `${film}${unit}` : film, here };
}

/** An area of a tab: one subject, and the group its rows come from. */
export interface Area {
  heading: string;
  /** The heading in stats.ts, for a row's name and its why line. */
  from: string;
  rows: StatRow[];
  wideLabels?: boolean;
}

/**
 * One subject per area: the engine's groups, the long ones split by what a
 * person asks. A row no area names goes into the group's own (`rest`), so a
 * row added to stats.ts later is never lost.
 */
const AREAS: Record<string, { heading: string; labels: string[] | 'rest'; andRest?: boolean }[]> = {
  Source: [{ heading: 'The film', labels: 'rest' }],
  Display: [
    { heading: 'Motion', labels: ['Cadence', 'Frame drift', 'Frame timing', 'Refresh'] },
    { heading: 'Screen', labels: 'rest' },
  ],
  Health: [
    { heading: 'Frames', labels: ['Dropped frames', 'Late frames', 'A/V sync', 'Queues'] },
    { heading: 'Starting and reading', labels: 'rest' },
  ],
  Rendering: [{ heading: 'How it is drawn', labels: 'rest' }],
  System: [{ heading: 'This computer', labels: 'rest' }],
  Colour: [
    {
      heading: 'The film’s colour',
      labels: ['Transfer', 'Primaries', 'Mastering display', 'Content light', 'Mastering peak'],
    },
    { heading: 'How it is shown', labels: 'rest' },
    { heading: 'This scene', labels: ['Scene light (DV L1)', 'Scene light (HDR10+)', 'Picture now'] },
    { heading: 'How the colour is stored', labels: ['Matrix', 'Levels', 'Chroma siting'] },
  ],
  Audio: [
    // "In the film" heads its column as "Sent on as" heads the next one, so the
    // two stand on one line however their rows wrap (rows are drawn in this order).
    { heading: 'The track', labels: ['Source', 'Sound track', 'Codec', 'Bitrate'] },
    { heading: 'Subtitles', labels: ['Subtitles', 'Subtitle timing'] },
    { heading: 'To your speakers', labels: ['To device', 'Speakers get', 'Path', 'Output', 'Delay', 'Levelling'], andRest: true },
  ],
};

export function areasOf(groups: StatGroup[]): Area[] {
  return groups.flatMap((g): Area[] => {
    const plan = AREAS[g.heading];
    if (!plan) return [{ heading: g.heading, from: g.heading, rows: g.rows, wideLabels: g.wideLabels }];
    const named = new Set(plan.flatMap((a) => (a.labels === 'rest' ? [] : a.labels)));
    return plan
      .map((a) => ({
        heading: a.heading,
        from: g.heading,
        rows:
          a.labels === 'rest'
            ? g.rows.filter((r) => !named.has(r.label))
            : [
                ...a.labels.flatMap((l) => g.rows.filter((r) => r.label === l)),
                ...(a.andRest ? g.rows.filter((r) => !named.has(r.label)) : []),
              ],
      }))
      .filter((a) => a.rows.length > 0);
  });
}
