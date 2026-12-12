/**
 * The badge rows on a detail page — picture, sound, file — for one file. See
 * `badges.ts` for what each says and where it comes from.
 *
 * Nothing here takes focus: the badges are read, not pressed, and a remote
 * stepping through a dozen tiles on its way from Play to the episode list
 * would be a remote made worse.
 */
import {
  Fragment,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import Art from './Art';
import FactMark from './FactMark';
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
  type BadgeRow,
  type FileFacts,
} from './badges';

interface Props {
  /** The file the badges describe: the film, or the episode Play would start. */
  fileId: number | null;
  /** `movie` or `series`: a series' studios are its networks. */
  kind: string;
  /** The title's studios, from TMDB; empty for other providers. */
  studios: Studio[];
  /** A control beside the File heading. */
  fileAction?: ReactNode;
}

/** What has been loaded, and for which file — so another file's badges are never shown. */
interface Loaded {
  fileId: number;
  facts: FileFacts;
  release: Release | null;
}

export default function MediaBadges({ fileId, kind, studios, fileAction }: Props) {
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
  const rows = useMemo(
    () => buildBadges(current?.facts ?? null, current?.release ?? null, studioBadge(kind, studios)),
    [current, kind, studios]
  );
  return <BadgeRows rows={rows} fileAction={fileAction} />;
}

/**
 * The rows themselves, for a film's file or a series' season. `heading`
 * names what they describe when it is not obvious — "Season 5 · 8 episodes".
 * `small` is the marks' second size, for a list or a side panel.
 */
export function BadgeRows({
  rows,
  heading,
  small,
  fileAction,
}: {
  rows: BadgeRow[];
  heading?: string;
  small?: boolean;
  /** A control beside the File heading (a film's File details). */
  fileAction?: ReactNode;
}) {
  // Without ffmpeg there may be no rows at all, not merely no picture row.
  const sayNoFfmpeg = useFfmpegMissing() && !rows.some((row) => row.heading === 'Picture');
  // The studios' logos have a plate of their own, after the three groups.
  const studio = rows.flatMap((row) => row.badges).find((badge) => badge.logos);
  const groups = rows
    .map((row) => ({ ...row, badges: row.badges.filter((badge) => badge !== studio) }))
    .filter((row) => row.badges.length > 0);
  if (fileAction && !groups.some((row) => row.heading === 'File'))
    groups.push({ heading: 'File', badges: [] });
  if (groups.length === 0 && !studio && !sayNoFfmpeg) return null;

  // Several sound tracks make that group tall, so Picture and File take two
  // lines beside it rather than leave it standing over empty room.
  const twoLines = (groups.find((row) => row.heading === 'Sound')?.badges.length ?? 0) > 1;

  return (
    <div className={small ? 'media-badges small' : 'media-badges'}>
      {/* What all the groups are about, so above all of them. */}
      {heading && groups.length > 0 && <p className="media-badges-heading">{heading}</p>}
      <div className="badge-groups">
        {/* Said where the missing rows would be, not only in Settings: nothing
            else on this page hints that they exist. */}
        {sayNoFfmpeg && (
          <p className="media-badges-note">
            The picture and sound details appear here once Skrin can find ffmpeg. Settings, under
            Skipping intros, says how.
          </p>
        )}
        {groups.map((row) => {
          const items = inPlates(row.badges);
          // Two lists, each of which may still wrap in a narrow window.
          const half = Math.ceil(items.length / 2);
          const lines =
            twoLines && row.heading !== 'Sound' && items.length > 2
              ? [items.slice(0, half), items.slice(half)]
              : items.length > 0
                ? [items]
                : [];
          return (
            <section className={`badge-row ${row.heading.toLowerCase()}`} key={row.heading}>
              <div className="badge-row-head">
                <h2 className="badge-row-heading">{row.heading}</h2>
                {row.heading === 'File' && fileAction}
              </div>
              {lines.map((line, at) => (
                <ul className={lines.length > 1 ? 'badge-list split' : 'badge-list'} key={at}>
                  {line.map((badges) => (
                    <li className="media-badge" key={`${badges[0].label}|${badges[0].value}`}>
                      {badges.map((badge) => (
                        <InWords badge={badge} key={`${badge.label}|${badge.value}`} />
                      ))}
                      <Drawn badges={badges} />
                    </li>
                  ))}
                </ul>
              ))}
            </section>
          );
        })}
        {studio?.logos && (
          <div className="media-studio">
            <h2 className="badge-row-heading" aria-hidden="true">
              {studio.logos.length > 1 ? `${studio.label}s` : studio.label}
            </h2>
            <InWords badge={studio} />
            {studio.logos.map((logo) => (
              <StudioLogo key={logo.name} studio={logo} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * A film's HDR kinds (Dolby Vision, HDR10) stand under one sun with both
 * names; every other fact has a place of its own.
 */
function inPlates(badges: BadgeRow['badges']): BadgeRow['badges'][] {
  const isHdr = (badge: BadgeRow['badges'][number]) =>
    !!badge.marks?.length && badge.marks.every((mark) => mark.kind === 'hdr');
  const hdr = badges.filter(isHdr);
  return badges.flatMap((badge) => (!isHdr(badge) ? [[badge]] : badge === hdr[0] ? [hdr] : []));
}

/** The marks of one place in a row. */
function Drawn({ badges }: { badges: BadgeRow['badges'] }) {
  const all = badges.flatMap((badge) =>
    (badge.marks ?? [{ kind: 'written' as const, name: badge.value }]).map((mark, i, of) => ({
      mark,
      share: i === of.length - 1 ? badge.share : undefined,
    }))
  );
  // One sun for all of them: rays of two lengths if any changes by scene.
  const moving = all.some(({ mark }) => mark.kind === 'hdr' && mark.moving);
  return all.map(({ mark, share }, i) => (
    <Fragment key={i}>
      <span className="mark" aria-hidden="true">
        <FactMark
          mark={mark.kind === 'hdr' ? { ...mark, moving, bare: i > 0 && badges.length > 1 } : mark}
        />
      </span>
      {share && (
        <span className="mark-share" aria-hidden="true">
          {share}
        </span>
      )}
    </Fragment>
  ));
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
