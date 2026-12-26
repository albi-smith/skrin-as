/**
 * Which step of a film's start is being waited for. A start that hangs shows
 * a black player and says nothing, so the name of the step it hangs on is all
 * there is to go by: the self-test hooks read it.
 */
import type { FilmStartPlayer } from './filmStart';

let waitingFor: { step: string } | null = null;

/** The step the newest start waits for now, or null. */
export const startStepNow = (): string | null => waitingFor?.step ?? null;

/** The same steps, each noted while it has not answered. */
export function notingSteps(player: FilmStartPlayer): FilmStartPlayer {
  return new Proxy(player, {
    get(steps, name, self) {
      const step: unknown = Reflect.get(steps, name, self);
      if (typeof step !== 'function') return step;
      return (...args: unknown[]) => {
        const answer: unknown = step.apply(steps, args);
        if (!(answer instanceof Promise)) return answer;
        // Its own object: a step of the film before, answered late, takes only its own away.
        const mine = { step: String(name) };
        waitingFor = mine;
        const over = () => {
          if (waitingFor === mine) waitingFor = null;
        };
        answer.then(over, over);
        return answer;
      };
    },
  });
}
