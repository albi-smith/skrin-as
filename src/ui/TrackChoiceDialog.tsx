/**
 * Audio & subtitles on a title's page, before Play (trackPick.ts): the
 * file's sound languages and subtitle languages, the ones it opens with
 * marked. A choice is kept for the title at once, as if made in the player,
 * and the dialog stays open for the other half; Back or Done closes it.
 *
 * Sound and subtitles stand beside each other: the ring starts on the sound
 * (or the subtitles) the file opens with, and Right goes to the subtitles.
 */
import Dialog, { DialogColumns, DialogRow } from './Dialog';
import FocusButton from './FocusButton';
import type { TrackPick } from './trackPick';

const audioKey = (code: string) => `pick-audio-${code}`;
const subKey = (code: string) => `pick-sub-${code}`;

interface Props {
  what: string;
  /** For a show: the choice is kept for the whole show. */
  show: boolean;
  pick: TrackPick;
  onChoose: (choice: { audio: string } | { sub: string }) => void;
  onClose: () => void;
}

export default function TrackChoiceDialog({ what, show, pick, onChoose, onClose }: Props) {
  const start =
    pick.audio.length > 0
      ? audioKey(pick.audioNow ?? pick.audio[0].code)
      : subKey(pick.subNow ?? 'off');

  const option = (key: string, on: boolean, text: string, choose: () => void) => (
    <DialogRow key={key} focusKey={key} chosen={on} label={on ? `${text}, chosen` : text} onSelect={choose}>
      {text}
    </DialogRow>
  );

  const lists = [
    {
      heading: 'Audio',
      current: audioKey(pick.audioNow ?? ''),
      rows: pick.audio.map((l) =>
        option(audioKey(l.code), pick.audioNow === l.code, l.name, () => onChoose({ audio: l.code }))
      ),
    },
    {
      heading: 'Subtitles',
      current: subKey(pick.subNow ?? 'off'),
      rows:
        pick.subs.length === 0
          ? []
          : [
              option(subKey('off'), pick.subNow === 'off', 'Off', () => onChoose({ sub: 'off' })),
              ...pick.subs.map((l) =>
                option(subKey(l.code), pick.subNow === l.code, l.name, () => onChoose({ sub: l.code }))
              ),
            ],
    },
  ].filter((list) => list.rows.length > 0);

  return (
    <Dialog
      title="Audio & subtitles"
      note={
        <>
          For {what}. Kept for {show ? 'the whole show' : 'this film'}, as if chosen while watching.
          {pick.chosen ? '' : ' Until you choose, Settings decide.'}
        </>
      }
      size={lists.length > 1 ? 'medium' : 'narrow'}
      current={start}
      onClose={onClose}
      foot={
        <FocusButton className="btn-secondary" onSelect={onClose}>
          Done
        </FocusButton>
      }
    >
      <DialogColumns lists={lists} />
    </Dialog>
  );
}
