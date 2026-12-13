/**
 * The Library by keys alone (round 19 H3): the folders and playlists in a list
 * at the left, the chosen one's content at the right. Add a folder (Folders in
 * TV mode), New playlist and Manage folders stand at the top of the content.
 * OK on a row changes what is shown and takes the ring into it.
 */
import { expect, test, type Page } from '@playwright/test';
import { focused, open, press, tvMode } from './kb';

async function moveTo(page: Page, key: string, text: string): Promise<void> {
  for (let i = 0; i < 6 && !(await focused(page))?.startsWith(text); i++) await press(page, key);
  expect(await focused(page)).toMatch(new RegExp(`^${text}`));
}

const ring = (page: Page) =>
  page.evaluate(() => document.querySelector('.focused')?.getAttribute('data-nav-key'));

async function library(page: Page): Promise<void> {
  await page.addInitScript(() => localStorage.setItem('kinemaMockPlaylists', '1'));
  await open(page, 'windows');
  await press(page, 'ArrowUp', 2);
  await moveTo(page, 'ArrowRight', 'Library');
  await press(page, 'Enter');
  await expect(page.locator('.videos-page')).toBeVisible();
  await expect.poll(() => focused(page)).toMatch(/^Home videos/);
}

test('the list at the left, the content at the right, changed on OK', async ({ page }) => {
  await library(page);
  await expect(page.locator('.side-row.chosen .side-check')).toHaveCount(1);
  // Right goes into the content, Left back to the row chosen.
  await press(page, 'ArrowRight');
  await expect.poll(() => ring(page)).toMatch(/^video:/);
  await press(page, 'ArrowLeft');
  await expect.poll(() => focused(page)).toMatch(/^Home videos/);
  // Passing a row changes nothing; OK shows it, the ring going in.
  await moveTo(page, 'ArrowDown', 'Evening');
  await expect(page.locator('.videos-page')).toBeVisible();
  await press(page, 'Enter');
  await expect(page.locator('.playlist-page')).toBeVisible();
  await expect.poll(() => ring(page)).toBe('playlist:play');
  // Back leaves the Library, not one row at a time.
  await press(page, 'Escape');
  await expect(page.locator('.library-page')).toHaveCount(0);
});

test('the buttons at the top: Add a folder, or Folders in TV mode; New playlist', async ({ page }) => {
  await library(page);
  const buttons = page.locator('.videos-page .grid-head .disc-button');
  await expect(buttons).toHaveText(['Add a folder', 'New playlist', 'Manage folders', 'Filter']);
  // From a video up to the row of buttons at the top.
  await press(page, 'ArrowRight');
  const inHead = () => page.locator('.videos-page .grid-head .focused').count();
  for (let i = 0; i < 4 && (await inHead()) === 0; i++) await press(page, 'ArrowUp');
  expect(await inHead()).toBe(1);
  await moveTo(page, 'ArrowLeft', 'Add a folder');
  await moveTo(page, 'ArrowRight', 'New playlist');
  await press(page, 'Enter');
  await expect(page.locator('.playlist-name-input')).toBeFocused();
  await tvMode(page);
  const folders = page.locator('.playlists-page .grid-head .disc-button').first();
  await expect(folders).toHaveText('Folders');
  await folders.click();
  await expect(page.locator('.folders-page')).toBeVisible();
});
