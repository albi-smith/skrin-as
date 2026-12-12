/**
 * The frame of every window that opens over a page: a heading, at most a line
 * about what it is for, what it holds, and its closing buttons at the foot.
 * The heading and the foot stay put; only the middle scrolls, so a long list
 * never takes Close off the screen.
 *
 * It is a menu on Skrin's engine (focusGroups.ts): the ring lands on
 * `current`, never leaves the window, and goes back to the control that opened
 * it. Back, Esc and a press outside close it; Backspace in a text box is a
 * letter taken back.
 *
 * Rows to choose from are `<DialogRow>`s in `<DialogRows>`: one look for a
 * list of actions and for a list of choices, the chosen one a white plate
 * with a tick.
 */
import { useEffect, type ReactNode, type RefObject } from 'react';
import { useFocusGroup } from './focusGroups';
import FocusGroup, { FocusProvider } from './FocusGroup';
import FocusButton from './FocusButton';
import Icon, { type IconName } from './Icon';
import './dialog.css';

interface Props {
  /** Shown at the top, and read out as the window's name unless `label` is given. */
  title: ReactNode;
  label?: string;
  /** One line under the heading. */
  note?: ReactNode;
  /** What stays at the bottom: Done, Close, Cancel. */
  foot?: ReactNode;
  /** Where the ring lands. */
  current?: string;
  /** `narrow` a menu, `medium` lists side by side or sentences, `wide` pictures and files. */
  size?: 'narrow' | 'medium' | 'wide';
  className?: string;
  /** Back inside the window: a step back, or close. `onClose` unless given. */
  onBack?: () => void;
  /** True while something inside takes Back for itself. */
  heldBack?: RefObject<boolean>;
  onClose: () => void;
  children: ReactNode;
}

export default function Dialog({
  title,
  label,
  note,
  foot,
  current,
  size = 'narrow',
  className = '',
  onBack,
  heldBack,
  onClose,
  children,
}: Props) {
  const { ref, focusKey } = useFocusGroup('menu', { current });
  const back = onBack ?? onClose;

  // Capture phase, so the page's own Back never sees the press.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (heldBack?.current) return;
      const typing = e.target instanceof HTMLInputElement;
      if (e.key === 'Escape' || e.key === 'BrowserBack' || (e.key === 'Backspace' && !typing)) {
        e.preventDefault();
        e.stopPropagation();
        back();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [back, heldBack]);

  return (
    <FocusProvider value={focusKey}>
      <div className="leave-backdrop" onClick={onClose}>
        <div
          className={`dialog ${size} ${className}`.trim()}
          ref={ref}
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-label={label ?? (typeof title === 'string' ? title : undefined)}
        >
          <header className="dialog-head">
            <h2>{title}</h2>
            {note && <p>{note}</p>}
          </header>
          <div className="dialog-body">{children}</div>
          {foot && <footer className="dialog-foot">{foot}</footer>}
        </div>
      </div>
    </FocusProvider>
  );
}

/** Rows under each other, with a heading when a window has more than one list. */
export function DialogRows({ heading, children }: { heading?: string; children: ReactNode }) {
  return (
    <section className="dialog-rows">
      {heading && <h3 className="dialog-heading">{heading}</h3>}
      {children}
    </section>
  );
}

/**
 * Lists beside each other: Left and Right go between them, each landing on
 * what is chosen there (`current`), Up and Down along one. Narrow windows
 * draw them under each other and the keys stay the same.
 */
export function DialogColumns({ lists }: { lists: { heading: string; current?: string; rows: ReactNode }[] }) {
  return (
    <FocusGroup kind="row" className="dialog-columns">
      {lists.map((list) => (
        <FocusGroup key={list.heading} kind="panel" current={list.current} className="dialog-rows">
          <h3 className="dialog-heading">{list.heading}</h3>
          {list.rows}
        </FocusGroup>
      ))}
    </FocusGroup>
  );
}

export function DialogRow({
  icon,
  detail,
  chosen,
  focusKey,
  label,
  disabled,
  onSelect,
  children,
}: {
  icon?: IconName;
  /** Said at the row's end, quieter: how many, which one. */
  detail?: ReactNode;
  /** One of several, and this is the one. Leave it out for an action. */
  chosen?: boolean;
  focusKey?: string;
  label?: string;
  disabled?: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  const shown = chosen === undefined ? icon : chosen ? 'check' : undefined;
  return (
    <FocusButton
      focusKey={focusKey}
      className={`dialog-row ${chosen ? 'chosen' : ''}`.trim()}
      label={label}
      disabled={disabled}
      onSelect={onSelect}
    >
      <span className="dialog-row-icon">{shown && <Icon name={shown} />}</span>
      <span className="dialog-row-words">{children}</span>
      {detail && <span className="dialog-row-detail">{detail}</span>}
    </FocusButton>
  );
}
