/**
 * Keyboard flows (split from keyboard.e2e.ts, 2026-10-29): ffmpeg and Skiptro: finding them, and what each system offers.
 * Keys only, in each engine `playwright.config.ts` lists. Nothing here touches
 * the mouse: one stray hover repairs focus and hides the failure
 * (CONTRIBUTING, "Two failure modes"). Shared helpers: kb.ts.
 */
import { expect, test, type Page } from '@playwright/test';
import { press, focused, open } from './kb';

/** Home's ffmpeg notice, its button under the ring: Down to the notices, then along. */
async function toFfmpegNotice(page: Page, button: string): Promise<void> {
  const inNotices = () => page.locator('.home-notices .focused').count();
  for (let i = 0; i < 4 && (await inNotices()) === 0; i++) await press(page, 'ArrowDown');
  for (let i = 0; i < 6 && (await focused(page)) !== button; i++) await press(page, 'ArrowRight');
  await expect.poll(() => focused(page)).toBe(button);
  await expect(page.locator('.home-notice').last()).toContainText('ffmpeg is missing');
}

/** Whether the ring is on Settings' ffmpeg path field (an input: no text of its own). */
const onPathField = (page: Page) =>
  page.evaluate(
    () => document.querySelector('input.focused, .focused input')?.getAttribute('placeholder') === 'Skrin’s own'
  );

/** Settings → Intros & credits, by keys from Home. */
async function toIntrosSettings(page: Page): Promise<void> {
  await press(page, 'ArrowUp', 2);
  await press(page, 'ArrowRight', 5);
  await expect.poll(() => focused(page)).toBe('Settings');
  await press(page, 'Enter');
  await expect.poll(() => focused(page)).toBe('Library');
  for (let i = 0; i < 12 && (await focused(page)) !== 'Intros & credits'; i++) {
    await press(page, 'ArrowDown');
  }
  await expect.poll(() => focused(page)).toBe('Intros & credits');
  await press(page, 'Enter');
  await expect(page.locator('.settings-section h2').first()).toHaveText('Intros & credits');
  // Into the section, when the ring stayed in the list of sections.
  if (await page.evaluate(() => Boolean(document.querySelector('.settings-nav .focused')))) {
    await press(page, 'ArrowRight');
  }
}

test('Windows: Skrin’s own ffmpeg is found; Home says nothing, Settings says whose', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('kinemaMockFfmpegFound', '1'));
  await open(page, 'windows');
  await expect(page.locator('body')).not.toContainText('ffmpeg is missing');
  await toIntrosSettings(page);
  const section = page.locator('.settings-content');
  await expect(section.locator('.settings-ok').first()).toContainText(
    'Using the ffmpeg that comes with Skrin'
  );
  // Nothing to install or download: ffmpeg is just there.
  await expect(section).not.toContainText('Install ffmpeg');
  await expect(section).not.toContainText('download page');
  await expect(section).not.toContainText('winget');
  // The path field is still reachable by remote, and a path typed there wins.
  for (let i = 0; i < 12 && !(await onPathField(page)); i++) {
    await press(page, 'ArrowDown');
  }
  await expect.poll(() => onPathField(page)).toBe(true);
});

test('No ffmpeg at all: Home’s notice opens Settings at the path, which says what to do', async ({
  page,
}) => {
  await open(page, 'windows');
  await toFfmpegNotice(page, 'Settings');
  await expect(page.locator('body')).not.toContainText('Install ffmpeg');
  await press(page, 'Enter');
  await expect(page.locator('.settings-section h2').first()).toHaveText('Intros & credits');
  const section = page.locator('.settings-content');
  await expect(section).toContainText('Could not find ffmpeg');
  await expect(section).toContainText('installing Skrin again brings it back');
  await expect.poll(() => onPathField(page)).toBe(true);
});

test("an ffmpeg without HEVC or E-AC-3 (Fedora's own) is found, and what it costs is said", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('kinemaMockFfmpegFound', 'path');
    localStorage.setItem('kinemaMockFfmpegLacks', 'hevc,eac3');
  });
  await open(page, 'linux');
  // Found, so Home has nothing to say about it.
  await expect(page.locator('body')).not.toContainText('need ffmpeg');
  await press(page, 'ArrowUp', 2);
  await press(page, 'ArrowRight', 5);
  await expect.poll(() => focused(page)).toBe('Settings');
  await press(page, 'Enter');
  await press(page, 'ArrowDown');
  for (let i = 0; i < 12 && (await focused(page)) !== 'Intros & credits'; i++) {
    await press(page, 'ArrowDown');
  }
  await press(page, 'Enter');
  const section = page.locator('.settings-content');
  await expect(section).toContainText('Found ffmpeg at');
  await expect(section).toContainText('cannot decode HEVC video or E-AC-3 sound');
  await expect(section).toContainText('the picture shape is not measured');
});

test('Linux: Home sends a missing ffmpeg to Settings; nothing offers to install it', async ({
  page,
}) => {
  await open(page, 'linux');
  await toFfmpegNotice(page, 'Settings');
  await expect(page.locator('body')).not.toContainText('Install ffmpeg');
  await expect(page.locator('body')).not.toContainText('winget');
});

test('Android: nothing offers ffmpeg or Skiptro, which an Android app cannot run', async ({
  page,
}) => {
  await page.setViewportSize({ width: 960, height: 540 });
  await page.addInitScript(() => localStorage.setItem('kinemaMockSystem', 'android'));
  await page.goto('/');
  await expect.poll(() => focused(page)).toContain('Play');
  // The mock has no ffmpeg; on a desktop Home would say so.
  await expect(page.locator('body')).not.toContainText('need ffmpeg');

  await press(page, 'ArrowUp', 2);
  await press(page, 'ArrowRight', 5);
  await expect.poll(() => focused(page)).toBe('Settings');
  await press(page, 'Enter');
  await press(page, 'ArrowDown');
  for (let i = 0; i < 6 && (await focused(page)) !== 'Intros & credits'; i++) {
    await press(page, 'ArrowDown');
  }
  await press(page, 'Enter');
  const section = page.locator('.settings-content');
  await expect(section.locator('h2')).toHaveText(['Intros & credits', 'How Skrin finds them']);
  await expect(section).toContainText('cannot listen to the episodes itself');
  await expect(section.locator('h3')).toHaveText(['Times shared by other viewers']);
  await expect(section.locator('.choice-label')).toContainText(['Look up TheIntroDB', 'Look up IntroDB']);
  await expect(section).not.toContainText('ffmpeg');
  await expect(section).not.toContainText('Skiptro');
});
