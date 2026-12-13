/**
 * Search's groups (round 19 H3): what found a title is its heading, the hint
 * sits in the empty box, and the clear button empties it, by keys alone.
 */
import { expect, test } from '@playwright/test';
import { open, press } from './kb';

async function toSearch(page: import('@playwright/test').Page) {
  await open(page, 'windows');
  await press(page, 'ArrowUp', 2);
  for (let i = 0; i < 6; i++) {
    const at = await page.evaluate(() => document.querySelector('.focused')?.getAttribute('data-nav-key'));
    if (at === 'nav:search') break;
    await press(page, 'ArrowRight');
  }
  await press(page, 'Enter');
  await expect(page.locator('.search-input')).toBeFocused();
}

const ring = (page: import('@playwright/test').Page) =>
  page.evaluate(() => document.querySelector('.focused')?.getAttribute('data-nav-key'));

test('a genre is its own group, and the clear button gives the box back', async ({ page }) => {
  await toSearch(page);
  await expect(page.locator('.search-input')).toHaveAttribute('placeholder', 'Titles, actors, genres or a year');
  await expect(page.locator('.search-clear')).toHaveCount(0);
  await page.keyboard.type('drama');
  await expect(page.getByRole('region', { name: 'In a genre' })).toContainText('Example Film');
  await expect(page.getByRole('region', { name: 'Movies and shows' })).toHaveCount(0);
  // Right from the end of the text reaches the clear button.
  await press(page, 'ArrowRight');
  await expect.poll(() => ring(page)).toBe('search-clear');
  await press(page, 'Enter');
  await expect(page.locator('.search-input')).toHaveValue('');
  await expect.poll(() => ring(page)).toBe('search-input');
});

test('Down goes from one group to the next', async ({ page }) => {
  await toSearch(page);
  await page.keyboard.type('Example');
  await expect(page.getByRole('region', { name: 'Movies and shows' })).toBeVisible();
  await press(page, 'ArrowDown');
  await expect.poll(() => ring(page)).toContain('search:');
});
