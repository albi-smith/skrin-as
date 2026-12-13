/**
 * A Videos folder's content (LOCAL-MEDIA.md phase 2), shown at the right of
 * the Library's list (LibraryShell.tsx): its files as they lie on disk, its
 * own first, then one group per sub-folder, each with Play all, which plays
 * through the group by the same previous/next steps an episode uses
 * (`videos::adjacent`), and Add to playlist. Each tile's picture is a frame
 * from the file (`videos.rs`), asked for one at a time once the page is up,
 * the tiles on screen first (`frameQueue.ts`); until then, and wherever none
 * can be taken (on Android always), a plain picture.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import DiscButton from './DiscButton';
import { Landing } from './Landing';
import { runtimeLabel } from './aboutTitle';
import FocusButton from './FocusButton';
import { FilterBar, FilterButton, NothingMatches, matches, usePageFilter } from './pageFilter';
import Art from './Art';
import MediaBadges from './MediaBadges';
import FocusGroup, { FocusProvider } from './FocusGroup';
import { PlaylistDialog } from './PlaylistPicker';
import type { NewItem } from '../library/playlists';
import TileGrid from './TileGrid';
import LetterRail from './LetterRail';
import { LETTERS_FROM, lettersIn } from './letterJump';
import { navFocus } from './focusStore';
import { useNavGroup } from './focusGroups';
import { framesOnScreen, onFrame, wantFrames } from '../library/frameQueue';
import type { LibraryRoot } from '../library/api';
import type { PlaybackTarget } from '../player/api';
import {
  groupVideos,
  listVideos,
  playAllStart,
  videoDate,
  videoName,
  videoTarget,
  type VideoItem,
} from '../library/videos';

const VIDEOS_FOCUS_KEY = 'videos-page';

export function VideosPage({
  root,
  filesChanged = 0,
  onPlay,
  actions,
  land,
  enter,
}: {
  root: LibraryRoot;
  /** Changes when a file was relinked or taken out (MissingFile.tsx): read the folder again. */
  filesChanged?: number;
  onPlay: (target: PlaybackTarget) => void;
  /** The Library's own buttons, beside Filter. */
  actions?: ReactNode;
  /** Land on the first video when the page arrives. */
  land: boolean;
  /** Changes when OK chose this folder in the list: the ring goes to its first video. */
  enter?: number;
}) {
  const [videos, setVideos] = useState<VideoItem[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    listVideos(root.id)
      .then((list) => {
        if (!live) return;
        setVideos(list);
        const order = groupVideos(list, root.path).flatMap((g) => g.items);
        wantFrames(order.filter((v) => v.frame === null).map((v) => v.id));
      })
      .catch((e) => live && setFailed(String(e)));
    return () => {
      live = false;
    };
  }, [root.id, root.path, filesChanged]);

  // Frames arrive one at a time, the tiles on screen first (frameQueue.ts);
  // the rest go on after the page is left.
  useEffect(
    () =>
      onFrame((id, frame) =>
        setVideos((list) => list && list.map((v) => (v.id === id ? { ...v, frame } : v)))
      ),
    []
  );
  const tiles = videos?.length ?? 0;
  useEffect(() => {
    if (!tiles) return;
    const shown = new Set<number>();
    const seen = new IntersectionObserver((entries) => {
      for (const e of entries) {
        const id = Number((e.target as HTMLElement).dataset.video);
        if (e.isIntersecting) shown.add(id);
        else shown.delete(id);
      }
      framesOnScreen(new Set(shown));
    });
    document.querySelectorAll('.videos-page [data-video]').forEach((tile) => seen.observe(tile));
    return () => {
      seen.disconnect();
      framesOnScreen(new Set());
    };
  }, [tiles]);

  // Typing narrows the page (pageFilter.ts, round 14 D1): by the name shown.
  const filter = usePageFilter();
  const groups = useMemo(
    () =>
      groupVideos(
        (videos ?? []).filter((v) => matches(videoName(v.file_name), filter.text)),
        root.path
      ),
    [videos, root.path, filter.text]
  );
  // Jump by letter in a long folder with no subfolders: only then is the
  // whole page one order by name.
  const flat = groups.length === 1 && groups[0].items.length >= LETTERS_FROM ? groups[0].items : null;
  const letters = useMemo(() => (flat ? lettersIn(flat.map((v) => videoName(v.file_name))) : []), [flat]);
  const names = useMemo(() => new Map((flat ?? []).map((v) => [`video:${v.id}`, videoName(v.file_name)])), [flat]);
  const nameOf = useCallback((key: string) => names.get(key), [names]);
  /** A group being added to a playlist, and the sentence after. */
  const [adding, setAdding] = useState<{ what: string; items: NewItem[] } | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  /** The video in hand — focused or under the pointer — whose badges show. */
  const [shown, setShown] = useState<VideoItem | null>(null);
  const first = groups[0]?.items[0];
  // Entered from the list at the left, the ring goes to the first video.
  const { ref, focusKey } = useNavGroup(
    { kind: 'column', current: first ? `video:${first.id}` : undefined },
    { focusKey: VIDEOS_FOCUS_KEY }
  );
  const entered = useRef<number | undefined>(undefined);
  useLayoutEffect(() => {
    if (!enter || entered.current === enter || !first) return;
    entered.current = enter;
    navFocus(`video:${first.id}`);
  }, [enter, first]);

  return (
    <FocusProvider value={focusKey}>
      <div className={`videos-page${letters.length > 1 ? ' has-letter-rail' : ''}`} ref={ref}>
        {land && <Landing at={first ? `video:${first.id}` : null} />}
        <FocusGroup kind="row" className="grid-head">
          <h2 className="grid-heading">
            {root.name ?? root.path} <span>{videos?.length ?? ''}</span>
          </h2>
          {actions}
          {(videos?.length ?? 0) > 0 && <FilterButton filter={filter} />}
        </FocusGroup>
        <FilterBar filter={filter} />
        {(videos?.length ?? 0) > 0 && groups.length === 0 && <NothingMatches filter={filter} />}
        {failed && <p className="muted">{failed}</p>}
        {added && <p className="muted videos-added">{added}</p>}
        {adding && (
          <PlaylistDialog
            items={adding.items}
            what={adding.what}
            onClose={(message) => {
              setAdding(null);
              setAdded(message);
            }}
          />
        )}
        {videos !== null && videos.length === 0 && (
          <p className="muted">No videos here yet. Skrin scans this folder every time it starts.</p>
        )}
        {groups.map((group) => (
          <section key={group.dir} className="videos-group">
            {/* The row is there even with no heading (a folder holding only
                its own videos), or its videos could be added to a playlist
                only from the player. A row that is arrived at on Play all,
                and left by its own box: + Playlist beside it lies between
                two tiles, and the engines disagreed on which was nearer. */}
            <FocusGroup kind="row" current={`video-group:${group.dir}`} className="videos-group-head">
              {(group.name || groups.length > 1) && (
                <h3 className="section-heading">
                  {group.name || 'In this folder'} <span>{group.items.length}</span>
                </h3>
              )}
              <DiscButton
                icon="play"
                focusKey={`video-group:${group.dir}`}
                className="side"
                onSelect={() => {
                  const start = playAllStart(group);
                  if (start) onPlay(videoTarget(start));
                }}
              >
                Play all
              </DiscButton>
              <DiscButton
                icon="plus"
                className="side"
                label="Add to playlist"
                onSelect={() =>
                  setAdding({
                    what: group.name
                      ? `“${group.name}”`
                      : group.items.length === 1
                        ? `“${videoName(group.items[0].file_name)}”`
                        : 'these videos',
                    items: group.items.map((v) => ({ path: v.path, file_id: v.id })),
                  })
                }
              >
                Playlist
              </DiscButton>
            </FocusGroup>
            <FocusGroup kind="row">
              <TileGrid className="videos-tiles" focusKey={`video-tiles:${group.dir}`} count={group.items.length}>
                {group.items.map((video) => (
                  <VideoTile
                    key={video.id}
                    video={video}
                    onPlay={onPlay}
                    onHighlight={() => setShown(video)}
                  />
                ))}
              </TileGrid>
              {letters.length > 1 && (
                <LetterRail
                  letters={letters}
                  gridKey={`video-tiles:${group.dir}`}
                  nameOf={nameOf}
                  onJump={(index) => navFocus(`video:${group.items[index].id}`)}
                />
              )}
            </FocusGroup>
          </section>
        ))}
        {shown && (
          // What the file holds, as a film's page shows it; kept in view at
          // the foot of the page, since the tile in hand may be far down.
          <div className="video-facts">
            <div className="video-facts-name">{videoName(shown.file_name)}</div>
            <MediaBadges fileId={shown.id} kind="video" studios={[]} />
          </div>
        )}
      </div>
    </FocusProvider>
  );
}

