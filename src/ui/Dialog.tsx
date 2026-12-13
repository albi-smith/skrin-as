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
 * list of actions and for a list of choices, the chosen one a quiet grey row
 * with an orange tick.
 */
import { useEffect, type ReactNode, type RefObject } from 'react';
import { useFocusGroup, useNavGroup } from './focusGroups';
import { FocusProvider } from './FocusGroup';
import FocusButton from './FocusButton';
import Icon, { type IconName } from './Icon';
import './dialog.css';

interface Props {
  /** `menu` for a list of actions on one thing. */
  role?: 'dialog' | 'menu';
  /** A picture beside the whole window, left of the heading and rows. */
  aside?: ReactNode;
  /** Shown at the top, and read out as the window's name unless `label` is given. */
  title: ReactNode;
  label?: string;
  /** One line under the heading. */
  note?: ReactNode;
  /** What stays at the bottom: Done, Close, Cancel. */
  foot?: ReactNode;
  /** Where the ring lands. */
  current?: string;
  /** A round close button in the corner, for a window with nothing at its foot. */
  closeButton?: boolean;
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
  role = 'dialog',
  aside,
  title,
  label,
  note,
  foot,
  current,
  closeButton,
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
          className={`dialog ${size} ${aside ? 'has-aside' : ''} ${className}`.replace(/\s+/g, ' ').trim()}
          ref={ref}
          onClick={(e) => e.stopPropagation()}
          role={role}
          aria-label={label ?? (typeof title === 'string' ? title : undefined)}
        >
          {aside && <div className="dialog-aside">{aside}</div>}
          <header className="dialog-head">
            <h2>{title}</h2>
            {note && <p>{note}</p>}
            {closeButton && (
              <FocusButton className="dialog-close" label="Close" onSelect={onClose}>
                <Icon name="close" />
              </FocusButton>
            )}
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

/** How many choices stand beside each other. */
const ACROSS = 3;

/**
 * Many short choices under a heading, three across: a grid to the keys as to
 * the eye, arriving on what is chosen (`current`).
 */
export function DialogGrid({
  heading,
  current,
  children,
}: {
  heading: string;
  current?: string;
  children: ReactNode;
}) {
  const { ref, focusKey } = useNavGroup<HTMLDivElement>({ kind: 'grid', columns: ACROSS, current });
  return (
    <FocusProvider value={focusKey}>
      <section className="dialog-rows">
        <h3 className="dialog-heading">{heading}</h3>
        <div className="dialog-grid" ref={ref}>
          {children}
        </div>
      </section>
    </FocusProvider>
  );
}

export function DialogRow({
  icon,
  detail,
  chosen,
  focusKey,
  label,
  disabled,
  className = '',
  onSelect,
  children,
}: {
  className?: string;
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
      className={`dialog-row ${chosen ? 'chosen' : ''} ${className}`.replace(/\s+/g, ' ').trim()}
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
