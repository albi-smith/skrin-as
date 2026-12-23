/**
 * A skip that is quick and still goes where it says.
 *
 * Skips land on keyframes, because decoding on from one to the exact second
 * costs up to a second or two on a 4K film and a weak decoder. But mpv's
 * `absolute+keyframes` takes the keyframe *before* the target, never the
 * nearest (docs/GOTCHAS.md), and many films have one only every ten seconds:
 * ten seconds on could be two, or none at all when paused on a keyframe, and
 * ten back could be twenty.
 *
 * One rule for both directions, and for the arrows, the buttons and a remote:
 * 1. the keyframe before the target;
 * 2. more than half the skip short of it: on to the next one;
 * 3. that one no way on from where the skip began, or far past the target
 *    (very long gaps): exactly the target.
 *
 * Plain code with no engine in it, so a test can give it any film.
 */

/** Past the target by more than this is not where the skip said. */
const TOO_FAR_SECS = 20;

/** Jump, and answer where the film stands once it has; null when nobody can say. */
export interface SkipSteps {
  /** To the last keyframe at or before `seconds`. */
  keyframeBefore(seconds: number): Promise<number | null>;
  /** On to the first keyframe at least `seconds` further than here. */
  keyframeAfter(seconds: number): Promise<number | null>;
  exactly(seconds: number): Promise<number | null>;
}

/**
 * Skip from `from` to `target`. `wanted` turns false when another seek was
 * asked for meanwhile, which this one must not then undo.
 */
export async function quickSkip(
  from: number,
  target: number,
  steps: SkipSteps,
  wanted: () => boolean
): Promise<void> {
  const first = await steps.keyframeBefore(target);
  if (first === null || !wanted()) return;
  const short = target - first;
  if (short <= Math.abs(target - from) / 2) return;
  const second = await steps.keyframeAfter(short);
  if (second === null || !wanted()) return;
  const onward = target >= from ? second > from : second < from;
  if (onward && second - target <= TOO_FAR_SECS) return;
  await steps.exactly(target);
}
