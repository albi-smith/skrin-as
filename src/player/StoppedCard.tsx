/**
 * The card for a file that stopped before the film did (playedPlace.ts): what
 * happened, and the ways on. Nothing is marked and nothing follows by itself,
 * since some files claim to be longer than they are, and only the person knows
 * whether they saw the end.
 */
import FocusButton from '../ui/FocusButton';
import FocusGroup from '../ui/FocusGroup';
import { STOPPED_TRY_KEY } from './focusKeys';
import type { Stopped } from './session';
import { stoppedText } from './stoppedText';
import type { Step } from './useNeighbours';

export default function StoppedCard({
  stopped,
  duration,
  placeKept,
  onTryAgain,
  onWatched,
  next,
  onLeave,
}: {
  stopped: Stopped;
  duration: number | null;
  /** The place is one Skrin keeps: a film in the library, or a video resumed by its path. */
  placeKept: boolean;
  onTryAgain: () => void;
  onWatched: (() => void) | null;
  next: Step | null;
  onLeave: () => void;
}) {
  return (
    <div className="up-next stopped-card" role="alert">
      <div className="up-next-body">
        <div className="up-next-title">Stopped before the end</div>
        <p className="stopped-text">{stoppedText(stopped, duration, placeKept)}</p>
        <FocusGroup kind="row" className="up-next-actions">
          <FocusButton className="btn-primary" focusKey={STOPPED_TRY_KEY} onSelect={onTryAgain}>
            Try again
          </FocusButton>
          {onWatched && (
            <FocusButton className="btn-secondary" onSelect={onWatched}>
              Mark as watched
            </FocusButton>
          )}
          {next && (
            <FocusButton className="btn-secondary" onSelect={next.play}>
              Play next
            </FocusButton>
          )}
          <FocusButton className="btn-secondary" onSelect={onLeave}>
            Back to library
          </FocusButton>
        </FocusGroup>
      </div>
    </div>
  );
}
