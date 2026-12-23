/**
 * Ten seconds is about ten seconds, in a film with a keyframe only every 10.4
 * (INBOX 46): paused on a keyframe Right used to stand still, and Left could
 * go twenty back. The same by arrow, by the on-screen button and by a remote's
 * transport key; the seek bar stays exact.
 */
import { expect, test, type Page } from './test';
import { focused, pause } from './kb';

interface Fake {
  position: number;
  paused: boolean;
  path: string | null;
  keyframeEvery: number | null;
}
const at = (page: Page) => page.evaluate(() => (window as unknown as { __fakeMpv: Fake }).__fakeMpv.position);

/** A press, and the half second after the last of a run of taps that sends it. */
async function tap(page: Page, key: string): Promise<void> {
  await page.keyboard.press(key);
  await pause(page, 900, 'time on purpose: a run of taps is over after half a second');
}

test('a skip moves about what it says, by arrow, button and remote', async ({ page }) => {
  const day = new Date('2026-10-02T12:00:00');
  await page.clock.setFixedTime(day);
  await page.goto('/');
  await expect.poll(() => focused(page)).toContain('Play');
  await page.keyboard.press('Enter');
  await page.clock.setSystemTime(day);
  await expect.poll(() => at(page)).toBeGreaterThan(0.5);
  await page.keyboard.press(' ');
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __fakeMpv: Fake }).__fakeMpv.paused))
    .toBe(true);
  // Paused exactly on a keyframe, the worst place.
  const seekExactly = (to: number) =>
    page.evaluate(async (s) => {
      (window as unknown as { __fakeMpv: Fake }).__fakeMpv.keyframeEvery = 10.4;
      const engine = await import(/* @vite-ignore */ '/src/player/engine.ts' as string);
      await engine.seekTo(s);
    }, to);
  const moved = async (act: () => Promise<void>, from: number, way: 1 | -1, by = 10) => {
    await seekExactly(from);
    await expect.poll(() => at(page)).toBeCloseTo(from, 1);
    await pause(page, 300, 'the page hears the new position before the next press');
    await act();
    await expect.poll(async () => ((await at(page)) - from) * way).toBeGreaterThan(by * 0.45);
    expect(((await at(page)) - from) * way).toBeLessThan(by * 1.55);
  };

  for (const from of [104, 107, 113.9]) {
    await moved(() => tap(page, 'ArrowRight'), from, 1);
    await moved(() => tap(page, 'ArrowLeft'), from, -1);
    await moved(() => page.getByRole('button', { name: 'Forward 10 seconds' }).click(), from, 1);
    await moved(() => page.getByRole('button', { name: 'Back 10 seconds' }).click(), from, -1);
    for (const [key, way] of [['MediaFastForward', 1], ['MediaRewind', -1]] as const) {
      await moved(
        () => page.evaluate((k) => void window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })), key),
        from,
        way,
        30
      );
    }
  }

  // Three presses, three steps on.
  await seekExactly(104);
  await pause(page, 300, 'the page hears the new position before the next press');
  for (let i = 0; i < 3; i++) await tap(page, 'ArrowRight');
  await expect.poll(() => at(page)).toBeCloseTo(135.2, 1);
});
