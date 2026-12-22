import { describe, expect, it } from 'vitest';
import { freeStuckSwitch } from './stuckSwitch';

/** A film that answers each look with the next of these; the last one stays. */
function film(looks: { held: boolean | null; at: number | null }[]) {
  let i = -1;
  const now = () => looks[Math.min(i, looks.length - 1)];
  const seen = { nudges: 0 };
  return {
    seen,
    held: async () => now().held,
    position: async () => now().at,
    nudge: async () => void seen.nudges++,
    wait: async () => void i++,
  };
}

describe('freeStuckSwitch', () => {
  it('frees a film held at the same moment twice running, once', async () => {
    const f = film([{ held: true, at: 2.79 }]);
    expect(await freeStuckSwitch(f)).toBe(true);
    expect(f.seen.nudges).toBe(1);
  });

  it('leaves a film alone that plays on', async () => {
    const f = film([1, 1.4, 1.8, 2.2, 2.6].map((at) => ({ held: false, at })));
    expect(await freeStuckSwitch(f)).toBe(false);
    expect(f.seen.nudges).toBe(0);
  });

  it('leaves a film alone that waited a moment and went on', async () => {
    const f = film([
      { held: true, at: 5 },
      { held: false, at: 5 },
      { held: true, at: 5.3 },
      { held: true, at: 5.6 },
      { held: false, at: 6 },
    ]);
    expect(await freeStuckSwitch(f)).toBe(false);
    expect(f.seen.nudges).toBe(0);
  });

  it('does nothing for a film the person paused, or one that cannot say', async () => {
    expect(await freeStuckSwitch(film([{ held: false, at: 7 }]))).toBe(false);
    expect(await freeStuckSwitch(film([{ held: null, at: null }]))).toBe(false);
  });
});
