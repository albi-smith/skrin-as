/**
 * "More" on a title's page: everything that can be done with the film or show
 * beside Play, its sound and subtitles, My list and the trailer. Always in
 * the same order, what is used most first, and what cannot be done here left
 * out; nothing is only here that the page does not also say in words.
 */
import Dialog, { DialogRow, DialogRows } from './Dialog';
import type { IconName } from './Icon';

export interface MoreItem {
  icon: IconName;
  words: string;
  /** At the row's end: which version, how many episodes. */
  detail?: string;
  run: () => void;
}

const FIRST_KEY = 'detail-more:0';

export default function MoreMenu({
  name,
  items,
  onClose,
}: {
  name: string;
  items: MoreItem[];
  onClose: () => void;
}) {
  return (
    <Dialog title={name} label="More" current={FIRST_KEY} onClose={onClose}>
      <DialogRows>
        {items.map((item, i) => (
          <DialogRow
            key={item.words}
            focusKey={`detail-more:${i}`}
            icon={item.icon}
            detail={item.detail}
            onSelect={() => {
              // Closed first, so the ring is back on More before a window the
              // item opens takes it: that window then gives it back there too.
              onClose();
              void Promise.resolve().then(item.run);
            }}
          >
            {item.words}
          </DialogRow>
        ))}
      </DialogRows>
    </Dialog>
  );
}
