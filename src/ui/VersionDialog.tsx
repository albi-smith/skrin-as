/**
 * The Version list on a title page (versions.ts): each file of the film or
 * episode in Skrin's words, the one Play means marked. Choosing one makes it
 * Play's, remembered for the title.
 *
 * A menu like Play something: the ring starts on the version Play means and
 * never leaves it, Back closes it and the ring goes back to the More
 * button — the window's frame does both (Dialog.tsx).
 */
import Dialog, { DialogRow, DialogRows } from './Dialog';
import type { Version } from '../library/versions';

const versionKey = (fileId: number) => `version-${fileId}`;

interface Props {
  what: string;
  versions: Version[];
  current: number;
  onChoose: (version: Version) => void;
  onClose: () => void;
}

export default function VersionDialog({ what, versions, current, onChoose, onClose }: Props) {
  return (
    <Dialog
      title="Version"
      note={`${what} is here more than once. Play uses the one you pick, next time too.`}
      size="medium"
      current={versionKey(current)}
      onClose={onClose}
    >
      <DialogRows>
        {versions.map((v) => (
          <DialogRow
            key={v.file_id}
            focusKey={versionKey(v.file_id)}
            chosen={v.file_id === current}
            label={v.file_id === current ? `${v.words}, the one Play uses` : v.words}
            onSelect={() => {
              onChoose(v);
              onClose();
            }}
          >
            {v.words}
          </DialogRow>
        ))}
      </DialogRows>
    </Dialog>
  );
}
