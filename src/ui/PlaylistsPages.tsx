/**
 * Library → Playlists, and one playlist (LOCAL-MEDIA.md phase 5,
 * `playlists.rs`).
 *
 * The Playlists page holds a tile per playlist, the newest-touched first, a
 * New playlist, and — where the system has a file picker (desktops) — an
 * `.m3u` to import. A playlist's page plays it (carrying on at the item last
 * started), renames, exports and deletes it, and lists its items, each with
 * Play, Up, Down and Remove. Played from here, previous/next and Up next
 * follow the playlist (useNeighbours.ts).
 */
import { open, save } from '@tauri-apps/plugin-dialog';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Landing } from './Landing';
import Art from './Art';
import ConfirmButton from './ConfirmButton';
import FocusButton from './FocusButton';
import DiscButton from './DiscButton';
import Icon from './Icon';
import FocusGroup, { FocusProvider } from './FocusGroup';
import { useNavGroup } from './focusGroups';
import FocusInput from './FocusInput';
import TileGrid from './TileGrid';
import { navFocus } from './focusStore';
import { count } from './format';
import { runtimeLabel } from './aboutTitle';
import { userError } from './errors';
import { RailCards, RailHeading, useRailArea } from './Rail';
import { useCapabilities } from '../capabilities';
import type { PlaybackTarget } from '../player/api';
import type { Start } from './waitingStart';
import {
  createPlaylist,
  deletePlaylist,
  entryLabel,
  exportPlaylist,
  importedMessage,
  importPlaylist,
  listPlaylists,
  movePlaylistItem,
  playlistEntries,
  playlistStep,
  playlistTarget,
  removePlaylistItem,
  renamePlaylist,
  setPlaylistMode,
  startEntry,
  type PlaylistEntry,
  type PlaylistSummary,
} from '../library/playlists';

const PLAYLISTS_FOCUS_KEY = 'playlists-page';
const PLAYLIST_FOCUS_KEY = 'playlist-page';
const playlistTileKey = (id: number) => `playlist:${id}`;
const NEW_KEY = 'playlists:new';
const NEW_NAME_KEY = 'playlists:new-name';
const PLAY_KEY = 'playlist:play';
const RENAME_KEY = 'playlist:rename';
const RENAME_INPUT_KEY = 'playlist:rename-input';
const M3U = [{ name: 'Playlist', extensions: ['m3u', 'm3u8'] }];

/** A playlist's tile, here and on Home's rail. */
export function PlaylistTile({
  list,
  focusKey,
  onSelect,
}: {
  list: PlaylistSummary;
  focusKey?: string;
  onSelect: () => void;
}) {
  return (
    <FocusButton focusKey={focusKey} label={list.name} className="video-tile playlist-tile" onSelect={onSelect}>
      <span className="video-tile-art">
        <Art
          local={list.image_path}
          remote={list.image_url}
          lazy
          fallback={<span className="video-tile-plain">≡</span>}
        />
      </span>
      <span className="video-tile-name">{list.name}</span>
      <span className="video-tile-date">{count(list.count, 'item')}</span>
    </FocusButton>
  );
}

