/**
 * The Library tab (library-2, round 19): the video folders and the playlists
 * in a list at the left, the chosen one's content at the right. The content
 * changes on OK, not while the ring passes. Add a folder, New playlist and
 * Manage folders stand at the top beside Filter. Folders depends on the layout
 * (owner, 2026-10-18): in the TV layout it is Skrin's own browser
 * (FoldersPage.tsx), as a sofa has no Explorer; at a desk it is "Add a
 * folder" — the system's folder window at once, then the same questions
 * (AddFolder.tsx).
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import AddFolder from './AddFolder';
import DiscButton from './DiscButton';
import FocusGroup, { FocusProvider } from './FocusGroup';
import { useNavGroup } from './focusGroups';
import { Landing } from './Landing';
import LibrarySide, { folderKey, PLAYLISTS_KEY, sideListKey } from './LibrarySide';
import { PlaylistPage, PlaylistsPage } from './PlaylistsPages';
import { VideosPage } from './VideosPages';
import { navFocus } from './focusStore';
import { userError } from './errors';
import { useTvMode } from './tv';
import { chooseFolder } from '../library/folders';
import { listPlaylists, type PlaylistSummary } from '../library/playlists';
import { runScanPipeline } from '../library/pipeline';
import { videosRoots } from '../library/videos';
import type { LibraryRoot } from '../library/api';
import type { PlaybackTarget } from '../player/api';

/** What the Library shows, as a step of the app's history. */
export type LibraryView =
  | { name: 'library' }
  // `enter` changes when OK chose it in the list; `naming` when New playlist was pressed.
  | { name: 'videos'; root: LibraryRoot; enter?: number }
  | { name: 'playlists'; enter?: number; naming?: number }
  | { name: 'playlist'; id: number; enter?: number };

