/**
 * Home while the scan names more of the library (round 20 C fix,
 * src/library/growth.ts): a title appears without leaving Home, and the ring
 * does not move for it — not with a key held while the rows change.
 * `kinemaMockGrowing=1` starts with none of the extra titles named; the page's
 * `growLibrary` names more and says so as the pipeline does. The extra titles
 * are the newest, so they come in at the front of the rail the ring is on.
 */
import { expect, test, type Page } from '@playwright/test';
import { drawn, focusKey, open, press, settled } from './kb';

const EXTRA = '.rail .card:has-text("Extra Film")';

function grow(page: Page, n: number): Promise<void> {
  return page.evaluate((count) => {
    (window as unknown as { __kinemaMock: { growLibrary: (n: number) => void } }).__kinemaMock.growLibrary(count);
  }, n);
}

/** The rail the ring is on, as its card keys in order, and where the ring is. */
function railOfRing(page: Page): Promise<{ keys: string[]; at: number }> {
  return page.evaluate(() => {
    const el = document.querySelector<HTMLElement>('.focused');
    const rail = el?.closest('.rail');
    const keys = Array.from(rail?.querySelectorAll<HTMLElement>('[data-nav-key]') ?? []).map((c) => c.dataset.navKey ?? '');
    return { keys, at: keys.indexOf(el?.dataset.navKey ?? '') };
  });
}

async function onARailOfFilms(page: Page): Promise<void> {
  for (let i = 0; i < 12; i++) {
    const { keys, at } = await railOfRing(page);
    if (keys.length > 3 && at >= 0 && (await page.locator('.focused .card-art').count()) > 0) return;
    await press(page, 'ArrowDown');
    await settled(page);
  }
  throw new Error('no rail of cards to stand on');
}

test('a title named while Home is open appears there, and the ring stays on its card', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('kinemaMockTitles', '40');
    localStorage.setItem('kinemaMockGrowing', '1');
  });
  await open(page, 'windows');
  await expect(page.locator(EXTRA)).toHaveCount(0);
  await onARailOfFilms(page);
  await press(page, 'ArrowRight');
  await settled(page);
  const before = await focusKey(page);
  expect(before).toBeTruthy();

  await grow(page, 3);
  await expect(page.locator(EXTRA).first()).toBeVisible();
  await drawn(page);
  await settled(page);
  expect(await focusKey(page), 'the ring has not moved for the new cards').toBe(before);
  expect(await page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.navKey)).toBe(before);
  expect(await page.locator('.focused').count(), 'one ring').toBe(1);
});

test('a held key goes on one card at a time while more titles come in at the front of its rail', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('kinemaMockTitles', '40');
    localStorage.setItem('kinemaMockGrowing', '1');
  });
  await open(page, 'windows');
  // A rail long enough to run along: twelve named already.
  await grow(page, 12);
  await expect(page.locator(EXTRA).first()).toBeVisible();
  await onARailOfFilms(page);
  // Back to its first card, so the held key has the whole rail before it.
  for (let i = 0; i < 20 && (await railOfRing(page)).at > 1; i++) await press(page, 'ArrowLeft');
  await settled(page);
  const first = await railOfRing(page);
  // (Stop 0 is the rail's heading.)
  expect(first.at, 'on the first card').toBe(1);
  const rail = first.keys.length;
  expect(rail, 'a rail with room to run').toBeGreaterThan(8);

  await page.keyboard.down('ArrowRight');
  let named = 0;
  let lastKey = await focusKey(page);
  for (let step = 0; step < 6; step++) {
    // Another repeat; the library grows between some of them, and the page
    // reads it at the same time as the key is answered.
    if (step % 2 === 0) {
      named += 2;
      await grow(page, 2);
    }
    await page.keyboard.down('ArrowRight');
    await settled(page);
    const now = await railOfRing(page);
    const key = await focusKey(page);
    expect(now.at, `the ring is on a card of the rail after repeat ${step + 1}`).toBeGreaterThanOrEqual(0);
    expect(key, `the ring moved on, not back or away (repeat ${step + 1})`).not.toBe(lastKey);
    expect(await page.locator('.focused').count(), 'one ring').toBe(1);
    lastKey = key;
  }
  await page.keyboard.up('ArrowRight');
  await settled(page);

  // The refresh has landed: every title named is on Home, and the ring is
  // still on a card of the same rail, on screen. Home reads the library at
  // most once a second, so the last read can land after the last key: measured
  // before it had, the card was on its way back into view (WebKit on CI).
  await expect
    .poll(async () => (await railOfRing(page)).keys.length, { message: 'the rail grew by what was named' })
    .toBe(rail + named);
  await settled(page);
  expect((await railOfRing(page)).at, 'the ring is on a card of the rail').toBeGreaterThanOrEqual(0);
  const r = await page.evaluate(() => {
    const el = document.querySelector<HTMLElement>('.focused .card-art') ?? document.querySelector<HTMLElement>('.focused');
    const b = el!.getBoundingClientRect();
    return { right: b.right, left: b.left, vw: window.innerWidth };
  });
  expect(r.left).toBeGreaterThanOrEqual(-1);
  expect(r.right).toBeLessThanOrEqual(r.vw + 1);
});

test('a big library read again as it grows, on a page four times slower: every held key still moves the ring one card', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'the CPU slow-down is Chrome DevTools');
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    localStorage.setItem('kinemaMockTitles', '2000');
    localStorage.setItem('kinemaMockGrowing', '1');
  });
  await open(page, 'windows');
  await grow(page, 1990);
  await expect(page.locator(EXTRA).first()).toBeVisible();
  await onARailOfFilms(page);
  for (let i = 0; i < 25 && (await railOfRing(page)).at > 1; i++) await press(page, 'ArrowLeft');
  await settled(page);
  // The page's thread four times slower: a stand-in for a weak TV box.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  try {
    await page.keyboard.down('ArrowRight');
    for (let step = 0; step < 8; step++) {
      if (step % 2 === 0) await grow(page, 3);
      const before = await focusKey(page);
      await page.keyboard.down('ArrowRight');
      await expect.poll(() => focusKey(page), { message: `repeat ${step + 1} moved the ring` }).not.toBe(before);
    }
    await page.keyboard.up('ArrowRight');
  } finally {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  }
  await settled(page);
  expect(await page.locator('.focused').count(), 'one ring').toBe(1);
});