export function PlaylistsPage({
  onOpen,
  actions,
  land,
  enter,
  naming: askName,
  onChanged,
}: {
  onOpen: (id: number) => void;
  /** The Library's own buttons, beside the heading. */
  actions?: ReactNode;
  land: boolean;
  enter?: number;
  /** Changes when New playlist was pressed at the top: the name box opens. */
  naming?: number;
  onChanged: () => void;
}) {
  const can = useCapabilities();
  const [lists, setLists] = useState<PlaylistSummary[] | null>(null);
  const [naming, setNaming] = useState<string | null>(null);
  const asked = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!askName || asked.current === askName) return;
    asked.current = askName;
    setNaming('');
  }, [askName]);
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(() => {
    listPlaylists()
      .then(setLists)
      .catch((e) => setNote(userError(e)));
  }, []);
  useEffect(load, [load]);

  const first = lists?.[0];
  const landing = lists === null ? null : first ? playlistTileKey(first.id) : NEW_KEY;
  const { ref, focusKey } = useNavGroup({ kind: 'column', current: landing ?? undefined }, { focusKey: PLAYLISTS_FOCUS_KEY });
  const entered = useRef<number | undefined>(undefined);
  useLayoutEffect(() => {
    if (!enter || entered.current === enter || !landing) return;
    entered.current = enter;
    navFocus(landing);
  }, [enter, landing]);
  // Into the field as it opens, not on every letter typed into it.
  const namingOpen = naming !== null;
  useLayoutEffect(() => {
    if (namingOpen) navFocus(NEW_NAME_KEY);
  }, [namingOpen]);

  const make = (name: string) => {
    createPlaylist(name.trim() || 'Playlist')
      .then((id) => {
        setNaming(null);
        onChanged();
        onOpen(id);
      })
      .catch((e) => setNote(userError(e)));
  };

  const importList = () => {
    void open({ multiple: false, directory: false, filters: M3U })
      .then((path) => {
        if (typeof path !== 'string') return;
        return importPlaylist(path).then((result) => {
          setNote(importedMessage(result));
          load();
          onChanged();
        });
      })
      .catch((e) => setNote(userError(e)));
  };

  return (
    <FocusProvider value={focusKey}>
      <div className="playlists-page" ref={ref}>
        {land && <Landing at={landing} />}
        <FocusGroup kind="row" className="grid-head">
          <h2 className="grid-heading">Playlists</h2>
          {actions}
        </FocusGroup>
        <TileGrid className="videos-tiles" count={lists?.length ?? 0}>
          {lists?.map((list) => (
            <PlaylistTile
              key={list.id}
              list={list}
              focusKey={playlistTileKey(list.id)}
              onSelect={() => onOpen(list.id)}
            />
          ))}
        </TileGrid>
        {lists !== null && lists.length === 0 && (
          <p className="muted library-empty">
            No playlists yet. A playlist plays films, episodes and videos one after another, in
            your order (to keep something for later, use My list). Make one here, or press +
            Playlist on a film, a show or a group of videos; in the player, Audio &amp; subtitles
            has Add to a playlist.
          </p>
        )}
        <FocusGroup kind="row" className="settings-row">
          {naming === null ? (
            <FocusButton focusKey={NEW_KEY} className="btn-secondary" onSelect={() => setNaming('')}>
              + New playlist
            </FocusButton>
          ) : (
            <>
              <FocusInput
                focusKey={NEW_NAME_KEY}
                className="playlist-name-input"
                value={naming}
                onChange={setNaming}
                onEnter={() => make(naming)}
                placeholder="Name"
              />
              <FocusButton className="btn-primary" onSelect={() => make(naming)}>
                Make it
              </FocusButton>
            </>
          )}
          {can?.folder_picker && (
            <FocusButton className="btn-secondary" onSelect={importList}>
              Import .m3u…
            </FocusButton>
          )}
        </FocusGroup>
        {note && <p className="muted">{note}</p>}
      </div>
    </FocusProvider>
  );
}

