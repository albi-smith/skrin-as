/**
 * Play while the drive takes its time to answer (waitingStart.ts): one film
 * waits at a time, and only for as long as the person stays where it was
 * pressed. The mock holds the look at the file back (`kinemaMockHold`), as a
 * drive that has to wake up does, until the flow lets it answer; for a child
 * the watch time too.
 */
import { expect, test, type Page } from './test';
import { drawn, focusKey, focused, mpv, open, press } from './kb';
import { homeReady, prepare } from './profiles';

type Kind = 'file' | 'watch' | 'playlist' | 'title';
interface Held {
  count(kind: Kind): number;
  answer(kind: Kind): void;
}

const hold = (page: Page, kinds: string) =>
  page.addInitScript((k) => localStorage.setItem('kinemaMockHold', k), kinds);

/** `n` answers of this kind are held back: Skrin has asked. */
const asked = (page: Page, kind: Kind, n: number) =>
  expect
    .poll(() =>
      page.evaluate((k) => (window as unknown as { __held?: Held }).__held?.count(k) ?? 0, kind)
    )
    .toBe(n);

/** The answers come, and what follows from them has been drawn. */
async function answer(page: Page, kind: Kind): Promise<void> {
  await page.evaluate((k) => (window as unknown as { __held?: Held }).__held?.answer(k), kind);
  await drawn(page);
}

/** Out of the player by a remote's Stop, which leaves it in one press. */
async function leavePlayer(page: Page): Promise<void> {
  await expect(page.locator('.player')).toBeAttached();
  await page.evaluate(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'MediaStop', bubbles: true }));
  });
}

const noPlayer = (page: Page) => expect(page.locator('.player')).toHaveCount(0);
const topBar = (page: Page, name: RegExp) => page.locator('.top-nav button', { hasText: name }).first();
const heroPlay = (page: Page) => page.locator('.hero .btn-primary').first();

/** Home's title opened on its page, the ring on Play there. */
async function toTitle(page: Page, way: 'keyboard' | 'mouse'): Promise<void> {
  if (way === 'mouse') await page.locator('[data-nav-key="hero-info"]').click();
  else {
    for (let i = 0; i < 4 && (await focusKey(page)) !== 'hero-info'; i++) await press(page, 'ArrowRight');
    await press(page, 'Enter');
  }
  await expect(page.locator('.back-button').first()).toBeVisible();
  await expect.poll(() => focused(page)).toMatch(/Play|Resume/);
}

for (const way of ['keyboard', 'mouse'] as const) {
  const play = (page: Page) => (way === 'mouse' ? heroPlay(page).click() : press(page, 'Enter'));

  test(`${way}: Play pressed twice opens the film once, and Back is Home`, async ({ page }) => {
    await hold(page, 'file');
    await open(page, 'windows');
    await play(page);
    await asked(page, 'file', 1);
    await play(page);
    await asked(page, 'file', 2);
    await answer(page, 'file');
    await leavePlayer(page);
    await noPlayer(page);
    await expect(page.locator('.hero')).toBeVisible();
    await expect.poll(() => focused(page)).toContain('Play');
  });

  test(`${way}: another page opened while it waits: no film starts there`, async ({ page }) => {
    await hold(page, 'file');
    await open(page, 'windows');
    await play(page);
    await asked(page, 'file', 1);
    if (way === 'mouse') await topBar(page, /^Search/).click();
    else {
      await press(page, 'ArrowUp');
      for (let i = 0; i < 8 && (await focusKey(page)) !== 'nav:search'; i++) await press(page, 'ArrowRight');
      await press(page, 'Enter');
    }
    await expect(page.locator('.search-input')).toBeVisible();
    await answer(page, 'file');
    await noPlayer(page);
    await expect(page.locator('.search-input')).toBeVisible();
  });

  test(`${way}: Back from a title's page while it waits: no film starts on Home`, async ({ page }) => {
    await hold(page, 'file');
    await open(page, 'windows');
    await toTitle(page, way);
    const back = page.locator('.back-button').first();
    await expect(back).toBeVisible();
    if (way === 'mouse') await page.locator('.detail-play').first().click();
    else {
      await press(page, 'Enter');
    }
    await asked(page, 'file', 1);
    if (way === 'mouse') await back.click();
    else await press(page, 'Escape');
    await expect(page.locator('.hero')).toBeVisible();
    await answer(page, 'file');
    await noPlayer(page);
  });

  test(`${way}: another episode pressed while the first waits: only that one plays`, async ({ page }) => {
    // The saga is Home's title that day (episodes.e2e.ts).
    await page.clock.setFixedTime(new Date('2026-10-03T12:00:00'));
    await hold(page, 'file');
    await open(page, 'windows');
    await toTitle(page, way);
    const second = page.locator('.episode-main').nth(1);
    await expect(second).toBeVisible();
    if (way === 'mouse') await page.locator('.detail-play').first().click();
    else await press(page, 'Enter');
    await asked(page, 'file', 1);
    if (way === 'mouse') await second.click();
    else {
      const on = () => second.evaluate((e) => e.classList.contains('focused'));
      for (let i = 0; i < 12 && !(await on()); i++) await press(page, 'ArrowDown');
      expect(await on()).toBe(true);
      await press(page, 'Enter');
    }
    await asked(page, 'file', 2);
    await answer(page, 'file');
    await expect.poll(async () => (await mpv(page)).path).toContain('S01E02');
    await leavePlayer(page);
    await noPlayer(page);
    await expect(second).toBeVisible();
  });

  test(`${way}: a child's profile: once, and not after leaving, in either wait`, async ({ page }) => {
    await prepare(page, way, {
      kinemaMockRegion: 'DK',
      kinemaMockFirstName: 'Ann',
      kinemaMockProfiles: JSON.stringify([{ name: 'Ben', child: true, roots: [1, 7] }]),
      kinemaMockLastProfile: '2',
      kinemaMockPin: '1234',
      kinemaMockKidsFolder: '1',
      kinemaMockHold: 'file,watch',
    });
    await page.goto('/');
    await page.locator('.profile-pick', { hasText: 'Ben' }).click();
    await homeReady(page);
    // Home and the top bar ask for the time left too.
    await drawn(page);
    await answer(page, 'watch');

    // Left in the wait for the watch time: the file is not even asked for.
    await play(page);
    await drawn(page);
    await topBar(page, /^Search/).click();
    await expect(page.locator('.search-input')).toBeVisible();
    await answer(page, 'watch');
    await asked(page, 'file', 0);
    await noPlayer(page);

    // Left in the wait for the file.
    await topBar(page, /^Home/).click();
    await homeReady(page);
    await play(page);
    await expect
      .poll(async () => {
        await answer(page, 'watch');
        return page.evaluate(() => (window as unknown as { __held?: Held }).__held?.count('file'));
      })
      .toBe(1);
    await topBar(page, /^Search/).click();
    await expect(page.locator('.search-input')).toBeVisible();
    await answer(page, 'file');
    await noPlayer(page);

    // Pressed twice, and stayed.
    await topBar(page, /^Home/).click();
    await homeReady(page);
    await play(page);
    await play(page);
    await expect
      .poll(async () => {
        await answer(page, 'watch');
        return page.evaluate(() => (window as unknown as { __held?: Held }).__held?.count('file'));
      })
      .toBe(2);
    await answer(page, 'file');
    await leavePlayer(page);
    await noPlayer(page);
    await expect(page.locator('.hero')).toBeVisible();
  });
}

