/**
 * Settings → Intros & credits → "Where ffmpeg is": the status line answers for
 * the path in the field now. A slow check of an earlier path that finishes
 * after a newer one must not replace it (R26-08).
 */
import { expect, test, type Page } from '@playwright/test';
import { press, focused, open, pause } from './kb';

const SLOW = '/slow/ffmpeg';
const MISSING = '/nope/ffmpeg';

const held = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { __kinemaMock: { heldFfmpegStatus: unknown[] } }).__kinemaMock.heldFfmpegStatus.length
  );

const onPathField = (page: Page) =>
  page.evaluate(
    () => document.querySelector('input.focused, .focused input')?.getAttribute('placeholder') === 'Skrin’s own'
  );

/** Settings → Intros & credits and the ring on the path field, by keys from Home. */
async function toPathField(page: Page): Promise<void> {
  await press(page, 'ArrowUp', 2);
  await press(page, 'ArrowRight', 5);
  await expect.poll(() => focused(page)).toBe('Settings');
  await press(page, 'Enter');
  await expect.poll(() => focused(page)).toBe('Library');
  for (let i = 0; i < 12 && (await focused(page)) !== 'Intros & credits'; i++) {
    await press(page, 'ArrowDown');
  }
  await press(page, 'Enter');
  await expect(page.locator('.settings-section h2').first()).toHaveText('Intros & credits');
  if (await page.evaluate(() => Boolean(document.querySelector('.settings-nav .focused')))) {
    await press(page, 'ArrowRight');
  }
  for (let i = 0; i < 12 && !(await onPathField(page)); i++) await press(page, 'ArrowDown');
  await expect.poll(() => onPathField(page)).toBe(true);
}

test('a slow check of an earlier ffmpeg path cannot overwrite the newer path’s answer', async ({ page }) => {
  await page.addInitScript(
    ([slow, missing]) => {
      localStorage.setItem('kinemaMockFfmpegFound', 'path');
      localStorage.setItem('kinemaMockFfmpegHold', slow);
      localStorage.setItem('kinemaMockFfmpegMissing', missing);
      localStorage.setItem('kinemaMockFfmpegLacks', 'hevc');
    },
    [SLOW, MISSING]
  );
  await open(page, 'windows');
  await toPathField(page);
  const section = page.locator('.settings-content');

  // A working path whose check is slow: asked, not answered.
  await page.keyboard.type(SLOW);
  await expect.poll(() => held(page)).toBe(1);

  // Edited again past the debounce, to a path that does not run: answered at once.
  await page.keyboard.press('Control+A');
  await page.keyboard.type(MISSING);
  await expect(section).toContainText(`Could not find ffmpeg (looked for "${MISSING}")`);

  // The first check now finishes, well.
  await page.evaluate(() =>
    (window as unknown as { __kinemaMock: { releaseFfmpegStatus: () => void } }).__kinemaMock.releaseFfmpegStatus()
  );
  await expect.poll(() => held(page)).toBe(0);
  await pause(page, 500, 'a late answer, that must change nothing, has time to land');

  // The current path's error stays, and nothing is said about the old path.
  await expect(section).toContainText(`Could not find ffmpeg (looked for "${MISSING}")`);
  await expect(section).not.toContainText('Found ffmpeg');
  await expect(section).not.toContainText(SLOW);
  await expect(section).not.toContainText('cannot decode');
});