export function PlaylistPage({
  id,
  onPlay,
  onBegin,
  onDeleted,
  onChanged,
  actions,
  land,
  enter,
}: {
  id: number;
  onPlay: (target: PlaybackTarget, start?: Start) => void;
  /** Play was pressed, and which item it is has to be asked first (waitingStart.ts). */
  onBegin: (what: string) => Start;
  onDeleted: () => void;
  /** The list's name or length may have changed. */
  onChanged: () => void;
  actions?: ReactNode;
  land: boolean;
  enter?: number;
}) {
  const can = useCapabilities();
  const [list, setList] = useState<PlaylistSummary | null>(null);
  const [entries, setEntries] = useState<PlaylistEntry[] | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(
    () =>
      Promise.all([listPlaylists(), playlistEntries(id)])
        .then(([lists, items]) => {
          setList(lists.find((l) => l.id === id) ?? null);
          setEntries(items);
          onChanged();
        })
        .catch((e) => setNote(userError(e))),
    [id, onChanged]
  );
  useEffect(() => {
    void load();
  }, [load]);

  const start = entries && list ? startEntry(entries, list.current_item) : null;
  const landing = entries === null ? null : start ? PLAY_KEY : RENAME_KEY;
  const { ref, focusKey } = useNavGroup({ kind: 'column', current: landing ?? undefined }, { focusKey: PLAYLIST_FOCUS_KEY });
  const entered = useRef<number | undefined>(undefined);
  useLayoutEffect(() => {
    if (!enter || entered.current === enter || !landing) return;
    entered.current = enter;
    navFocus(landing);
  }, [enter, landing]);
  const renamingOpen = renaming !== null;
  // Into the field as the form opens, back on Rename as it closes: both as the
  // change is drawn, when the field and the button are registered.
  const wasRenaming = useRef(false);
  useLayoutEffect(() => {
    if (renamingOpen) navFocus(RENAME_INPUT_KEY);
    else if (wasRenaming.current) navFocus(RENAME_KEY);
    wasRenaming.current = renamingOpen;
  }, [renamingOpen]);

  const saveName = () => {
    if (renaming === null) return;
    renamePlaylist(id, renaming)
      .then(() => {
        setRenaming(null);
        void load();
      })
      .catch((e) => setNote(userError(e)));
  };

  // Shuffled, Play carries on with the item started last if it was left part
  // way, and otherwise takes the next one in the shuffled round.
  const play = () => {
    if (!start || !list) return;
    const wanted = onBegin(`playlist:${id}`);
    const carryOn = start.item_id === list.current_item;
    const next = list.shuffle && !carryOn ? playlistStep(id, list.current_item ?? 0, true) : null;
    void Promise.resolve(next)
      .catch(() => null)
      .then((entry) => onPlay(playlistTarget(entry ?? start, id), wanted));
  };

  const setMode = (mode: { shuffle: boolean; repeat: boolean }) => {
    setPlaylistMode(id, mode)
      .then(load)
      .catch((e) => setNote(userError(e)));
  };

  const exportList = () => {
    if (!list) return;
    void save({ defaultPath: `${list.name}.m3u`, filters: M3U })
      .then((path) => {
        if (!path) return;
        return exportPlaylist(id, path).then((n) => setNote(`${count(n, 'item')} written to ${path}`));
      })
      .catch((e) => setNote(userError(e)));
  };

  // After Up, Down or Remove the ring stays on the same kind of control, on
  // the row it moved to (or the row that took the removed one's place).
  const landOn = useRef<string | null>(null);
  useLayoutEffect(() => {
    // The row's control as the moved list is drawn; a removed last one has no
    // row to land on, and the ring recovers to the row before it.
    const key = landOn.current;
    landOn.current = null;
    if (key) navFocus(key);
  }, [entries]);
  const change = (action: Promise<void>, land: string | null) => {
    landOn.current = land;
    action.then(load).catch((e) => setNote(userError(e)));
  };

  return (
    <FocusProvider value={focusKey}>
      <div className="playlist-page" ref={ref}>
        {land && <Landing at={landing} />}
        <FocusGroup kind="row" className="grid-head">
          <h2 className="grid-heading">
            {list?.name ?? ''} <span>{entries?.length ?? ''}</span>
          </h2>
          {actions}
        </FocusGroup>

        <FocusGroup kind="row" className="detail-actions playlist-actions" current={PLAY_KEY}>
          {renaming !== null ? (
            <>
              <FocusInput
                focusKey={RENAME_INPUT_KEY}
                className="playlist-name-input"
                value={renaming}
                onChange={setRenaming}
                onEnter={saveName}
                placeholder="Name"
              />
              <FocusButton className="btn-primary" onSelect={saveName}>
                Save
              </FocusButton>
              <FocusButton className="btn-secondary" onSelect={() => setRenaming(null)}>
                Cancel
              </FocusButton>
            </>
          ) : (
            <>
              {start && (
                <FocusButton focusKey={PLAY_KEY} className="btn-primary detail-play" onSelect={play}>
                  <Icon name="play" />
                  {start.item_id === list?.current_item ? `Carry on: ${entryLabel(start)}` : 'Play'}
                </FocusButton>
              )}
              {list && entries && entries.length > 1 && (
                <DiscButton
                  icon="shuffle"
                  on={list.shuffle}
                  onSelect={() => setMode({ shuffle: !list.shuffle, repeat: list.repeat })}
                >
                  {`Shuffle: ${list.shuffle ? 'On' : 'Off'}`}
                </DiscButton>
              )}
              {list && entries && entries.length > 0 && (
                <DiscButton
                  icon="repeat"
                  on={list.repeat}
                  onSelect={() => setMode({ shuffle: list.shuffle, repeat: !list.repeat })}
                >
                  {`Repeat: ${list.repeat ? 'On' : 'Off'}`}
                </DiscButton>
              )}
              <DiscButton icon="pencil" focusKey={RENAME_KEY} onSelect={() => setRenaming(list?.name ?? '')}>
                Rename
              </DiscButton>
              {can?.folder_picker && entries && entries.length > 0 && (
                <DiscButton icon="outside" onSelect={exportList}>
                  Export .m3u…
                </DiscButton>
              )}
              <ConfirmButton
                className="disc-button"
                confirmLabel="Delete the playlist?"
                onConfirm={() => void deletePlaylist(id).then(() => { onChanged(); onDeleted(); }).catch((e) => setNote(userError(e)))}
              >
                <span className="disc">
                  <Icon name="bin" />
                </span>
                <span className="disc-words">Delete</span>
              </ConfirmButton>
            </>
          )}
        </FocusGroup>
        {note && <p className="muted">{note}</p>}

        {entries !== null && entries.length === 0 && (
          <p className="muted">
            Nothing in it yet. Press + Playlist on a film, a show or a group of videos, or Add to a
            playlist in the player&apos;s Audio &amp; subtitles.
          </p>
        )}
        <FocusGroup kind="list" className="playlist-items">
          {entries?.map((entry, index) => (
            <PlaylistRow
              key={entry.item_id}
              entry={entry}
              current={entry.item_id === list?.current_item}
              onPlay={() => onPlay(playlistTarget(entry, id))}
              onMove={(up) => change(movePlaylistItem(entry.item_id, up), rowKey(entry.item_id, up ? 'up' : 'down'))}
              onRemove={() => {
                const after = entries[index + 1] ?? entries[index - 1];
                change(removePlaylistItem(entry.item_id), after ? rowKey(after.item_id, 'remove') : null);
              }}
            />
          ))}
        </FocusGroup>
      </div>
    </FocusProvider>
  );
}

