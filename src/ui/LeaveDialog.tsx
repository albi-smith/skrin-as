/**
 * Leaving Skrin from the sofa.
 *
 * In TV mode the app fills the screen, so there is no title bar and no close
 * button, and a remote has nothing else to reach for. Back on Home (with
 * nowhere further back to go) opens this instead: close Skrin, put the PC to
 * sleep, or shut it down — the last two only where Skrin can do them
 * (`capabilities.ts`). Back again, or Cancel, closes it and leaves Home as it
 * was, with the ring where it had been.
 */
import { useState } from 'react';
import Dialog, { DialogRow, DialogRows } from './Dialog';
import FocusButton from './FocusButton';
import { powerAction, type PowerAction } from './api';
import { userError } from './errors';
import { useCapabilities } from '../capabilities';

const FIRST_KEY = 'leave-close';

interface Props {
  onClose: () => void;
}

export default function LeaveDialog({ onClose }: Props) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const can = useCapabilities();

  // The choices stay on screen while one runs, so a refusal leaves the ring
  // on the choice that was refused. Replacing them with the progress line
  // sent it back to Close Skrin, one OK away from closing instead of trying
  // again.
  const run = (action: PowerAction, doing: string) => {
    if (busy) return;
    setError(null);
    setBusy(doing);
    powerAction(action)
      .then(() => {
        // Sleep returns once the PC is awake again; Skrin is where it was.
        if (action === 'sleep') onClose();
      })
      .catch((e: unknown) => {
        setBusy(null);
        setError(userError(e));
      });
  };

  return (
    <Dialog
      title="Leave Skrin"
      className="leave-skrin"
      current={FIRST_KEY}
      onClose={onClose}
      foot={
        <FocusButton className="btn-secondary" onSelect={onClose}>
          Cancel
        </FocusButton>
      }
    >
      <DialogRows>
        <DialogRow icon="close" focusKey={FIRST_KEY} onSelect={() => run('close', 'Closing Skrin…')}>
          Close Skrin
        </DialogRow>
        {can?.sleep && (
          <DialogRow icon="sleep" onSelect={() => run('sleep', 'Going to sleep…')}>
            Put the PC to sleep
          </DialogRow>
        )}
        {can?.shut_down && (
          <DialogRow icon="power" onSelect={() => run('shutdown', 'Shutting down…')}>
            Shut down the PC
          </DialogRow>
        )}
      </DialogRows>
      {busy && <p className="dialog-said">{busy}</p>}
      {error && <p className="leave-error">{error}</p>}
    </Dialog>
  );
}
