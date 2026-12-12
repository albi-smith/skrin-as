/**
 * A season's episodes on a show's page: two columns where there is room, one
 * where there is not, read across like a page. Each is a still, its number
 * and name, its length and two lines about it, with a tick and a plus beside
 * it.
 *
 * The grid is Skrin's own engine's (TileGrid.tsx): Up and Down stay in their
 * column, Left and Right go through an episode's own controls and on to the
 * one beside it. Episodes the provider knows of and the library does not hold
 * are shown dimmed, never hidden: a season with gaps should look like one.
 */
import Art from './Art';
import FocusButton from './FocusButton';
import { FocusProvider } from './FocusGroup';
import Icon from './Icon';
import TileGrid from './TileGrid';
import { runtimeLabel } from './aboutTitle';
import { useFocusLeaf, useNavGroup } from './focusGroups';
import type { Episode } from './api';

export default function EpisodeList({
  episodes,
  focusKey,
  firstKey,
  differencesOf,
  onPlay,
  onToggleWatched,
  onAddToPlaylist,
}: {
  episodes: Episode[];
  focusKey: string;
  /** The first episode held: where arriving lands. */
  firstKey: string;
  /** What an episode has that its season mostly does not: `720p`, `SDR`. */
  differencesOf: (episode: Episode) => string[] | undefined;
  onPlay: (episode: Episode) => void;
  onToggleWatched: (episode: Episode) => void;
  onAddToPlaylist: (episode: Episode) => void;
}) {
  const first = episodes.find((e) => e.file_path)?.id ?? null;
  return (
    <TileGrid
      className="episode-list"
      focusKey={focusKey}
      count={first === null ? 0 : episodes.length}
      current={firstKey}
    >
      {episodes.map((episode) => (
        <EpisodeRow
          key={episode.id}
          episode={episode}
          differences={differencesOf(episode)}
          focusKey={episode.id === first ? firstKey : undefined}
          onPlay={() => onPlay(episode)}
          onToggleWatched={() => onToggleWatched(episode)}
          onAddToPlaylist={() => onAddToPlaylist(episode)}
        />
      ))}
    </TileGrid>
  );
}

/**
 * How far into an episode the resume point sits, as a percentage — or null when
 * there is nothing worth drawing.
 *
 * A watched episode never shows a bar: the tick already says so, and a finished
 * file can hold any position at all (marking one watched by hand leaves whatever
 * position it had). Under 1% is a stray press rather than progress.
 */
function progressPercent(episode: Episode): number | null {
  if (episode.watched) return null;
  const { position_secs: position, duration_secs: total } = episode;
  if (!position || !total || total <= 0) return null;
  const pct = (position / total) * 100;
  return pct >= 1 ? Math.min(pct, 100) : null;
}

interface EpisodeRowProps {
  episode: Episode;
  /** What this episode has that its season mostly does not: `720p`, `SDR`. */
  differences?: string[];
  onPlay: () => void;
  onToggleWatched: () => void;
  onAddToPlaylist: () => void;
  focusKey?: string;
}

function EpisodeRow(props: EpisodeRowProps) {
  // An episode the library does not hold has nothing to play and nothing to
  // mark: a place in the grid the ring passes over, never lands on.
  return props.episode.file_path ? (
    <PlayableEpisodeRow {...props} />
  ) : (
    <MissingEpisodeRow episode={props.episode} />
  );
}

/**
 * A row the library actually holds.
 *
 * The row is an area of three controls, not one control: Left and Right move
 * between playing the episode, marking it watched and adding it to a
 * playlist; Up and Down move between rows. Its children are declared in
 * components of their own, under the row's provider, so they register in the
 * row and not in the episode list.
 */