// Up at the top and Down at the bottom do nothing rather than going grey: a
// control that turns disabled under the ring strands it there.
const rowKey = (itemId: number, part: 'play' | 'up' | 'down' | 'remove') => `playlist-item:${itemId}:${part}`;

/** What is said under an item's name. */
function entryNote(entry: PlaylistEntry): string | null {
  if (entry.missing) return 'Not found at the last scan';
  if (entry.kind === 'loose') return 'Not in the library';
  if (entry.kind === 'episode') return entry.episode_name;
  return null;
}

function PlaylistRow({
  entry,
  current,
  onPlay,
  onMove,
  onRemove,
}: {
  entry: PlaylistEntry;
  current: boolean;
  onPlay: () => void;
  onMove: (up: boolean) => void;
  onRemove: () => void;
}) {
  const percent =
    entry.duration_secs && !entry.completed
      ? Math.min(100, (entry.position_secs / entry.duration_secs) * 100)
      : 0;
  const note = entryNote(entry);
  return (
    <FocusGroup kind="row" className={`playlist-row ${entry.missing ? 'missing' : ''}`}>
      <FocusButton
        focusKey={rowKey(entry.item_id, 'play')}
        label={entryLabel(entry)}
        className="playlist-row-play"
       
        disabled={entry.missing}
        onSelect={onPlay}
      >
        <span className="playlist-row-art">
          <Art local={entry.image_path} remote={entry.image_url} lazy fallback={<span className="video-tile-plain">▶</span>} />
          {percent > 0 && (
            <span className="continue-progress">
              <span className="continue-progress-fill" style={{ width: `${percent}%` }} />
            </span>
          )}
        </span>
        <span className="playlist-row-text">
          <span className="playlist-row-head">
            <span className="playlist-row-name">{entryLabel(entry)}</span>
            <span className="muted playlist-row-facts">
              {[
                entry.year ?? null,
                entry.length_secs && entry.length_secs >= 60 ? runtimeLabel(Math.round(entry.length_secs / 60)) : null,
                entry.completed ? '✓' : null,
                current ? 'last played' : null,
              ]
                .filter(Boolean)
                .join('  ·  ')}
            </span>
          </span>
          {note && <span className="muted playlist-row-note">{note}</span>}
        </span>
      </FocusButton>
      <FocusButton focusKey={rowKey(entry.item_id, 'up')} title="Move up" className="row-disc" onSelect={() => onMove(true)}>
        <span className="disc">
          <Icon name="up" />
        </span>
        <span className="media-badge-name">Move up</span>
      </FocusButton>
      <FocusButton focusKey={rowKey(entry.item_id, 'down')} title="Move down" className="row-disc" onSelect={() => onMove(false)}>
        <span className="disc">
          <Icon name="down" />
        </span>
        <span className="media-badge-name">Move down</span>
      </FocusButton>
      <FocusButton focusKey={rowKey(entry.item_id, 'remove')} title="Remove from the playlist" className="row-disc" onSelect={onRemove}>
        <span className="disc">
          <Icon name="close" />
        </span>
        <span className="media-badge-name">Remove</span>
      </FocusButton>
    </FocusGroup>
  );
}

