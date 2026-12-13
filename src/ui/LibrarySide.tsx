/** The Library's list: the video folders and the playlists, one of them chosen. */
import FocusButton from './FocusButton';
import FocusGroup from './FocusGroup';
import Icon, { type IconName } from './Icon';
import type { LibraryRoot } from '../library/api';
import type { PlaylistSummary } from '../library/playlists';

export const folderKey = (id: number) => `library:${id}`;
export const sideListKey = (id: number) => `library:playlist:${id}`;
export const PLAYLISTS_KEY = 'library:playlists';

export default function LibrarySide({
  folders,
  lists,
  chosen,
  onFolder,
  onPlaylist,
  onPlaylists,
}: {
  folders: LibraryRoot[];
  lists: PlaylistSummary[];
  /** The focus key of the row whose content is shown. */
  chosen: string;
  onFolder: (root: LibraryRoot) => void;
  onPlaylist: (id: number) => void;
  onPlaylists: () => void;
}) {
  const row = (key: string, icon: IconName, name: string, count: number | null, onSelect: () => void) => (
    <FocusButton
      key={key}
      focusKey={key}
      label={name}
      className={`side-row${key === chosen ? ' chosen' : ''}`}
      onSelect={onSelect}
    >
      <Icon
        name={key === chosen ? 'check' : icon}
        className={key === chosen ? 'side-check' : undefined}
      />
      <span className="side-name">{name}</span>
      {count !== null && <span className="side-count">{count}</span>}
    </FocusButton>
  );
  return (
    <FocusGroup kind="panel" focusKey="library-side" current={chosen} className="library-side">
      <h2 className="grid-heading">Library</h2>
      {folders.length > 0 && <h3 className="side-label">Your videos</h3>}
      {folders.map((root) =>
        row(folderKey(root.id), 'folder', root.name ?? root.path, root.file_count, () => onFolder(root))
      )}
      {/* The word opens every playlist, with New playlist and Import. */}
      <FocusButton
        focusKey={PLAYLISTS_KEY}
        className={`side-label side-label-open${chosen === PLAYLISTS_KEY ? ' chosen' : ''}`}
        onSelect={onPlaylists}
      >
        Playlists
      </FocusButton>
      {lists.map((list) =>
        row(sideListKey(list.id), 'playlist', list.name, list.count, () => onPlaylist(list.id))
      )}
    </FocusGroup>
  );
}
