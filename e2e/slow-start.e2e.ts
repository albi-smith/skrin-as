/**
 * A start that takes long says so instead of staying dark (starting.ts, #86):
 * what it waits for, after a few seconds, gone when Home is up. An ordinary
 * start never shows it.
 */
import { expect, test } from '@playwright/test';

test('a late library: the start screen says what it waits for, then Home', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('kinemaMockSlowStart', '8000'));
  await page.goto('/');
  const step = page.locator('#starting-step');
  // Dark at first: a quick start must not flash words.
  await expect(step).toHaveText('Opening your library');
  await expect(step).toBeHidden();
  await expect(step).toBeVisible({ timeout: 7000 });
  await expect(page.locator('#starting')).toContainText('Skrin is starting');
  await expect(page.locator('.top-nav')).toBeVisible({ timeout: 10000 });
  await expect(page.locator('#starting')).toHaveCount(0);
});

test('an ordinary start goes straight to Home, with no start screen left behind', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.top-nav')).toBeVisible();
  await expect(page.locator('#starting')).toHaveCount(0);
});
