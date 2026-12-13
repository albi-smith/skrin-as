/**
 * The frame of Copy a library's two screens (SendLibrary, ReceiveLibrary):
 * the shared window, one step of them at a time. Each step names its first
 * control; the ring goes there when the step changes. Back, Escape, B and
 * Backspace (outside a text field) go back a step; a click beside it does
 * nothing, since a code may be showing.
 */
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import Dialog from './Dialog';
import { focusTo } from './focus';

interface Props {
  label: string;
  title: string;
  /** The step's first control, by focus key. */
  first: string;
  onBack: () => void;
  /** While a pad is open over it, its keys are the pad's. */
  paused?: boolean;
  children: ReactNode;
}

const nothing = () => undefined;

export default function CopyDialog({ label, title, first, onBack, paused = false, children }: Props) {
  const held = useRef(paused);
  useLayoutEffect(() => {
    held.current = paused;
  }, [paused]);

  useEffect(() => {
    if (!paused) focusTo(first);
  }, [first, paused]);

  return (
    <Dialog
      title={title}
      label={label}
      size="medium"
      className="copy-dialog"
      current={first}
      onBack={onBack}
      heldBack={held}
      onClose={nothing}
    >
      {children}
    </Dialog>
  );
}
