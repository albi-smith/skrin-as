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
 * ui.css; `useActiveRow`): what happens, what may be noticed, and behind
 * More the exact and longer words. Elsewhere it is said under the choices.
 *
 * The choices are a row (focusGroups.ts): Up or Down into it lands on the
 * chosen one (owner, 2026-10-30), so OK without moving changes nothing.
 */
import { useId, useState, type ReactNode } from 'react';
import FocusButton from './FocusButton';
import FocusGroup, { FocusProvider } from './FocusGroup';
import { useFocusGroup } from './focusGroups';

export interface Choice<V extends string> {
  value: V;
  label: string;
}

interface Words {
  /** What happens, in a sentence or two. */
  note?: ReactNode;
  /** What may be noticed, when to pick another. Quieter, under `note`. */
  hint?: ReactNode;
  /** The exact terms and the rest, behind More. */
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
}: Props<V>) {
  const [open, setOpen] = useState(false);
  return (
    <div className="choice-row">
      <div className="choice-label">{label}</div>
      <ChoiceOptions label={label} choices={choices} value={value} onChange={onChange}>
        {more && <MoreButton open={open} onToggle={() => setOpen(!open)} />}
      </ChoiceOptions>
      {children}
      <Explain title={label} note={note} hint={hint} more={open ? more : undefined} facts={facts} />
    </div>
  );
}

function MoreButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <FocusButton className="set-more" onSelect={onToggle}>
      {open ? 'Less' : 'Read more'}
    </FocusButton>
  );
}

/** What is said about a row: beside it in Settings, under it elsewhere. */
function Explain({ title, note, hint, more, facts }: Words & { title: ReactNode }) {
  if (!note && !hint && !more && !facts) return null;
  return (
    <div className="set-explain">
      <div className="set-title">{title}</div>
      {note && <p className="choice-note">{note}</p>}
      {hint && <p className="choice-hint">{hint}</p>}
      {facts}
      {more && <div className="set-explain-more">{more}</div>}
    </div>
  );
}

/**
 * A row that is not a list of choices — buttons, a list, a field — drawn and
 * explained as one. Its controls are one row to the keys.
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
  label: ReactNode;
  /** A second, quieter line under the name. */
  sub?: ReactNode;
  /** The explanation's heading, where `label` is not just words. */
  title?: ReactNode;
  /** Under the whole row: what a press brought up. */
  below?: ReactNode;
  className?: string;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`choice-row${className ? ` ${className}` : ''}`}>
      <div className="set-name">
        <div className="choice-label">{label}</div>
        {sub && <span className="set-sub">{sub}</span>}
      </div>
      <FocusGroup kind="row" className="choice-options set-controls">
        {children}
        {more && <MoreButton open={open} onToggle={() => setOpen(!open)} />}
      </FocusGroup>
      {below && <div className="set-below">{below}</div>}
      <Explain title={title ?? label} note={note} hint={hint} more={open ? more : undefined} facts={facts} />
    </div>
  );
}

/** The choices alone, as one row: what is under them stays part of the page. */
function ChoiceOptions<V extends string>({
  label,
  choices,
  value,
  onChange,
  children,
}: Pick<Props<V>, 'label' | 'choices' | 'value' | 'onChange' | 'children'>) {
  // Labels repeat between rows ("Intros and credits"); an id per row does not.
  const id = useId();
  const keyOf = (v: V) => `choice:${id}:${v}`;
  // A question not answered yet (the first run's devices) lands on its first
  // choice. Left from the first choice still goes back to the list of sections.
  const chosen = choices.some((c) => c.value === value) ? value : choices[0]?.value;
  const { ref, focusKey } = useFocusGroup('row', {
    current: chosen === undefined ? undefined : keyOf(chosen),
  });
  return (
    <FocusProvider value={focusKey}>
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
              {choice.value === value && <span className="choice-tick">✓</span>}
              {choice.label}
            </FocusButton>
          ))}
        </div>
        {children}
      </div>
    </FocusProvider>
  );
}
