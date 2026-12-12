/**
 * Audio & subtitles on a title's page, before Play (trackPick.ts): the
 * file's sound languages and subtitle languages, the ones it opens with
 * marked. A choice is kept for the title at once, as if made in the player,
 * and the dialog stays open for the other half; Back or Done closes it.
 *
 * Sound stands over the subtitles, both three across: a film with two sound
 * tracks and forty subtitles wastes no room. The ring starts on the sound (or
 * the subtitles) the file opens with, and Down goes to the subtitles.
 */
import Dialog, { DialogGrid, DialogRow } from './Dialog';
import FocusButton from './FocusButton';
import type { TrackPick } from './trackPick';

const audioKey = (code: string) => `pick-audio-${code}`;
const subKey = (code: string) => `pick-sub-${code}`;

interface Props {
  /** For a show: the choice is kept for the whole show. */
  show: boolean;
  pick: TrackPick;
  onChoose: (choice: { audio: string } | { sub: string }) => void;
  onClose: () => void;
}

export default function TrackChoiceDialog({ show, pick, onChoose, onClose }: Props) {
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
          Your choices apply to {show ? 'the whole show' : 'this film'}.
          {pick.chosen ? '' : ' Until you choose, Skrin uses your settings.'}
        </>
      }
      size="medium"
      current={start}
      onClose={onClose}
      foot={
        <FocusButton className="btn-secondary" onSelect={onClose}>
          Done
        </FocusButton>
      }
    >
      {lists.map((list) => (
        <DialogGrid key={list.heading} heading={list.heading} current={list.current}>
          {list.rows}
        </DialogGrid>
      ))}
    </Dialog>
  );
}
