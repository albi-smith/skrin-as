/**
 * Two small layout wishes (owner, 2026-12-04): the Skrin logo in the top bar
 * goes Home when clicked (mouse only: no ring, the Home tab is the keyboard's
 * way), and Settings' version sits at the foot of the section list, not just
 * under the last section.
 */
import { expect, test } from '@playwright/test';
import { focusTree, open } from './kb';

test('the logo goes Home when clicked, and is not in the focus tree', async ({ page }) => {
  await open(page, 'windows');
  await page.locator('.top-nav button', { hasText: 'Movies' }).click();
  await expect(page.locator('.top-nav button.active')).toHaveText('Movies');
  await page.locator('.top-nav .brand').click();
  await expect(page.locator('.top-nav button.active')).toHaveText('Home');
  const names = JSON.stringify(await focusTree(page));
  expect(names).not.toContain('brand');
});

test('Settings’ version sits at the foot of the section list', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await open(page, 'windows');
  await page.locator('.top-nav button', { hasText: 'Settings' }).click();
  const nav = page.locator('.settings-nav');
  const version = nav.locator('.settings-version');
  await expect(version).toBeVisible();
  const [navBox, versionBox, lastButton] = await Promise.all([
    nav.boundingBox(),
    version.boundingBox(),
    nav.locator('button').last().boundingBox(),
  ]);
  if (!navBox || !versionBox || !lastButton) throw new Error('no layout');
  // At the bottom of the column (its padding aside)…
  // (the list keeps the ring's room, ~10 px, as padding)
  expect(navBox.y + navBox.height - (versionBox.y + versionBox.height)).toBeLessThan(16);
  // …and well apart from the last section, not right under it.
  expect(versionBox.y - (lastButton.y + lastButton.height)).toBeGreaterThan(40);
});

// Round 20 (I2): on Home scrolled a little, the hero's year and genres showed through the top bar's
// tabs, because the bar's shade faded out behind them. The shade must be full to the tabs' foot.
test('Home: the top bar is shaded to the foot of its tabs, so scrolled text is not read through them', async ({ page }) => {
  await open(page, 'windows');
  const shaded = await page.evaluate(() => {
    const bar = document.querySelector('.top-nav') as HTMLElement;
    const r = bar.getBoundingClientRect();
    const foot = Math.max(...Array.from(bar.querySelectorAll("button")).map((b) => b.getBoundingClientRect().bottom)) - r.top;
    const stop = /(\d+(?:\.\d+)?)%,\s*(?:transparent|rgba\(0, 0, 0, 0\))/.exec(getComputedStyle(bar).backgroundImage);
    return { foot: foot / r.height, stop: stop ? parseFloat(stop[1]) / 100 : 0 };
  });
  expect(shaded.stop).toBeGreaterThanOrEqual(shaded.foot);
});
