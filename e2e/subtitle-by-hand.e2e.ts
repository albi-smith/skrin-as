/**
 * "Open a subtitle file" in Audio & subtitles (useSubtitleByHand.ts,
 * FolderBrowser.tsx) and subtitle files dropped on the window: by keys only,
 * the mouse untouched; Back lands on the row; the file is remembered for the
 * film, the last choice wins, and one that is gone is left out.
 */
import { expect, test, type Page } from './test';
import { openTrackTab, press } from './kb';

const FILM = 'C:\\fixture\\Example Show\\Season 1\\Example.Show.S01E01.mkv';
const OTHER = 'C:\\fixture\\Example Show\\Season 1\\Example.Show.S01E02.mkv';
const LOOSE = 'D:\\Videos\\Holiday 2019.mkv';

type Win = {
  __kinemaMock: { openVideo: (path: string) => void; dropFiles: (paths: string[]) => void };
  __fakeMpv: { path: string | null; position: number };
  __subtitleFilesGone?: string[];
  __slowSubtitleFiles?: number;
};

const open = (page: Page, path: string) =>
  page.evaluate((p) => (window as unknown as Win).__kinemaMock.openVideo(p), path);
const drop = (page: Page, paths: string[]) =>
  page.evaluate((p) => (window as unknown as Win).__kinemaMock.dropFiles(p), paths);
const mpv = (page: Page) =>
  page.evaluate(() => {
    const { path, position } = (window as unknown as Win).__fakeMpv;
    return { path, position };
  });
const ring = (page: Page) =>
  page.evaluate(() => {
    const el = document.querySelector('.focused');
    return el?.getAttribute('aria-label') ?? el?.textContent?.trim() ?? '';
  });

async function start(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.removeItem('kinemaMockSystem');
    localStorage.removeItem('kinemaMockOpen');
  });
  await page.goto('/');
  await expect(page.locator('.home')).toBeAttached();
}

async function play(page: Page, path: string): Promise<void> {
  await open(page, path);
  await expect.poll(async () => (await mpv(page)).path).toBe(path);
  await expect.poll(async () => (await mpv(page)).position).toBeGreaterThan(0.3);
}

async function panel(page: Page): Promise<void> {
  await press(page, 'ArrowDown');
  for (let i = 0; i < 8 && (await ring(page)) !== 'Audio & subtitles'; i++) await press(page, 'ArrowRight');
  await press(page, 'Enter');
  await expect(page.locator('.track-panel')).toBeVisible();
  await openTrackTab(page, 'Subtitles');
}

async function toRow(page: Page, name: string | RegExp): Promise<void> {
  const is = (at: string) => (typeof name === 'string' ? at.startsWith(name) : name.test(at));
  for (let i = 0; i < 20 && !is(await ring(page)); i++) await press(page, 'ArrowDown');
  expect(await ring(page)).toMatch(typeof name === 'string' ? new RegExp(`^${name}`) : name);
}

const browser = (page: Page) => page.getByRole('dialog', { name: 'Open a subtitle file' });
const shown = (page: Page) => page.locator('.track-panel .track-option.active');

async function home(page: Page): Promise<void> {
  await expect
    .poll(async () => {
      if ((await page.locator('.player').count()) === 0) return true;
      await press(page, 'Escape');
      return (await page.locator('.player').count()) === 0;
    })
    .toBe(true);
}

test('by keys: chosen in the film’s folder, remembered, passed over, gone', async ({ page }) => {
  await start(page);
  await play(page, FILM);
  await panel(page);
  await toRow(page, 'Open a subtitle file');

  // In the film's folder, on its first subtitle file; Back closes from there.
  await press(page, 'Enter');
  await expect(browser(page)).toContainText('Example Show › Season 1');
  await expect.poll(() => ring(page)).toBe('Example.Show.S01E01.nl.srt');
  const before = (await mpv(page)).position;
  await press(page, 'Escape');
  await expect(browser(page)).toHaveCount(0);
  await expect.poll(() => ring(page)).toBe('Open a subtitle file ›');
  await expect(page.locator('.track-panel')).toBeVisible();
  expect((await mpv(page)).path).toBe(FILM);
  expect((await mpv(page)).position).toBeGreaterThanOrEqual(before);

  // Up a folder, and Back is the way it came: on the folder left, then out.
  await press(page, 'Enter');
  await expect.poll(() => ring(page)).toBe('Example.Show.S01E01.nl.srt');
  await press(page, 'ArrowUp');
  await expect.poll(() => ring(page)).toBe('Up a folder');
  await press(page, 'Enter');
  await expect.poll(() => ring(page)).toMatch(/^Season 1/);
  await press(page, 'Escape');
  await expect.poll(() => ring(page)).toBe('Example.Show.S01E01.nl.srt');

  // One of the two: it shows at once, and the ring is on the row again.
  await press(page, 'ArrowDown');
  await expect.poll(() => ring(page)).toBe('words.fi.srt');
  await press(page, 'Enter');
  await expect(browser(page)).toHaveCount(0);
  await expect(shown(page)).toContainText('Finnish');
  await expect(page.locator('.track-panel')).toContainText('Showing words.fi.srt. Kept for this film.');
  await expect.poll(() => ring(page)).toBe('Open a subtitle file ›');

  // The file beside the film is the track that is there, not a second one.
  const rows = await page.locator('.track-panel .track-option').count();
  await press(page, 'Enter');
  await expect.poll(() => ring(page)).toBe('Example.Show.S01E01.nl.srt');
  await press(page, 'Enter');
  await expect(shown(page)).toContainText('Dutch');
  expect(await page.locator('.track-panel .track-option').count()).toBe(rows);
  // And the other again: the same file twice is one track.
  await press(page, 'Enter');
  await expect.poll(() => ring(page)).toBe('Example.Show.S01E01.nl.srt');
  await press(page, 'ArrowDown');
  await press(page, 'Enter');
  await expect(shown(page)).toContainText('Finnish');
  expect(await page.locator('.track-panel .track-option').count()).toBe(rows);

  // Played again it is there; another episode is not given it.
  await home(page);
  await play(page, OTHER);
  await panel(page);
  await expect(page.locator('.track-panel')).not.toContainText('Finnish');
  await home(page);
  await play(page, FILM);
  await panel(page);
  await expect(shown(page)).toContainText('Finnish');

  // Gone: the film plays without it, and says nothing.
  await home(page);
  await page.evaluate(() => {
    (window as unknown as Win).__subtitleFilesGone = ['C:\\fixture\\Example Show\\Season 1\\words.fi.srt'];
  });
  await play(page, FILM);
  await expect(page.locator('.player-error, .player-notice')).toHaveCount(0);
  await panel(page);
  await expect(page.locator('.track-panel')).not.toContainText('Finnish');
  await home(page);
  await page.evaluate(() => {
    (window as unknown as Win).__subtitleFilesGone = [];
  });

  // Off is the later choice: it stays off.
  await play(page, FILM);
  await panel(page);
  await expect(shown(page)).toContainText('Finnish');
  await toRow(page, /^Off/);
  await press(page, 'Enter');
  await expect(shown(page).first()).toContainText('Off');
  await home(page);
  await play(page, FILM);
  await panel(page);
  await expect(page.locator('.track-panel')).toContainText('Finnish');
  await expect(page.locator('.track-option.active', { hasText: 'Finnish' })).toHaveCount(0);
});

