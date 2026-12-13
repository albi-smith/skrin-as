/**
 * Library → Folders by keyboard alone (FoldersPage.tsx): a drive, a folder,
 * a video played as a video of its own and Back to it; a library episode
 * played as that episode; "Add this folder to the library" as Videos; a typed
 * network address kept for next time — all in the TV layout. At a desk the
 * tile is "Add a folder": the system's folder window, then the same
 * questions. The mock's drives are in mockBackend.ts `mockDrives` and
 * `folder_places`.
 */
import { expect, test, type Page } from '@playwright/test';
import { press, toLibraryButton } from './kb';

function focused(page: Page): Promise<string | undefined> {
  return page.evaluate(() => document.querySelector('.focused')?.textContent?.trim());
}

/** Down (or Up) until the ring is on something starting with `text`. */
async function moveTo(page: Page, key: 'ArrowDown' | 'ArrowUp' | 'ArrowRight', text: string) {
  for (let i = 0; i < 12 && !(await focused(page))?.startsWith(text); i++) await press(page, key);
  expect(await focused(page)).toMatch(new RegExp(`^${text.replace(/[()\\]/g, '\\$&')}`));
}

/** Switch the TV layout on through the app's own module, as Settings would. */
async function tvMode(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const path = '/src/ui/tv.ts';
    const tv = await import(/* @vite-ignore */ path);
    await tv.setTvMode(true);
  });
}

/** Home → Library: the ring on the Library page. */
async function openLibrary(page: Page): Promise<void> {
  await expect.poll(() => focused(page)).toContain('Play');
  await press(page, 'ArrowUp', 2);
  await moveTo(page, 'ArrowRight', 'Library');
  await press(page, 'Enter');
  await expect(page.locator('.library-page')).toBeVisible();
}

/**
 * Home → Library → Folders: the ring on the first place. Skrin's own
 * browser is the TV layout's; at a desk the tile is "Add a folder".
 */
async function openFolders(page: Page): Promise<void> {
  await page.goto('/');
  await expect.poll(() => focused(page)).toContain('Play');
  await tvMode(page);
  await openLibrary(page);
  await toLibraryButton(page, 'Folders');
  await press(page, 'Enter');
  await expect(page.locator('.folders-page')).toBeVisible();
  await expect.poll(() => focused(page)).toMatch(/^Videos/);
}

/** Back out of the player: the first Back may only take the controls down. */
async function backOut(page: Page): Promise<void> {
  await expect
    .poll(async () => {
      if (await page.locator('.folders-page').isVisible()) return true;
      await press(page, 'Escape');
      return page.locator('.folders-page').isVisible();
    })
    .toBe(true);
}

test('a video in a folder plays, and Back returns to it in its folder', async ({ page }) => {
  await openFolders(page);
  await moveTo(page, 'ArrowDown', 'Media (D:)');
  await press(page, 'Enter');
  await expect(page.locator('.folder-where')).toHaveText('Media (D:)');
  await expect.poll(() => focused(page)).toMatch(/^Concerts/);
  await press(page, 'Enter');
  await expect(page.locator('.folder-where')).toHaveText('Media (D:) › Concerts');
  await expect(page.getByText('2 videos here')).toBeVisible();
  await moveTo(page, 'ArrowDown', 'Live 2021.mkv');
  await press(page, 'Enter');

  await expect(page.locator('.player')).toBeAttached();
  await expect(page.locator('.player-label')).toContainText('Live 2021');
  await backOut(page);
  await expect(page.locator('.folder-where')).toHaveText('Media (D:) › Concerts');
  await expect.poll(() => focused(page)).toMatch(/^Live 2021\.mkv/);

  // Back climbs a level at a time, the ring on what it came out of, then
  // leaves for the Library page.
  await press(page, 'Escape');
  await expect.poll(() => focused(page)).toMatch(/^Concerts/);
  await press(page, 'Escape');
  await expect.poll(() => focused(page)).toMatch(/^Media \(D:\)/);
  await press(page, 'Escape');
  await expect(page.locator('.library-page')).toBeVisible();
});

