/**
 * A start that takes long says so instead of staying dark (starting.ts, #86):
 * what it waits for, after a few seconds, gone when Home is up. An ordinary
 * start never shows it.
 */
import { expect, test } from './test';

test('a late library: the start screen says what it waits for, then Home', async ({ page }) => {
  // Written down in the page, frame by frame: the words are there for a few
  // seconds only, and on a busy machine a look from here comes after them
  // (seen in a full run, 2026-12-23).
  await page.addInitScript(() => {
    localStorage.setItem('kinemaMockSlowStart', '8000');
    const seen: string[] = [];
    (window as unknown as { __seen: string[] }).__seen = seen;
    const look = () => {
      const at = document.querySelector<HTMLElement>('#starting');
      const step = document.querySelector<HTMLElement>('#starting-step');
      const now = document.querySelector('.top-nav')
        ? 'home'
        : step?.textContent
          ? `${step.checkVisibility({ visibilityProperty: true, opacityProperty: true }) ? 'shown' : 'dark'}: ${at?.innerText.replace(/\s+/g, ' ').trim() || step.textContent}`
          : null;
      if (now && seen[seen.length - 1] !== now) seen.push(now);
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await page.goto('/');
  await expect(page.locator('.top-nav')).toBeVisible();
  const seen = await page.evaluate(() => (window as unknown as { __seen: string[] }).__seen);
  // Dark at first: a quick start must not flash words.
  expect(seen[0]).toMatch(/^dark: /);
  const shown = seen.filter((s) => s.startsWith('shown: '));
  expect(shown.join(' | ')).toMatch(/Skrin is starting.*Opening your library/);
  expect(seen[seen.length - 1]).toBe('home');
  await expect(page.locator('#starting')).toHaveCount(0);
});

test('an ordinary start goes straight to Home, with no start screen left behind', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.top-nav')).toBeVisible();
  await expect(page.locator('#starting')).toHaveCount(0);
});

test('a list of films that is late: Home says what it waits for, then shows it', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('kinemaMockSlowTitles', '9000'));
  await page.goto('/');
  // Home is up, with nothing in it: that was a dark page for as long as it took.
  await expect(page.locator('.top-nav')).toBeVisible();
  await expect(page.locator('.hero')).toHaveCount(0);
  await expect(page.locator('#starting')).toBeVisible();
  await expect(page.locator('#starting-step')).toHaveText('Waiting for the list of films and shows');
  await expect(page.locator('#starting-step')).toBeVisible();
  // The words lie over Home and take nothing from it.
  expect(
    await page.evaluate(() => {
      const box = document.querySelector('.top-nav')!.getBoundingClientRect();
      const at = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      return !!at?.closest('.browse');
    })
  ).toBe(true);
  await expect(page.locator('.hero')).toBeVisible();
  await expect(page.locator('#starting')).toHaveCount(0);
});

test('a scan that names titles faster than the list can be read: Home comes up all the same', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('kinemaMockSlowTitles', '2500');
    localStorage.setItem('kinemaMockGrowing', '1');
    localStorage.setItem('kinemaMockTitles', '60');
  });
  await page.goto('/');
  await expect(page.locator('.top-nav')).toBeVisible();
  // The scan goes on throughout, one more title a second.
  await page.evaluate(() => {
    const mock = (window as unknown as { __kinemaMock: { growLibrary: (n: number) => void } }).__kinemaMock;
    window.setInterval(() => mock.growLibrary(1), 1000);
  });
  await expect(page.locator('.hero')).toBeVisible({ timeout: 8000 });
});

test('a list of films whose answers are lost: Home asks again', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('kinemaMockLostTitles', '10000'));
  await page.goto('/');
  await expect(page.locator('.top-nav')).toBeVisible();
  await expect(page.locator('#starting-step')).toHaveText('Waiting for the list of films and shows');
  await expect(page.locator('.hero')).toBeVisible({ timeout: 25_000 });
});
