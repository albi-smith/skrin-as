/**
 * Adding a folder that has been chosen: a window asking where its videos go
 * (Movies, TV shows or Videos, with a name for Videos), then the merge offer
 * where it holds library folders already. The caller scans once it is added.
 *
 * Shared by Settings → Library, Library → Folders (the folder shown) and the
 * desk layout's "Add a folder" tile on the Library page, so all three ask the
 * same question in the same words.
 */
import { useLayoutEffect, useState } from 'react';
import Dialog, { DialogRow, DialogRows } from './Dialog';
import FocusButton from './FocusButton';
import FocusInput from './FocusInput';
import { focusTo } from './focus';
import Icon, { type IconName } from './Icon';
import MergeOffer from './MergeOffer';
import { userError } from './errors';
import { KIND_WORDS } from './format';
import {
  addLibraryRoot,
  mergeLibraryRoots,
  rootsToMerge,
  type LibraryKind,
  type LibraryRoot,
} from '../library/api';
import { lastPart } from '../library/videos';

const NAME_KEY = 'folders-name';
const ADD_KEY = 'folders-name-add';

const KINDS: { kind: LibraryKind; icon: IconName; words: string }[] = [
  { kind: 'movies', icon: 'film', words: 'Matched by their names, with posters and descriptions' },
  { kind: 'tv', icon: 'tv', words: 'Matched by their names, as seasons and episodes' },
  { kind: 'videos', icon: 'videos', words: 'Kept as they are, for home videos, concerts and the rest' },
];

type Step =
  | { step: 'kind' }
  | { step: 'name'; name: string }
  | { step: 'merge'; kind: LibraryKind; inside: LibraryRoot[]; name?: string };

export default function AddFolder({
  path,
  name: suggested,
  onAdded,
  onCancel,
  before,
}: {
  path: string;
  /** The name a Videos folder starts with; the folder's own if none. */
  name?: string;
  /** Added (or merged into): the name it was added under. */
  onAdded: (name: string) => void;
  onCancel: () => void;
  /** Settings' "It moved": asks its own question first; true once it has. */
  before?: (kind: LibraryKind) => Promise<boolean>;
}) {
  const [at, setAt] = useState<Step>({ step: 'kind' });
  const [error, setError] = useState<string | null>(null);

  // The ring onto the first answer the moment a question appears, as it is
  // drawn: the controls are registered by then (focusStore.ts).
  const step = at.step;
  useLayoutEffect(() => {
    if (step === 'kind') focusTo('folders-kind:movies');
    else if (step === 'name') focusTo(ADD_KEY);
  }, [step]);

  const add = async (kind: LibraryKind, name?: string) => {
    setError(null);
    try {
      if (before && (await before(kind))) return;
      const inside = await rootsToMerge(path, kind);
      if (inside.length > 0) {
        setAt({ step: 'merge', kind, inside, name });
        return;
      }
      await addLibraryRoot(path, kind, name);
      onAdded(name ?? lastPart(path));
    } catch (e) {
      setError(userError(e));
    }
  };

  const merge = async (kind: LibraryKind, name?: string) => {
    setError(null);
    try {
      await mergeLibraryRoots(path, kind, name);
      onAdded(name ?? lastPart(path));
    } catch (e) {
      setError(userError(e));
    }
  };

  const addVideos = (name: string) => void add('videos', name.trim() || undefined);

  if (at.step === 'merge') {
    return (
      <>
        <MergeOffer
          offer={{ path, kind: at.kind, inside: at.inside }}
          onMerge={() => void merge(at.kind, at.name)}
          onCancel={onCancel}
        />
        {error && <p className="leave-error">{error}</p>}
      </>
    );
  }

  return (
    <Dialog
      size="medium"
      className="add-folder"
      title="Where do these go?"
      note={path}
      current="folders-kind:movies"
      onClose={onCancel}
      foot={
        <>
          {at.step === 'name' && (
            <FocusButton focusKey={ADD_KEY} className="btn-primary" onSelect={() => addVideos(at.name)}>
              Add
            </FocusButton>
          )}
          <FocusButton className="btn-secondary" onSelect={onCancel}>
            Cancel
          </FocusButton>
        </>
      }
    >
      <DialogRows>
        {KINDS.map(({ kind, icon, words }) => (
          <DialogRow
            key={kind}
            focusKey={`folders-kind:${kind}`}
            icon={icon}
            detail={at.step === 'name' && kind === 'videos' ? <Icon name="check" /> : undefined}
            onSelect={() => {
              // Movies and TV shows are added at the press; Videos has a name.
              if (kind === 'videos') setAt({ step: 'name', name: suggested || lastPart(path) });
              else void add(kind);
            }}
          >
            <b>{KIND_WORDS[kind]}</b>
            <span className="dialog-row-sub">{words}</span>
          </DialogRow>
        ))}
      </DialogRows>
      {at.step === 'name' && (
        <label className="add-folder-name">
          <span>A name for it on the Library page</span>
          <FocusInput
            focusKey={NAME_KEY}
            className="dialog-input"
            value={at.name}
            onChange={(name) => setAt({ step: 'name', name })}
            onEnter={() => addVideos(at.name)}
            placeholder="Home videos"
          />
        </label>
      )}
      {error && <p className="leave-error">{error}</p>}
    </Dialog>
  );
}