function PlayableEpisodeRow({
  episode,
  differences,
  onPlay,
  onToggleWatched,
  onAddToPlaylist,
  focusKey,
}: EpisodeRowProps) {
  // A row of three, coming back to the one last held, as the list does.
  const { ref, focusKey: rowKey, hasFocusedChild } = useNavGroup(
    { kind: 'row', remember: true },
    { focusKey }
  );

  return (
    <FocusProvider value={rowKey}>
      <div
        ref={ref}
        className={`episode-row ${hasFocusedChild ? 'row-active' : ''} ${
          episode.watched ? 'watched' : ''
        }`}
      >
        <EpisodePlayArea episode={episode} differences={differences} onPlay={onPlay} />
        {/* Two quiet marks; each says what it does in words under it while it
            has the ring or the pointer, so the row never changes width. */}
        <FocusButton
          className={`watched-toggle ${episode.watched ? 'on' : ''}`}
          label={episode.watched ? 'Watched. Press to mark as not watched' : 'Mark watched'}
          onSelect={onToggleWatched}
        >
          <Icon name="check" />
          <span className="episode-hint" aria-hidden="true">
            {episode.watched ? 'Mark as not watched' : 'Mark watched'}
          </span>
        </FocusButton>
        {/* Just this episode into a playlist (owner, 2026-10-18): a "+" only,
            as words on every row would look busy, and as quiet as the tick. */}
        <FocusButton
          className="episode-add"
          label="Add to a playlist"
          onSelect={onAddToPlaylist}
        >
          <Icon name="plus" />
          <span className="episode-hint" aria-hidden="true">
            Add to a playlist
          </span>
        </FocusButton>
      </div>
    </FocusProvider>
  );
}

/** The part of the row that plays the episode: still, title, overview, runtime. */
function EpisodePlayArea({
  episode,
  differences,
  onPlay,
}: {
  episode: Episode;
  differences?: string[];
  onPlay: () => void;
}) {
  // A season runs off the bottom of the screen: the one scroll rule keeps
  // the row holding the ring in sight (focusScroll.ts).
  const { ref, focused, navProps } = useFocusLeaf<HTMLDivElement>({
    focusKey: `episode:${episode.id}`,
    onSelect: onPlay,
  });

  const percent = progressPercent(episode);

  return (
    <div
      ref={ref}
      className={`episode-main ${focused ? 'focused' : ''}`}
      onClick={onPlay}
      {...navProps}
    >
      <div className="episode-still">
        <Art
          local={episode.still_path}
          remote={episode.still_url}
          lazy
          fallback={<div className="episode-still-empty" />}
        />
        {episode.watched && (
          <span className="episode-watched-badge" role="img" aria-label="watched">
            <Icon name="check" />
          </span>
        )}
        {percent !== null && (
          <span className="episode-progress">
            <span className="episode-progress-fill" style={{ width: `${percent}%` }} />
          </span>
        )}
      </div>
      <div className="episode-text">
        <div className="episode-name">
          <EpisodeName episode={episode} />
          {episode.runtime_mins ? (
            <span className="episode-runtime">{runtimeLabel(episode.runtime_mins)}</span>
          ) : null}
          {/* Only where this episode is not like its season; a season all
              alike shows none. */}
          {differences?.map((difference) => (
            <span className="episode-difference" key={difference}>
              {difference}
            </span>
          ))}
        </div>
        {episode.overview && <p className="episode-overview">{episode.overview}</p>}
      </div>
    </div>
  );
}

/** "3. The name", or only "Episode 3" for one without a name. */
function EpisodeName({ episode }: { episode: Episode }) {
  return (
    <span className="episode-title">
      {episode.name ? `${episode.episode}. ${episode.name}` : `Episode ${episode.episode}`}
    </span>
  );
}

/**
 * A gap in the season: shown, greyed, and no place for the ring. It still
 * counts in the grid, or Up and Down would land in the wrong column.
 */
function MissingEpisodeRow({ episode }: { episode: Episode }) {
  const { ref } = useNavGroup({ kind: 'row' }, { focusable: false });
  return (
    <div className="episode-row missing" ref={ref}>
      <div className="episode-main">
        <div className="episode-still">
          <Art
            local={episode.still_path}
            remote={episode.still_url}
            lazy
            fallback={<div className="episode-still-empty" />}
          />
        </div>
        <div className="episode-text">
          <div className="episode-name">
            <EpisodeName episode={episode} />
            <span className="episode-missing-tag">Not in your library</span>
          </div>
          {episode.overview && <p className="episode-overview">{episode.overview}</p>}
        </div>
      </div>
    </div>
  );
}
