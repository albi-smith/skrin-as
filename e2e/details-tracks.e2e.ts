/**
 * Audio & subtitles on a title's page, before Play (trackPick.ts,
 * TrackChoiceDialog.tsx; round 15 B): only from what the probe read in the
 * file Play starts, kept where the player keeps a choice made while
 * watching, and the file opens with it. The mock's film holds English sound
 * only and English, Norwegian and Swedish subtitles; the series' episodes
 * were never read, so they offer nothing. Keyboard (the mouse untouched),
 * then the mouse.
 */
import { expect, test, type Page } from '@playwright/test';
import { focused, press } from './kb';

interface FakeMpv {
  path: string | null;
  commands: { name: string; args: string[] }[];
}
const sets = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __fakeMpv: FakeMpv }).__fakeMpv.commands
      .filter((c) => c.name === 'set')
      .map((c) => c.args.join('='))
  );

async function open(page: Page): Promise<void> {
  await page.addInitScript(() => localStorage.removeItem('kinemaMockSystem'));
  await page.goto('/');
  await expect.poll(() => focused(page)).toContain('Play');
}

/** The button beside Play that says, and changes, what the film opens with. */
const tracksButton = (page: Page) => page.locator('.detail-actions button', { hasText: 'subtitles' });
/** Its second line: what the file opens with. */
const chosenNow = (page: Page) => tracksButton(page).locator('.disc-note');

async function titlePage(page: Page, name: string): Promise<void> {
  for (let i = 0; i < 6 && !(await focused(page))?.startsWith(name); i++) await press(page, 'ArrowDown');
  await press(page, 'Enter');
  await expect.poll(() => focused(page)).toMatch(/^(Play|Resume)/);
}

async function until(page: Page, key: string, text: string, max = 8): Promise<void> {
  for (let i = 0; i < max && !((await focused(page)) ?? '').includes(text); i++) await press(page, key);
  expect(await focused(page)).toContain(text);
}

test('by keyboard: subtitles chosen before Play, the file opens with them, kept', async ({ page }) => {
  await open(page);
  await titlePage(page, 'Example Film');
  const button = chosenNow(page);
  // One sound language: nothing to say about it on the button. Settings show no
  // subtitles for English sound here.
  await expect(button).toHaveText('English, no subtitles');
  await until(page, 'ArrowRight', 'subtitles');
  await press(page, 'Enter');
  const dialog = page.getByRole('dialog', { name: 'Audio & subtitles' });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('h3')).toHaveText(['Audio', 'Subtitles']);
  // Every sound says its format in words.
  await expect(dialog.locator('.sound-detail')).toHaveText([/Dolby/]);
  // The ring starts on what the file opens with.
  await expect.poll(() => focused(page)).toBe('Off');
  // Off, then your own languages, then by name.
  await expect(dialog.locator('.sound-column').last().getByRole('button')).toHaveText([
    'Off',
    'English',
    'Norwegian',
    'Swedish',
  ]);
  // Left to the sound and back.
  await press(page, 'ArrowLeft');
  await expect.poll(() => focused(page)).toMatch(/^English.*Dolby/);
  await press(page, 'ArrowRight');
  await until(page, 'ArrowDown', 'Norwegian');
  await press(page, 'Enter');
  await expect(dialog.locator('.sound-column').last().locator('.dialog-row.chosen')).toHaveText(
    'Norwegian'
  );
  await expect(button).toHaveText('English, Norwegian subtitles');
  // Back closes it, the ring on its button.
  await press(page, 'Escape');
  await expect(dialog).toBeHidden();
  await expect.poll(() => focused(page)).toContain('Norwegian subtitles');

  await until(page, 'ArrowLeft', 'Play');
  await press(page, 'Enter');
  await expect(page.locator('.player')).toBeAttached();
  // The fake's Norwegian full subtitles are track 2: put on, and shown.
  await expect.poll(() => sets(page)).toContain('sid=2');
  await expect.poll(() => sets(page)).toContain('sub-visibility=yes');
});

test('by mouse: Off again, kept, and a title never read offers nothing', async ({ page }) => {
  await open(page);
  await titlePage(page, 'Example Film');
  await page.mouse.move(10, 10);
  const button = chosenNow(page);
  await button.click();
  const dialog = page.getByRole('dialog', { name: 'Audio & subtitles' });
  await dialog.getByRole('button', { name: 'Swedish' }).click();
  await expect(button).toHaveText('English, Swedish subtitles');
  await dialog.getByRole('button', { name: /^Off/ }).click();
  await expect(button).toHaveText('English, no subtitles');
  // A press outside closes it.
  await page.mouse.click(8, 8);
  await expect(dialog).toBeHidden();

  // The show's episodes have no probe facts in the mock: no button, never a guess.
  await page.goto('/');
  await expect.poll(() => focused(page)).toContain('Play');
  await titlePage(page, 'Example Show');
  await expect(page.locator('.detail-actions')).toBeVisible();
  await expect(tracksButton(page)).toHaveCount(0);
});
