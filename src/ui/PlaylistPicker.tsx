/**
 * Adding to a playlist (LOCAL-MEDIA.md phase 5): the playlists to choose
 * from, and a new one.
 *
 * Two shells round the same choices. On a page — a film's or a show's, a
 * Videos folder's group — a dialog ([`PlaylistDialog`]) in which a new
 * playlist is named as it is made. In the player, a view inside the Audio &
 * subtitles panel (TrackPanel.tsx), where the player's own keys (Backspace,
 * letters) rule out typing: a new playlist there is named "Playlist 2" and
 * renamed on its page.
 */
import { useEffect, useState } from 'react';
import Dialog from './Dialog';
import FocusButton from './FocusButton';
import FocusInput from './FocusInput';
import { focusTo } from './focus';
import { userError } from './errors';
import {
  addedMessage,
  addToPlaylist,
  createPlaylist,
  defaultName,
  listPlaylists,
  type NewItem,
  type PlaylistSummary,
} from '../library/playlists';

export const PICK_NEW_KEY = 'playlist-pick:new';
const NAME_KEY = 'playlist-pick:name';
const pickKey = (id: number) => `playlist-pick:${id}`;

export function PlaylistChoices({
  items,
  typing,
  onDone,
  buttonClass,
}: {
  items: NewItem[];
  /** A new playlist is named here (pages), or named for itself (the player). */
  typing: boolean;
  /** Added: the sentence saying what happened. */
  onDone: (message: string) => void;
  buttonClass: string;
}) {
  const [lists, setLists] = useState<PlaylistSummary[] | null>(null);
  /** The name field is open (pages only), and what is typed in it. */
  const [askName, setAskName] = useState(false);
  const [naming, setNaming] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    listPlaylists()
      .then((found) => live && setLists(found))
      .catch((e) => live && setError(userError(e)));
    return () => {
      live = false;
    };
  }, []);

  // The ring on the playlist used last (the list comes newest first), or on
  // New playlist when there is none.
  const first = lists?.[0];
  useEffect(() => {
    if (lists === null) return;
    focusTo(first ? pickKey(first.id) : PICK_NEW_KEY);
  }, [lists, first]);

  useEffect(() => {
    if (askName) focusTo(NAME_KEY);
  }, [askName]);

  const add = (id: number, name: string) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    addToPlaylist(id, items)
      .then((result) => onDone(addedMessage(name, result)))
      .catch((e) => {
        setBusy(false);
        setError(userError(e));
      });
  };

  const create = (name: string) => {
    if (busy) return;
    const chosen = name.trim() || defaultName(lists ?? []);
    setBusy(true);
    createPlaylist(chosen)
      .then((id) => {
        setBusy(false);
        add(id, chosen);
      })
      .catch((e) => {
        setBusy(false);
        setError(userError(e));
      });
  };

  return (
    <>
      {lists?.map((list) => (
        <FocusButton
          key={list.id}
          focusKey={pickKey(list.id)}
          className={buttonClass}
          disabled={busy}
          onSelect={() => add(list.id, list.name)}
        >
          {list.name} <span className="muted">· {list.count}</span>
        </FocusButton>
      ))}
      {!askName ? (
        <FocusButton
          focusKey={PICK_NEW_KEY}
          className={buttonClass}
          disabled={busy || lists === null}
          onSelect={() => (typing ? setAskName(true) : create(''))}
        >
          + New playlist
        </FocusButton>
      ) : (
        <>
          <FocusInput
            focusKey={NAME_KEY}
            className="playlist-name-input"
            value={naming}
            onChange={setNaming}
            onEnter={() => create(naming)}
            placeholder={defaultName(lists ?? [])}
          />
          <FocusButton className={buttonClass} disabled={busy} onSelect={() => create(naming)}>
            Make it and add
          </FocusButton>
        </>
      )}
      {error && <p className="leave-error">{error}</p>}
    </>
  );
}

/** The dialog on a page. `onClose` gets the sentence to show, or null on Cancel. */
export function PlaylistDialog({
  items,
  what,
  onClose,
}: {
  items: NewItem[];
  /** What is being added, for the heading: "the film", "season 2". */
  what: string;
  onClose: (message: string | null) => void;
}) {
  return (
    <Dialog
      title={`Add ${what} to a playlist`}
      label="Add to a playlist"
      // What a playlist is for, against My list (round 14, D2).
      note="A playlist plays in order, one after another. To keep a film or show for later, use My list."
      onClose={() => onClose(null)}
      foot={
        <FocusButton className="btn-secondary" onSelect={() => onClose(null)}>
          Cancel
        </FocusButton>
      }
    >
      <div className="dialog-rows">
        <PlaylistChoices items={items} typing onDone={onClose} buttonClass="dialog-row" />
      </div>
    </Dialog>
  );
}