export default function LibraryShell({
  view,
  roots,
  filesChanged,
  onShow,
  onPlay,
  onFolders,
  onSettings,
  onLibraryChanged,
}: {
  view: LibraryView;
  roots: LibraryRoot[];
  filesChanged: number;
  /** Another part of the Library, in place of this one (Back leaves the Library). */
  onShow: (view: LibraryView) => void;
  onPlay: (target: PlaybackTarget) => void;
  onFolders: () => void;
  onSettings: () => void;
  onLibraryChanged: () => void;
}) {
  const { ref, focusKey } = useNavGroup<HTMLDivElement>({ kind: 'row' }, { focusKey: 'library-page' });
  const tv = useTvMode();
  const folders = videosRoots(roots);
  const [lists, setLists] = useState<PlaylistSummary[] | null>(null);
  const loadLists = useCallback(() => {
    listPlaylists()
      .then(setLists)
      .catch((e) => {
        console.warn('playlists unavailable', e);
        setLists([]);
      });
  }, []);
  useEffect(loadLists, [loadLists]);

  // Arrived from the top bar: the first folder, or else the first playlist.
  const shown: LibraryView =
    view.name !== 'library'
      ? view
      : folders[0]
        ? { name: 'videos', root: folders[0] }
        : lists?.[0]
          ? { name: 'playlist', id: lists[0].id }
          : view;
  const chosen =
    shown.name === 'videos'
      ? folderKey(shown.root.id)
      : shown.name === 'playlist'
        ? sideListKey(shown.id)
        : PLAYLISTS_KEY;
  const land = view.name !== 'library';

  /** The folder the system's window gave, while its questions are asked. */
  const [picked, setPicked] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pick = () => {
    setNote(null);
    setError(null);
    chooseFolder('the library')
      .then((path) => path && setPicked(path))
      .catch((e: unknown) => setError(userError(e)));
  };

  // Back on the button when the questions go away, as the page is drawn
  // without them (the button is registered by then).
  const asking = picked !== null;
  const wasAsking = useRef(false);
  useLayoutEffect(() => {
    if (wasAsking.current && !asking) navFocus('library:folders');
    wasAsking.current = asking;
  }, [asking]);

  const added = (name: string) => {
    setPicked(null);
    setNote(`Added ${name} to the library. Scanning it now.`);
    onLibraryChanged();
    void runScanPipeline()
      .then((outcome) => {
        if (outcome.status === 'failed') setError(outcome.error);
        else if (outcome.status === 'skipped')
          setNote(`Added ${name}. A scan is already running; it is picked up by the next one.`);
        else setNote(`Added ${name} to the library and scanned it.`);
      })
      .catch((e: unknown) => setError(userError(e)))
      .finally(onLibraryChanged);
  };

  // Back while the questions are up only puts them away, as on Folders.
  // Capture phase, so Browse does not also leave the page; in a text box
  // Backspace deletes.
  useEffect(() => {
    if (!picked) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' && e.key !== 'Backspace' && e.key !== 'BrowserBack') return;
      if (e.defaultPrevented) return;
      const target = e.target as HTMLElement;
      e.stopPropagation();
      if (target.tagName === 'INPUT') {
        if (e.key === 'Backspace') return;
        e.preventDefault();
        target.blur();
        return;
      }
      e.preventDefault();
      setPicked(null);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [picked]);

  const actions = (
    <>
      {tv ? (
        <DiscButton icon="folder" focusKey="library:folders" className="side" title="Drives, network, anything to play" onSelect={onFolders}>
          Folders
        </DiscButton>
      ) : (
        <DiscButton icon="folder" focusKey="library:folders" className="side" title="Movies, TV shows or videos" onSelect={pick}>
          Add a folder
        </DiscButton>
      )}
      <DiscButton
        icon="plus"
        focusKey="library:new-playlist"
        className="side"
        onSelect={() => onShow({ name: 'playlists', naming: Date.now() })}
      >
        New playlist
      </DiscButton>
      <DiscButton icon="list" focusKey="library:settings" className="side" onSelect={onSettings}>
        Manage folders
      </DiscButton>
    </>
  );

  return (
    <FocusProvider value={focusKey}>
      <div className="search library-page" ref={ref}>
        {!land && lists !== null && <Landing at={chosen} />}
        <LibrarySide
          folders={folders}
          lists={lists ?? []}
          chosen={chosen}
          onFolder={(root) => onShow({ name: 'videos', root, enter: Date.now() })}
          onPlaylist={(id) => onShow({ name: 'playlist', id, enter: Date.now() })}
          onPlaylists={() => onShow({ name: 'playlists', enter: Date.now() })}
        />
        <FocusGroup kind="panel" focusKey="library-content" className="library-content">
          {picked && <AddFolder key={picked} path={picked} onAdded={added} onCancel={() => setPicked(null)} />}
          {note && <p className="settings-note">{note}</p>}
          {error && <p className="leave-error">{error}</p>}
          {shown.name === 'videos' && (
            <VideosPage
              key={shown.root.id}
              root={shown.root}
              filesChanged={filesChanged}
              onPlay={onPlay}
              actions={actions}
              land={land}
              enter={shown.enter}
            />
          )}
          {shown.name === 'playlist' && (
            <PlaylistPage
              key={shown.id}
              id={shown.id}
              onPlay={onPlay}
              onDeleted={() => onShow({ name: 'playlists' })}
              onChanged={loadLists}
              actions={actions}
              land={land}
              enter={shown.enter}
            />
          )}
          {shown.name === 'playlists' && (
            <PlaylistsPage
              onOpen={(id) => onShow({ name: 'playlist', id, enter: Date.now() })}
              actions={actions}
              land={land}
              enter={shown.enter}
              naming={shown.naming}
              onChanged={loadLists}
            />
          )}
          {shown.name === 'library' && (
            <>
              <FocusGroup kind="row" className="grid-head">
                <h2 className="grid-heading">Your videos</h2>
                {actions}
              </FocusGroup>
              <p className="muted library-empty">
                Home videos, concerts, anything that is not a film or a show: add a Videos folder, and it
                appears in the list.
              </p>
            </>
          )}
        </FocusGroup>
      </div>
    </FocusProvider>
  );
}