/**
 * Home's Playlists rail: one tile per playlist, the newest-touched first, and
 * nothing at all — not even a focus target — while there are none (as
 * ContinueRail, for the same reason). Selecting a tile opens the playlist;
 * its Play carries on there (owner, 2026-10-18).
 */
export function PlaylistsRail({ onOpen, onOpenAll }: { onOpen: (id: number) => void; onOpenAll: () => void }) {
  const [lists, setLists] = useState<PlaylistSummary[]>([]);
  useEffect(() => {
    let live = true;
    listPlaylists()
      .then((found) => live && setLists(found))
      .catch((e) => console.warn('playlists unavailable', e));
    return () => {
      live = false;
    };
  }, []);
  const { ref, focusKey } = useRailArea(lists.length === 0, lists[0] ? `rail:Playlists:${lists[0].id}` : null);

  // Empty (or still loading), still its element, unseen: as Rail.tsx says.
  if (lists.length === 0) {
    return (
      <FocusProvider value={focusKey}>
        <section className="rail" ref={ref} style={{ display: 'none' }} />
      </FocusProvider>
    );
  }
  return (
    <FocusProvider value={focusKey}>
      <section className="rail" ref={ref} aria-label="Playlists">
        <RailHeading
          heading="Playlists"
          count={lists.length}
          shown={lists.length}
          label="All playlists"
          focusKey="rail:Playlists:heading"
          onOpen={onOpenAll}
        />
        <RailCards>
          {lists.map((list) => (
            <PlaylistTile key={list.id} list={list} focusKey={`rail:Playlists:${list.id}`} onSelect={() => onOpen(list.id)} />
          ))}
        </RailCards>
      </section>
    </FocusProvider>
  );
}
