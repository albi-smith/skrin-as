/**
 * "Edit details" for a title kept without a match (LOCAL-MEDIA.md phase 3,
 * GitHub #36): its name, year, description and pictures are the person's own,
 * kept in the library only. The files on disk are never renamed.
 */
import { useCallback, useState } from 'react';
import { open as openFileDialog } from '@tauri-apps/plugin-dialog';
import { useCapabilities } from '../capabilities';
import { readLocalName } from '../library/localTitle';
import { chooseLocalPicture, renameLocalTitle } from '../metadata/api';
import { userError } from './errors';
import Dialog from './Dialog';
import FocusButton from './FocusButton';
import FocusGroup from './FocusGroup';
import FocusInput from './FocusInput';

const NAME_KEY = 'detail-rename-input';

export interface LocalDetails {
  title: string;
  year: number | null;
  overview: string | null;
}

export default function EditDetails({
  titleId,
  now,
  onSaved,
  onPicture,
  onClose,
}: {
  titleId: number;
  now: LocalDetails;
  onSaved: (to: LocalDetails) => void;
  /** A picture was chosen and kept: where it now is. */
  onPicture: (kind: 'poster' | 'backdrop', path: string) => void;
  onClose: () => void;
}) {
  const can = useCapabilities();
  const [name, setName] = useState(now.title);
  const [year, setYear] = useState(now.year ? String(now.year) : '');
  const [overview, setOverview] = useState(now.overview ?? '');
  const [error, setError] = useState<string | null>(null);
  const [kept, setKept] = useState<string | null>(null);

  const save = useCallback(async () => {
    const read = readLocalName(name, year);
    if (typeof read === 'string') {
      setError(read);
      return;
    }
    try {
      await renameLocalTitle(titleId, read.name, read.year, overview);
      onSaved({ title: read.name, year: read.year, overview: overview.trim() || null });
      onClose();
    } catch (e) {
      setError(userError(e));
    }
  }, [name, year, overview, titleId, onSaved, onClose]);

  /** A picture from anywhere on disk (the system's own file picker). */
  const choosePicture = useCallback(
    async (kind: 'poster' | 'backdrop') => {
      try {
        const path = await openFileDialog({
          multiple: false,
          directory: false,
          filters: [{ name: 'Pictures', extensions: ['jpg', 'jpeg', 'png', 'webp'] }],
        });
        if (typeof path !== 'string') return;
        const shownAt = await chooseLocalPicture(titleId, kind, path);
        if (shownAt) onPicture(kind, shownAt);
        setKept(kind === 'poster' ? 'Poster changed.' : 'Background changed.');
        setError(null);
      } catch (e) {
        setError(userError(e));
      }
    },
    [titleId, onPicture]
  );

  return (
    <Dialog
      title="Edit details"
      note="Kept in Skrin only. The files keep their names."
      size="medium"
      current={NAME_KEY}
      onClose={onClose}
      foot={
        <FocusGroup kind="row" className="dialog-buttons">
          <FocusButton className="btn-primary" onSelect={() => void save()}>
            Save
          </FocusButton>
          <FocusButton className="btn-secondary" onSelect={onClose}>
            Cancel
          </FocusButton>
        </FocusGroup>
      }
    >
      <div className="dialog-form">
        <FocusGroup kind="row" className="dialog-fields">
          <FocusInput
            focusKey={NAME_KEY}
            className="dialog-input"
            value={name}
            onChange={setName}
            onEnter={() => void save()}
            placeholder="Name"
          />
          <FocusInput
            className="dialog-input dialog-input-year"
            value={year}
            onChange={setYear}
            onEnter={() => void save()}
            placeholder="Year"
          />
        </FocusGroup>
        <FocusInput
          className="dialog-input"
          value={overview}
          onChange={setOverview}
          onEnter={() => void save()}
          placeholder="Description"
        />
        {can?.folder_picker && (
          <FocusGroup kind="row" className="dialog-buttons">
            <FocusButton className="btn-secondary" onSelect={() => void choosePicture('poster')}>
              Choose a poster…
            </FocusButton>
            <FocusButton className="btn-secondary" onSelect={() => void choosePicture('backdrop')}>
              Choose a background…
            </FocusButton>
          </FocusGroup>
        )}
        {kept && (
          <p className="dialog-said" role="status">
            {kept}
          </p>
        )}
        {error && <p className="leave-error">{error}</p>}
      </div>
    </Dialog>
  );
}
