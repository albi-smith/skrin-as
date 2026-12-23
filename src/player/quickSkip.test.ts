import { describe, expect, it } from 'vitest';
import { quickSkip } from './quickSkip';

/** A film with a keyframe every `gap` seconds; answers where the skip ended and how many jumps it took. */
async function skip(gap: number, from: number, target: number, length = 600) {
  let at = from;
  let jumps = 0;
  const go = (to: number) => {
    jumps += 1;
    at = to;
    return Promise.resolve(at);
  };
  await quickSkip(
    from,
    target,
    {
      keyframeBefore: (s) => go(Math.floor(s / gap + 1e-9) * gap),
      keyframeAfter: (s) => go(Math.min(length, Math.ceil((at + s) / gap - 1e-9) * gap)),
      exactly: go,
    },
    () => true
  );
  return { at: Math.round(at * 10) / 10, jumps };
}

describe('a ten-second skip', () => {
  it('with close keyframes is one jump, as before', async () => {
    expect(await skip(2, 31, 41)).toEqual({ at: 40, jumps: 1 });
    expect(await skip(2, 31, 21)).toEqual({ at: 20, jumps: 1 });
  });

  it('with a keyframe every 10.4 s never stands still, and moves near ten both ways', async () => {
    // Paused on a keyframe: three presses used to stay on it.
    expect(await skip(10.4, 20.8, 30.8)).toEqual({ at: 31.2, jumps: 2 });
    for (let from = 10.4; from < 60; from += 0.7) {
      const on = (await skip(10.4, from, from + 10)).at - from;
      const back = from - (await skip(10.4, from, from - 10)).at;
      for (const moved of [on, back]) {
        expect(moved).toBeGreaterThan(4.5);
        expect(moved).toBeLessThan(15.5);
      }
    }
  });

  it('with very long gaps goes on, or exactly there, never the wrong way', async () => {
    expect(await skip(25, 11, 21)).toEqual({ at: 25, jumps: 2 });
    // The next keyframe after the target is past where it began: exactly.
    expect(await skip(25, 24, 14)).toEqual({ at: 14, jumps: 3 });
    expect(await skip(60, 11, 21)).toEqual({ at: 21, jumps: 3 });
  });

  it('a long skip is one jump', async () => {
    expect((await skip(10.4, 100, 160)).jumps).toBe(1);
  });

  it('stops at once when another seek came, or nobody can say where it is', async () => {
    let jumps = 0;
    const count = (to: number | null) => () => {
      jumps += 1;
      return Promise.resolve(to);
    };
    await quickSkip(20, 30, { keyframeBefore: count(20), keyframeAfter: count(30), exactly: count(30) }, () => false);
    expect(jumps).toBe(1);
    await quickSkip(20, 30, { keyframeBefore: count(null), keyframeAfter: count(30), exactly: count(30) }, () => true);
    expect(jumps).toBe(2);
  });
});
