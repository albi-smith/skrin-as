/**
 * The badge rows on a detail page — picture, sound, file — for one file. See
 * `badges.ts` for what each says and where it comes from.
 *
 * Nothing here takes focus: the badges are read, not pressed, and a remote
 * stepping through a dozen tiles on its way from Play to the episode list
 * would be a remote made worse.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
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
  // The studios' logos have a plate of their own, after the three groups: two,
  // large enough to know at a glance. The rest are read out with them.
  const studio = rows.flatMap((row) => row.badges).find((badge) => badge.logos);
  const groups = rows
    .map((row) => ({ ...row, badges: row.badges.filter((badge) => badge !== studio) }))
    .filter((row) => row.badges.length > 0);
  if (fileAction && !groups.some((row) => row.heading === 'File'))
    groups.push({ heading: 'File', badges: [] });
  if (groups.length === 0 && !studio && !sayNoFfmpeg) return null;

  return (
    <div className={small ? 'media-badges small' : 'media-badges'}>
      <div className="badge-groups">
        {/* Said where the missing rows would be, not only in Settings: nothing
            else on this page hints that they exist. */}
        {sayNoFfmpeg && (
          <p className="media-badges-note">
            The picture and sound details appear here once Skrin can find ffmpeg. Settings, under
            Skipping intros, says how.
          </p>
        )}
        {groups.map((row, i) => (
          <section className={`badge-row ${row.heading.toLowerCase()}`} key={row.heading}>
            <div className="badge-row-head">
              <h2 className="badge-row-heading">{row.heading}</h2>
              {i === 0 && heading && <p className="media-badges-heading">{heading}</p>}
              {row.heading === 'File' && fileAction}
            </div>
            {row.badges.length > 0 && (
              <ul className="badge-list">
                {row.badges.map((badge) => (
                  <li className="media-badge" key={`${badge.label}|${badge.value}`}>
                    <InWords badge={badge} />
                    {(badge.marks ?? [{ kind: 'written' as const, name: badge.value }]).map(
                      (mark, i) => (
                        <span className="mark" aria-hidden="true" key={i}>
                          <FactMark mark={mark} />
                        </span>
                      )
                    )}
                    {badge.share && (
                      <span className="mark-share" aria-hidden="true">
                        {badge.share}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
        {studio?.logos && (
          <div className="media-studio">
            <InWords badge={studio} />
            {studio.logos.slice(0, 2).map((logo) => (
              <StudioLogo key={logo.name} studio={logo} />
            ))}
          </div>
        )}
      </div>
    </div>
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

/**
 * A studio's logo in white — or, for light lettering on a solid plate, the
 * plate in white with the lettering cut out, which plain white turned into a
 * blank block; and the studio's name for a logo that would be a blank block
 * whatever was done (logoCutOut.ts).
 */
function StudioLogo({ studio }: { studio: Studio }) {
  const cut = useLetteringCutOut(studio.logo_path, studio.logo_url);
  if (cut === 'name') return <b>{studio.name}</b>;
  if (cut)
    return <img className="media-badge-logo cut-out" src={cut.image} alt="" draggable={false} />;
  return (
    <Art
      className="media-badge-logo"
      local={studio.logo_path}
      remote={studio.logo_url}
      fallback={<b>{studio.name}</b>}
    />
  );
}
