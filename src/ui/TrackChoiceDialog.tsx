/**
 * Audio & subtitles on a title's page, before Play (trackPick.ts): the
 * file's sound languages in the left column, its subtitle languages in the
 * right, the ones it opens with marked. Each sound says its channels and
 * format, with the speakers it is made for drawn. A choice is kept for the
 * title at once, as if made in the player, and the window stays open for the
 * other half; Back, or a press outside, closes it.
 *
 * The ring starts on the sound (or the subtitles) the file opens with; Left
 * and Right cross between the columns, and a long list scrolls in its own.
 */
import Dialog from './Dialog';
import { Room } from './FactMark';
import FocusButton from './FocusButton';
import { FocusProvider } from './FocusGroup';
import Icon from './Icon';
import { useNavGroup } from './focusGroups';
import { useShowSound } from './showSound';
import type { TrackPick } from './trackPick';

const audioKey = (code: string) => `pick-audio-${code}`;
const subKey = (code: string) => `pick-sub-${code}`;

interface Props {
  /** For a show: the choice is kept for the whole show. */
  show: boolean;
  titleId: number;
  /** A show's seasons, to say where its episodes differ; none for a film. */
  seasons: number[];
  pick: TrackPick;
  onChoose: (choice: { audio: string } | { sub: string }) => void;
  onClose: () => void;
}

interface Row {
  key: string;
  on: boolean;
  name: string;
  detail?: string;
  drawing?: React.ReactNode;
  choose: () => void;
}

export default function TrackChoiceDialog({ show, titleId, seasons, pick, onChoose, onClose }: Props) {
  const showWords = useShowSound(titleId, seasons, pick.audio.map((l) => l.code));
  const start =
    pick.audio.length > 1
      ? audioKey(pick.audioNow ?? pick.audio[0].code)
      : pick.subs.length > 0
        ? subKey(pick.subNow ?? 'off')
        : audioKey(pick.audio[0]?.code ?? '');

  const audio: Row[] = pick.audio.map((l) => ({
    key: audioKey(l.code),
    on: pick.audioNow === l.code || pick.audio.length === 1,
    name: l.name,
    detail: showWords.get(l.code) ?? l.detail,
    drawing: (l.speakers || l.above) && (
      <Room speakers={l.speakers?.filter((s) => !s.sub) ?? []} above={l.above} />
    ),
    choose: () => onChoose({ audio: l.code }),
  }));
  const subs: Row[] =
    pick.subs.length === 0
      ? []
      : [
          { key: subKey('off'), on: pick.subNow === 'off', name: 'Off', choose: () => onChoose({ sub: 'off' }) },
          ...pick.subs.map((l) => ({
            key: subKey(l.code),
            on: pick.subNow === l.code,
            name: l.name,
            choose: () => onChoose({ sub: l.code }),
          })),
        ];

  return (
    <Dialog
      title="Audio & subtitles"
      note={
        <>
          For {show ? 'the whole show' : 'this film'}; a choice applies at once.
          {pick.chosen ? '' : ' Until you choose, Skrin uses your settings.'}
        </>
      }
      size="wide"
      className="sound-window"
      current={start}
      closeButton
      onClose={onClose}
    >
      <Columns start={start}>
        <Column heading="Audio" rows={audio} current={audioKey(pick.audioNow ?? '')} />
        <Column heading="Subtitles" rows={subs} current={subKey(pick.subNow ?? 'off')} />
      </Columns>
    </Dialog>
  );
}

/** The two lists beside each other: a row to the keys as to the eye. */
function Columns({ start, children }: { start: string; children: React.ReactNode }) {
  const { ref, focusKey } = useNavGroup<HTMLDivElement>({ kind: 'row', current: start });
  return (
    <FocusProvider value={focusKey}>
      <div className="sound-columns" ref={ref}>
        {children}
      </div>
    </FocusProvider>
  );
}

function Column({ heading, rows, current }: { heading: string; rows: Row[]; current: string }) {
  const { ref, focusKey } = useNavGroup<HTMLDivElement>({ kind: 'column', current });
  if (rows.length === 0) return null;
  return (
    <FocusProvider value={focusKey}>
      <section className="sound-column">
        <h3 className="dialog-heading">{heading}</h3>
        <div className="sound-list" ref={ref}>
          {rows.map((row) => (
            <FocusButton
              key={row.key}
              focusKey={row.key}
              className={row.on ? 'dialog-row chosen' : 'dialog-row'}
              label={[row.name, row.detail, row.on ? 'chosen' : null].filter(Boolean).join(', ')}
              onSelect={row.choose}
            >
              <span className="dialog-row-icon">{row.on && <Icon name="check" />}</span>
              <span className="dialog-row-words">
                {row.name}
                {row.detail && <span className="sound-detail">{row.detail}</span>}
              </span>
              {row.drawing && <span className="sound-room">{row.drawing}</span>}
            </FocusButton>
          ))}
        </div>
      </section>
    </FocusProvider>
  );
}
