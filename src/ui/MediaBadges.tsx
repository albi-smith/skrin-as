/**
 * What a file holds, on a detail page: the marks under the genres (resolution,
 * frame rate, HDR, 3D, the main sound) and the line of facts under the buttons
 * (source, video, shape, bitrate, edition), the studio or network alone at its
 * end. The other sound tracks and the subtitles are in File details
 * (aboutTitle.ts). See `badges.ts` for what each says and where it comes from.
 *
 * Nothing here takes focus: the facts are read, not pressed, and a remote
 * stepping through a dozen of them on its way from Play to the episode list
 * would be a remote made worse.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import Art from './Art';
import { BoxMark, LineMark } from './FactMark';
import type { Studio } from './api';
import { initParser } from '../library/parse';
import { useFfmpegMissing } from './ffmpegNotice';
import { useLetteringCutOut } from './logoCutOut';
import { readRelease, type Release } from '../library/release';
import {
  buildBadges,
  fileFacts,
  releaseNames,
  studioBadge,
  type Badge,
  type BadgeRow,
  type FileFacts,
} from './badges';

/** What has been loaded, and for which file — so another file's facts are never shown. */
interface Loaded {
  fileId: number;
  facts: FileFacts;
  release: Release | null;
}

/** The rows of one file: a film's, or a video's. `kind` picks studio or network. */
export function useFileRows(fileId: number | null, kind: string, studios: Studio[]): BadgeRow[] {
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(() => {
    if (fileId === null) return;
    let cancelled = false;
    fileFacts(fileId)
      .then(async (facts) => {
        if (cancelled || !facts) return;
        setLoaded({ fileId, facts, release: null });
        // The file's own facts first; the name needs the parser, which is
        // loaded on demand and may take a moment the first time.
        await initParser();
        if (cancelled) return;
        const release = readRelease(releaseNames(facts), facts.extension);
        setLoaded({ fileId, facts, release });
      })
      .catch((e) => console.warn('badge lookup failed', e));
    return () => {
      cancelled = true;
    };
  }, [fileId]);

  const current = loaded !== null && loaded.fileId === fileId ? loaded : null;
  return useMemo(
    () => buildBadges(current?.facts ?? null, current?.release ?? null, studioBadge(kind, studios)),
    [current, kind, studios]
  );
}

/** A video's page: the marks, and the line under them. */
export default function MediaBadges(props: { fileId: number | null; kind: string; studios: Studio[] }) {
  const rows = useFileRows(props.fileId, props.kind, props.studios);
  return (
    <>
      <TopMarks rows={rows} />
      <FactLine rows={rows} />
    </>
  );
}

const boxed = new Set(['resolution', 'rate', 'hdr', 'stereo']);
const isBoxed = (badge: Badge) => badge.marks?.[0] && boxed.has(badge.marks[0].kind);
/** In the order the eye looks for them. */
const ORDER = ['resolution', 'rate', 'hdr', 'stereo', 'sound'];

/** A title's page says at most this many marks, in one row. */
const AT_MOST = 5;

/** A badge is the file's HDR kind (Dolby Vision, HDR10+, HDR10, HLG). */
const isHdr = (badge: Badge) => badge.marks?.[0]?.kind === 'hdr';

/**
 * The marks under the genres. Of the sound tracks only the main one: the
 * first, or for a season the one most episodes have.
 */
function topBadges(rows: BadgeRow[]): Badge[] {
  const picture = rows.find((r) => r.heading === 'Picture')?.badges.filter(isBoxed) ?? [];
  const sounds = rows.find((r) => r.heading === 'Sound')?.badges ?? [];
  // Auro-3D is only ever in a file's name, beside whatever track carries it.
  const auro = sounds.filter((b) => b.marks?.[0]?.kind === 'written');
  const badges = [...picture, ...sounds.filter((b) => !auro.includes(b)).slice(0, 1), ...auro];
  const at = (b: Badge) => {
    const i = ORDER.indexOf(b.marks?.[0]?.kind ?? '');
    return i < 0 ? ORDER.length : i;
  };
  return [...badges].sort((a, b) => at(a) - at(b));
}

/** The marks of a title's page: the best HDR kind alone (it is said first), five at most. */
function bestBadges(rows: BadgeRow[]): Badge[] {
  const all = topBadges(rows);
  const best = all.find(isHdr);
  return all.filter((b) => !isHdr(b) || b === best).slice(0, AT_MOST);
}

/**
 * What a title's marks leave out, for File details: every HDR kind where
 * there is more than one, a mark past the fifth, and what differs between a
 * season's episodes.
 */
export function leftOutRows(rows: BadgeRow[]): { heading: string; value: string }[] {
  const all = topBadges(rows);
  const shown = bestBadges(rows);
  const out: { heading: string; value: string }[] = [];
  const hdr = all.filter(isHdr);
  if (hdr.length > 1) out.push({ heading: 'HDR', value: hdr.map((b) => b.value).join('; ') });
  for (const badge of all.filter((b) => !isHdr(b) && !shown.includes(b))) {
    out.push({ heading: badge.label.split(' · ')[0], value: badge.value });
  }
  const differs = all.filter((b) => b.share);
  if (differs.length > 0) {
    out.push({
      heading: 'This season',
      value: differs
        .map((b) => `${b.label.split(' · ')[0]} ${b.value} (${b.share})`)
        .join('; '),
    });
  }
  return out;
}

