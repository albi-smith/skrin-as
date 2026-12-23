/** What the card says when a file stopped before the film did (StoppedCard.tsx). */
import { formatTime } from '../ui/format';
import type { Stopped } from './session';

/** What is known, and no more: where it stopped, and what a look at the file said. */
export function stoppedText(stopped: Stopped, duration: number | null, placeKept: boolean): string {
  const of = duration === null ? '' : ` of ${formatTime(duration)}`;
  const kept = placeKept ? ' Your place is kept.' : '';
  if (stopped.why === 'short') {
    return (
      `This file is ${formatTime(duration ?? stopped.place)} long, but should be about ` +
      `${formatTime(stopped.expected ?? 0)}. It may be only partly copied. It is not marked as watched.`
    );
  }
  const where =
    stopped.at === null
      ? `Nothing could be played from ${formatTime(stopped.place)}${of}.`
      : `The file stopped at ${formatTime(stopped.at)}${of}.`;
  const why =
    stopped.why === 'cut'
      ? ' It may be only partly copied, or damaged.'
      : stopped.why === 'unreachable'
        ? ' Skrin cannot read it right now: the drive or share it is on may have stopped answering.'
        : '';
  return `${where}${why}${kept}`;
}