test('a file a library folder holds plays as that episode', async ({ page }) => {
  await openFolders(page);
  await moveTo(page, 'ArrowDown', 'fixture');
  await press(page, 'Enter');
  await expect(page.getByText('In the library: fixture (TV shows)')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add this folder to the library' })).toHaveCount(0);
  await press(page, 'Enter');
  await press(page, 'Enter');
  await moveTo(page, 'ArrowDown', 'Example.Show.S01E02.mkv');
  await press(page, 'Enter');
  await expect(page.locator('.player-label')).toContainText('S01E02');
});

test('a folder is added to the library as Videos, with a name', async ({ page }) => {
  await openFolders(page);
  await moveTo(page, 'ArrowDown', 'Media (D:)');
  await press(page, 'Enter');
  await press(page, 'Enter');
  await expect(page.locator('.folder-where')).toHaveText('Media (D:) › Concerts');
  await moveTo(page, 'ArrowUp', 'Add this folder to the library');
  await press(page, 'Enter');
  await expect.poll(() => focused(page)).toMatch(/^Movies/);
  await moveTo(page, 'ArrowDown', 'Videos');
  await press(page, 'Enter');
  const name = page.locator('.add-folder input');
  // Its own name to start with, and the ring on Add.
  await expect(name).toHaveValue('Concerts');
  await expect.poll(() => focused(page)).toBe('Add');
  await name.fill('Live shows');
  await press(page, 'Enter');
  await expect(page.getByText('In the library: Live shows (Videos)')).toBeVisible();
  await expect(page.getByText('Added Live shows to the library and scanned it.')).toBeVisible();

  // It is in the Library's list.
  await press(page, 'Escape', 3);
  await expect(page.locator('.library-page')).toBeVisible();
  await expect(page.locator('.side-row', { hasText: 'Live shows' })).toBeVisible();
});

test('a typed network address opens, and is offered again', async ({ page }) => {
  await openFolders(page);
  // Down the places to the address box.
  const onBox = () => page.evaluate(() => !!document.querySelector('.folders-page input.focused'));
  for (let i = 0; i < 12 && !(await onBox()); i++) await press(page, 'ArrowDown');
  expect(await onBox()).toBe(true);
  await press(page, 'Enter');
  await page.keyboard.type('//nas/films');
  await press(page, 'Enter');
  await expect(page.locator('.folder-where')).toHaveText('\\\\nas\\films');
  await expect.poll(() => focused(page)).toMatch(/^A film \(2001\)/);
  await press(page, 'Escape');
  await expect(page.getByText('Opened before')).toBeVisible();
  await expect.poll(() => focused(page)).toMatch(/^\\\\nas\\films/);
});

test('at a desk, Add a folder opens the system window and asks the same questions', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('kinemaMockPick', 'D:\\Concerts'));
  await page.goto('/');
  await openLibrary(page);
  const buttons = page.locator('.library-content .grid-head .disc-button');
  await expect(buttons.filter({ hasText: /^Folders/ })).toHaveCount(0);
  await toLibraryButton(page, 'Add a folder');
  await press(page, 'Enter');
  await expect(page.locator('.add-folder')).toContainText('D:\\Concerts');
  await expect.poll(() => focused(page)).toMatch(/^Movies/);

  // Back puts the questions away and stays on the page.
  await press(page, 'Escape');
  await expect(page.locator('.add-folder')).toHaveCount(0);
  await expect(page.locator('.library-page')).toBeVisible();
  await expect.poll(() => focused(page)).toMatch(/^Add a folder/);

  await press(page, 'Enter');
  await moveTo(page, 'ArrowDown', 'Videos');
  await press(page, 'Enter');
  const name = page.locator('.add-folder input');
  // Its own name to start with, and the ring on Add.
  await expect(name).toHaveValue('Concerts');
  await expect.poll(() => focused(page)).toBe('Add');
  await name.fill('Live shows');
  await press(page, 'Enter');
  await expect(page.getByText('Added Live shows to the library and scanned it.')).toBeVisible();
  await expect(page.locator('.side-row', { hasText: 'Live shows' })).toBeVisible();

  // The TV layout has Skrin's own browser there instead.
  await tvMode(page);
  await expect(buttons.filter({ hasText: /^Folders/ })).toBeVisible();
  await expect(buttons.filter({ hasText: 'Add a folder' })).toHaveCount(0);
});