test('a file mpv cannot read is said in words, and leaves the subtitles as they were', async ({ page }) => {
  await start(page);
  await play(page, FILM);
  await panel(page);
  const was = await shown(page).first().textContent();
  await toRow(page, 'Open a subtitle file');
  await press(page, 'Enter');
  await expect.poll(() => ring(page)).toBe('Example.Show.S01E01.nl.srt');
  // Up to the drive, then into another folder.
  for (const at of [/^Season 1/, /^Example Show/, /^fixture/]) {
    for (let i = 0; i < 6 && (await ring(page)) !== 'Up a folder'; i++) await press(page, 'ArrowUp');
    await press(page, 'Enter');
    await expect.poll(() => ring(page)).toMatch(at);
  }
  await press(page, 'ArrowDown');
  await expect.poll(() => ring(page)).toMatch(/^Subtitles/);
  await press(page, 'Enter');
  await expect.poll(() => ring(page)).toBe('broken.srt');
  await press(page, 'Enter');
  await expect(page.locator('.track-panel')).toContainText('Skrin could not read broken.srt as subtitles.');
  expect(await shown(page).first().textContent()).toBe(was);
});

test('dropped: on the film that plays, on Home, and together with a video', async ({ page }) => {
  await start(page);
  await drop(page, ['C:\\Subtitles\\other.fr.srt']);
  await expect(page.locator('.browse-notice')).toContainText('Drop it on a film that is playing.');
  await expect(page.locator('.player')).toHaveCount(0);

  await play(page, LOOSE);
  await drop(page, ['C:\\Subtitles\\other.fr.srt']);
  await expect(page.locator('.player-notice')).toContainText('Showing other.fr.srt. Kept for this film.');
  expect((await mpv(page)).path).toBe(LOOSE);

  // A film outside the library remembers it too, and Off after it.
  await home(page);
  await play(page, LOOSE);
  await panel(page);
  await expect(shown(page)).toContainText('French');
  await toRow(page, /^Off/);
  await press(page, 'Enter');
  await home(page);
  await play(page, LOOSE);
  await panel(page);
  await expect(shown(page).first()).toContainText('Off');

  // With a video: that one plays, with it.
  await drop(page, [FILM, 'C:\\Subtitles\\other.fr.srt']);
  await expect.poll(async () => (await mpv(page)).path).toBe(FILM);
  await expect(page.locator('.player-notice')).toContainText('Showing other.fr.srt.');
});

test('dropped with a video while another film is still starting: that video has it once', async ({ page }) => {
  await start(page);
  // The film before is slow to say what it has: its answer comes after the drop.
  await page.evaluate(() => {
    (window as unknown as Win).__slowSubtitleFiles = 1500;
  });
  await open(page, LOOSE);
  await expect.poll(async () => (await mpv(page)).path).toBe(LOOSE);
  await drop(page, [FILM, 'C:\\Subtitles\\other.fr.srt']);
  await expect(page.locator('.player-notice')).toContainText('Showing other.fr.srt.');
  expect((await mpv(page)).path).toBe(FILM);
  await panel(page);
  await expect(shown(page)).toContainText('French');
  await expect(page.locator('.track-panel .track-option', { hasText: 'French' })).toHaveCount(1);
});

test('by mouse, and the film’s end takes the browser away', async ({ page }) => {
  await start(page);
  await play(page, FILM);
  await page.mouse.move(300, 300);
  await page.getByRole('button', { name: 'Audio & subtitles' }).click();
  await page.locator('.track-tab', { hasText: 'Subtitles' }).click();
  await page.getByRole('button', { name: 'Open a subtitle file ›' }).click();
  await browser(page).getByRole('button', { name: 'words.fi.srt' }).click();
  await expect(shown(page)).toContainText('Finnish');
  await page.getByRole('button', { name: 'Open a subtitle file ›' }).click();
  await expect(browser(page)).toBeVisible();
  await open(page, OTHER);
  await expect.poll(async () => (await mpv(page)).path).toBe(OTHER);
  await expect(browser(page)).toHaveCount(0);
});