export function VideoTile({
  video,
  onPlay,
  onHighlight,
}: {
  video: VideoItem;
  onPlay: (t: PlaybackTarget) => void;
  /** The tile is focused or under the pointer. */
  onHighlight?: () => void;
}) {
  const percent =
    video.duration_secs && !video.completed
      ? Math.min(100, (video.position_secs / video.duration_secs) * 100)
      : 0;
  const date = videoDate(video.file_name, video.modified_at);
  return (
    <FocusButton
      focusKey={`video:${video.id}`}
      // Read out by its name; the date is drawn under it.
      label={videoName(video.file_name)}
      className="video-tile"
      onSelect={() => onPlay(videoTarget(video))}
      onHighlight={onHighlight}
    >
      <span className="video-tile-art" data-video={video.id}>
        <Art local={video.frame} remote={null} lazy fallback={<span className="video-tile-plain">▶</span>} />
        {percent > 0 && (
          <span className="continue-progress">
            <span className="continue-progress-fill" style={{ width: `${percent}%` }} />
          </span>
        )}
        {video.completed && <span className="video-tile-watched" aria-label="Watched">✓</span>}
      </span>
      <span className="video-tile-head">
        <span className="video-tile-name">{videoName(video.file_name)}</span>
        {video.duration_secs !== null && video.duration_secs >= 60 && (
          <span className="video-tile-time">{runtimeLabel(Math.round(video.duration_secs / 60))}</span>
        )}
      </span>
      {date && (
        <span className="video-tile-date">
          {/* As the other dates in Skrin are written (AccountSection). */}
          {date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}
        </span>
      )}
    </FocusButton>
  );
}
