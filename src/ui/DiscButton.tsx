/** One of the round buttons beside Play: a mark in a disc, its name under it. */
import FocusButton from './FocusButton';
import Icon, { type IconName } from './Icon';

export default function DiscButton({
  icon,
  on = false,
  label,
  note,
  focusKey,
  className,
  title,
  onSelect,
  children,
}: {
  icon: IconName;
  on?: boolean;
  label?: string;
  /** A second, quieter line under the name: what is chosen now. */
  note?: string;
  focusKey?: string;
  className?: string;
  title?: string;
  onSelect: () => void;
  children: string;
}) {
  return (
    <FocusButton
      focusKey={focusKey}
      className={['disc-button', on ? 'on' : '', className ?? ''].filter(Boolean).join(' ')}
      label={label}
      title={title}
      onSelect={onSelect}
    >
      <span className="disc">
        <Icon name={icon} />
      </span>
      <span className="disc-words">{children}</span>
      {note && <span className="disc-note">{note}</span>}
    </FocusButton>
  );
}
