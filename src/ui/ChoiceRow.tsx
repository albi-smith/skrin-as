/**
 * A setting whose choices are all on screen at once.
 *
 * Settings used to be one button that cycled through values it did not show:
 * "Offer the next episode: 60s early, press to cycle". You could not see the
 * options, and going one too far meant going all the way round. Here each
 * choice is its own button in a row: Left and Right move along it, OK picks,
 * and the chosen one is marked.
 *
 * In Settings a row is one line — the name, the choices in one thin outline —
 * and what there is to say stands beside the selected row (`.set-explain`,
 * ui.css; `useActiveRow`): what happens, what may be noticed, and the exact
 * and longer words. Those are cut off behind "Read more" only where the
 * column has no room for them; the link stands at the end of the words, and
 * is the last control of the row to the keys. Elsewhere all of it is said
 * under the choices.
 *
 * The choices are a row (focusGroups.ts): Up or Down into it lands on the
 * chosen one (owner, 2026-10-30), so OK without moving changes nothing.
 */
import { useContext, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import FocusButton from './FocusButton';
import { FocusProvider } from './FocusGroup';
import Icon from './Icon';
import { useFocusGroup } from './focusGroups';
import { ParentContext } from './focusStore';

export interface Choice<V extends string> {
  value: V;
  label: string;
}

interface Words {
  /** What happens, in a sentence or two. */
  note?: ReactNode;
  /** What may be noticed, when to pick another. Quieter, under `note`. */
  hint?: ReactNode;
  /** The exact terms and the rest: shown whole, or behind Read more. */
  more?: ReactNode;
  /** What was found that this row is about: a device, a state. */
  facts?: ReactNode;
}

interface Props<V extends string> extends Words {
  label: string;
  choices: Choice<V>[];
  value: V;
  onChange: (value: V) => void;
  /** More to choose, under the choices — the devices "only these" means. */
  children?: ReactNode;
  /** More controls in the row, after the choices. */
  after?: ReactNode;
}

/** The chosen one's mark. */
export function Tick() {
  return <Icon name="check" className="choice-tick" />;
}

export default function ChoiceRow<V extends string>({
  label,
  choices,
  value,
  onChange,
  note,
  hint,
  more,
  facts,
  children,
  after,
}: Props<V>) {
  // Labels repeat between rows ("Intros and credits"); an id per row does not.
  const id = useId();
  const outer = useContext(ParentContext);
  const keyOf = (v: V) => `choice:${id}:${v}`;
  // A question not answered yet (the first run's devices) lands on its first
  // choice. Left from the first choice still goes back to the list of sections.
  const chosen = choices.some((c) => c.value === value) ? value : choices[0]?.value;
  const { ref, focusKey } = useFocusGroup('row', {
    current: chosen === undefined ? undefined : keyOf(chosen),
  });
  return (
    // The row's words are inside its group: Read more is its last control.
    <FocusProvider value={focusKey}>
      <div className="choice-row">
        <div className="choice-label">{label}</div>
        <div
          className="choice-options"
          ref={ref}
          // Up and Down out of it measure from the choice the ring is on (focusGroups.ts).
          data-leave-from-ring=""
        >
          <div className="set-segment" role="radiogroup" aria-label={label}>
            {choices.map((choice) => (
              <FocusButton
                key={choice.value}
                focusKey={keyOf(choice.value)}
                className={`choice ${choice.value === value ? 'chosen' : ''}`}
                onSelect={() => onChange(choice.value)}
              >
                {choice.value === value && <Tick />}
                {choice.label}
              </FocusButton>
            ))}
          </div>
          {after}
        </div>
        {/* What is under the row is not part of it. */}
        <FocusProvider value={outer}>{children}</FocusProvider>
        <Explain title={label} note={note} hint={hint} more={more} facts={facts} />
      </div>
    </FocusProvider>
  );
}

/** What is said about a row: beside it in Settings, under it elsewhere. */
function Explain({ title, note, hint, more, facts }: Words & { title: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [fits, setFits] = useState(false);
  const [open, setOpen] = useState(false);
  const has = Boolean(more);

  // Whether the column has room for all of it, asked again as it is drawn
  // and as the window changes. Under the row (a narrow window, the setup
  // pages) there is no column: the rest stays behind the link.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !has) return;
    const measure = () => {
      if (el.clientHeight === 0) return;
      const style = getComputedStyle(el);
      if (style.position !== 'fixed') return setFits(false);
      const rest = el.querySelector<HTMLElement>('.set-explain-more');
      const link = el.querySelector<HTMLElement>('.set-more');
      const hidden = rest?.hidden ?? false;
      if (rest) rest.hidden = false;
      if (link) link.style.display = 'none';
      const room = el.scrollHeight <= el.clientHeight + 1;
      if (rest) rest.hidden = hidden;
      if (link) link.style.display = '';
      setFits(room);
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      watch.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [has, title, note, hint, more, facts]);

  if (!note && !hint && !more && !facts) return null;
  return (
    <div className="set-explain" ref={ref}>
      <div className="set-title">{title}</div>
      {note && <p className="choice-note">{note}</p>}
      {hint && <p className="choice-hint">{hint}</p>}
      {facts}
      {has && (
        <div className="set-explain-more" hidden={!fits && !open}>
          {more}
        </div>
      )}
      {has && !fits && (
        <FocusButton className="set-more" onSelect={() => setOpen(!open)}>
          {open ? 'Less' : 'Read more'}
        </FocusButton>
      )}
    </div>
  );
}

/**
 * A row that is not a list of choices — buttons, a list, a field — drawn and
 * explained as one. Its controls are one row to the keys. Without a `label`
 * the controls have the whole line: a bar of buttons.
 */
export function SetRow({
  label,
  sub,
  title,
  note,
  hint,
  more,
  facts,
  below,
  className,
  children,
}: Words & {
  label?: ReactNode;
  /** A second, quieter line under the name. */
  sub?: ReactNode;
  /** The explanation's heading, where `label` is not just words. */
  title?: ReactNode;
  /** Under the whole row: what a press brought up. */
  below?: ReactNode;
  className?: string;
  children?: ReactNode;
}) {
  const outer = useContext(ParentContext);
  const { ref, focusKey } = useFocusGroup('row');
  return (
    <FocusProvider value={focusKey}>
      <div className={`choice-row${label ? '' : ' set-bare'}${className ? ` ${className}` : ''}`}>
        {label && (
          <div className="set-name">
            <div className="choice-label">{label}</div>
            {sub && <span className="set-sub">{sub}</span>}
          </div>
        )}
        <div className="choice-options set-controls" ref={ref}>
          {children}
        </div>
        {below && (
          <FocusProvider value={outer}>
            <div className="set-below">{below}</div>
          </FocusProvider>
        )}
        <Explain title={title ?? label} note={note} hint={hint} more={more} facts={facts} />
      </div>
    </FocusProvider>
  );
}
