/**
 * "Time's up" (PROFILES.md §3, input table): a child's daily watch time is
 * used, so nothing new starts. OK goes back to Home; the household PIN gives
 * 30 more minutes today (profiles.rs `extend_watch`). One screen, the same by
 * remote, controller, keyboard and mouse.
 */
import { useCallback, useState } from 'react';
import Dialog, { DialogRow, DialogRows } from './Dialog';
import PinPad from './PinPad';
import { userError } from './errors';
import { extendWatchTime } from '../profiles/watchTime';

export const TIMES_UP_KEY = 'times-up-home';

export default function TimesUp({ onClose, onMore }: { onClose: () => void; onMore: () => void }) {
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const more = useCallback(() => {
    setAsking(false);
    extendWatchTime()
      .then(onMore)
      .catch((e: unknown) => setError(userError(e)));
  }, [onMore]);

  if (asking) {
    return <PinPad mode="check" title="30 more minutes today" onDone={more} onCancel={() => setAsking(false)} />;
  }
  return (
    <Dialog
      title="Time's up for today"
      label="Time's up"
      note="Today's watch time is used. It starts again tomorrow morning."
      className="times-up"
      current={TIMES_UP_KEY}
      onClose={onClose}
    >
      <DialogRows>
        <DialogRow icon="home" focusKey={TIMES_UP_KEY} onSelect={onClose}>
          Back to Home
        </DialogRow>
        <DialogRow icon="lock" focusKey="times-up-more" onSelect={() => setAsking(true)}>
          30 more minutes
          <span className="dialog-row-sub">Needs the household PIN</span>
        </DialogRow>
      </DialogRows>
      {error && <p className="leave-error">{error}</p>}
    </Dialog>
  );
}