export function TopMarks({ rows, label, best }: { rows: BadgeRow[]; label?: string; best?: boolean }) {
  const badges = best ? bestBadges(rows) : topBadges(rows);
  if (badges.length === 0) return null;
  return (
    <ul className="media-badges" aria-label={label ?? 'Picture and sound'}>
      {badges.map((badge) => (
          <li className="media-badge" key={`${badge.label}|${badge.value}`}>
            <InWords badge={badge} />
            {/* A season whose files differ: the first mark, the rest in File details. */}
            {(badge.marks ?? [{ kind: 'written' as const, name: badge.value }])
              .slice(0, best ? 1 : undefined)
              .map((mark, i) => (
                <span className="mk" aria-hidden="true" key={i}>
                  <BoxMark mark={mark} />
                </span>
              ))}
            {!best && badge.share && (
              <span className="mk-share" aria-hidden="true">
                {badge.share}
              </span>
            )}
          </li>
      ))}
    </ul>
  );
}

/** The line of facts about the file, with File details and the studio. */
export function FactLine({ rows, fileAction }: { rows: BadgeRow[]; fileAction?: ReactNode }) {
  // Without ffmpeg there may be no rows at all, not merely no picture row.
  const sayNoFfmpeg = useFfmpegMissing() && !rows.some((row) => row.heading === 'Picture');
  const all = rows.flatMap((row) => row.badges);
  const studio = all.find((badge) => badge.logos || badge.label === 'Studio' || badge.label === 'Network');
  const file = rows.find((r) => r.heading === 'File')?.badges ?? [];
  const video = rows.find((r) => r.heading === 'Picture')?.badges.filter((b) => !isBoxed(b)) ?? [];
  const source = file.filter((b) => b.marks?.[0]?.kind === 'source');
  const rest = file.filter(
    (b) => b !== studio && !source.includes(b) && b.marks?.[0]?.kind !== 'subtitles'
  );
  const items = [...source, ...video, ...rest];
  if (items.length === 0 && !studio && !fileAction && !sayNoFfmpeg) return null;

  return (
    <>
      {/* Said where the missing facts would be, not only in Settings: nothing
          else on this page hints that they exist. */}
      {sayNoFfmpeg && (
        <p className="media-badges-note">
          The picture and sound details appear here once Skrin can find ffmpeg. Settings, under
          Intros & credits, says how.
        </p>
      )}
      <div className="media-line">
        <ul className="media-facts" aria-label="File">
          {items.map((badge) => (
            <li className="media-fact" key={`${badge.label}|${badge.value}`}>
              <InWords badge={badge} />
              {(badge.marks ?? [{ kind: 'written' as const, name: badge.value }]).map((mark, i) => (
                <span className="media-fact-mark" aria-hidden="true" key={i}>
                  <LineMark mark={mark} />
                </span>
              ))}
              {badge.share && (
                <span className="mk-share" aria-hidden="true">
                  {badge.share}
                </span>
              )}
            </li>
          ))}
          {fileAction && <li className="media-fact">{fileAction}</li>}
        </ul>
        {studio && (
          <div className="media-studio">
            <InWords badge={studio} />
            {studio.logos ? (
              studio.logos.map((logo) => <StudioLogo key={logo.name} studio={logo} />)
            ) : (
              <b aria-hidden="true">{studio.value}</b>
            )}
          </div>
        )}
      </div>
    </>
  );
}

/** The fact in words, for a screen reader; what is drawn beside it is for the eye. */
function InWords({ badge }: { badge: BadgeRow['badges'][number] }) {
  return (
    <span className="media-badge-name">
      <span className="media-badge-label">{badge.label}</span>{' '}
      <span className="media-badge-value">{badge.value}</span>
    </span>
  );
}

/** The room a logo is given: as large for a wide one as for a square one. */
const LOGO_AREA = 14;
const LOGO_WIDEST = 8;
const LOGO_TALLEST = 3;

/**
 * A studio's logo in white — or, for light lettering on a solid plate, the
 * plate in white with the lettering cut out, which plain white turned into a
 * blank block; and the studio's name for a logo that would be a blank block
 * whatever was done (logoCutOut.ts). Sized by its own shape, so that several
 * weigh about the same.
 */
function StudioLogo({ studio }: { studio: Studio }) {
  const cut = useLetteringCutOut(studio.logo_path, studio.logo_url);
  const [shape, setShape] = useState<number | null>(null);
  if (cut === 'name') return <b>{studio.name}</b>;
  return (
    <span
      className="media-studio-logo"
      style={
        shape
          ? {
              width: `${Math.min(LOGO_WIDEST, LOGO_TALLEST * shape, Math.sqrt(LOGO_AREA * shape))}rem`,
              aspectRatio: shape,
            }
          : undefined
      }
      onLoad={(e) => {
        const image = e.target as HTMLImageElement;
        if (image.naturalHeight) setShape(image.naturalWidth / image.naturalHeight);
      }}
    >
      {cut ? (
        <img className="media-badge-logo cut-out" src={cut.image} alt="" draggable={false} />
      ) : (
        <Art
          className="media-badge-logo"
          local={studio.logo_path}
          remote={studio.logo_url}
          fallback={<b>{studio.name}</b>}
        />
      )}
    </span>
  );
}