test('Back on Home while it waits: not that film', async ({ page }) => {
  await hold(page, 'file');
  await open(page, 'windows');
  await press(page, 'Enter');
  await asked(page, 'file', 1);
  await press(page, 'Escape');
  await answer(page, 'file');
  await noPlayer(page);
});

test('a file that is not there, and the page left meanwhile: no question about it', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('kinemaMockGone', 'not_found'));
  await hold(page, 'file');
  await open(page, 'windows');
  await press(page, 'Enter');
  await asked(page, 'file', 1);
  await topBar(page, /^Search/).click();
  await expect(page.locator('.search-input')).toBeVisible();
  await answer(page, 'file');
  await expect(page.locator('.missing-file')).toHaveCount(0);
});

test("Who's watching? opened while it waits: no film behind it", async ({ page }) => {
  await prepare(page, 'keyboard', {
    kinemaMockFirstName: 'Ann',
    kinemaMockProfiles: JSON.stringify([{ name: 'Cat' }]),
    kinemaMockHold: 'file',
  });
  await page.goto('/');
  await page.locator('.profile-pick', { hasText: 'Ann' }).click();
  await homeReady(page);
  await press(page, 'Enter');
  await asked(page, 'file', 1);
  await page.locator('.nav-profile').click();
  await expect(page.locator('.profile-picker h1')).toBeVisible();
  await answer(page, 'file');
  await noPlayer(page);
});

test('a shuffled playlist left while its next item is asked for: nothing starts', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('kinemaMockPlaylists', '1'));
  await hold(page, 'playlist');
  await open(page, 'windows');
  await topBar(page, /^Library/).click();
  await page.locator('.library-page button', { hasText: 'Evening' }).first().click();
  await expect(page.locator('.playlist-row')).toHaveCount(4);
  await page.locator('.playlist-page button', { hasText: /^Shuffle/ }).click();
  await page.locator('.playlist-page button', { hasText: /^Play/ }).first().click();
  await asked(page, 'playlist', 1);
  await topBar(page, /^Search/).click();
  await expect(page.locator('.search-input')).toBeVisible();
  await answer(page, 'playlist');
  await noPlayer(page);
});

test('a collection left while its film is asked for: nothing starts', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('kinemaMockPeople', '1'));
  await open(page, 'windows');
  await topBar(page, /^Movies/).click();
  await page.locator('.search .card', { hasText: 'Example Part Two' }).click();
  const play = page.locator('.detail-collection-play');
  await expect(play).toBeVisible();
  await page.evaluate(() => localStorage.setItem('kinemaMockHold', 'title'));
  await play.click();
  await asked(page, 'title', 1);
  await page.locator('.back-button').first().click();
  await expect(page.locator('.search .card').first()).toBeVisible();
  await answer(page, 'title');
  await noPlayer(page);
});
