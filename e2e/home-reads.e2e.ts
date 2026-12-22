/**
 * Home's reads of the library while it grows (R27-06, src/library/growth.ts):
 * reads overlap and can end out of order, and their pace follows the size of
 * the whole library, not the share a child's profile is shown.
 */
import { expect, test, type Page } from './test';
import { drawn, open, settled } from './kb';
import { homeReady, prepare } from './profiles';

const EXTRA = '.rail .card:has-text("Extra Film")';

interface Seen {
  /** When the watching began. */
  from: number;
  /** When each `list_titles` was asked, on the page's clock. */
  reads: number[];
  /** Hold the answer of the next read until `release` is called. */
  holdNext: boolean;
  release: (() => void) | null;
}

/** Stand between the app and the mock at `list_titles`. */
function watchReads(page: Page): Promise<void> {
  return page.evaluate(() => {
    type Invoke = (cmd: string, ...rest: unknown[]) => Promise<unknown>;
    const w = window as unknown as { __TAURI_INTERNALS__: { invoke: Invoke }; __seen: Seen };
    const seen: Seen = (w.__seen = { from: performance.now(), reads: [], holdNext: false, release: null });
    const inner = w.__TAURI_INTERNALS__.invoke;
    w.__TAURI_INTERNALS__.invoke = async (cmd, ...rest) => {
      if (cmd !== 'list_titles') return inner(cmd, ...rest);
      seen.reads.push(performance.now());
      const hold = seen.holdNext;
      seen.holdNext = false;
      // Read now, so a held answer is the older library.
      const answer = await inner(cmd, ...rest);
      if (hold) await new Promise<void>((done) => (seen.release = done));
      return answer;
    };
  });
}

const grow = (page: Page, n: number) =>
  page.evaluate((count) => {
    (window as unknown as { __kinemaMock: { growLibrary: (n: number) => void } }).__kinemaMock.growLibrary(count);
  }, n);

/** Until Home has read nothing for longer than any pace: the start's own reads are over. */
async function quiet(page: Page): Promise<void> {
  await expect
    .poll(() => seen(page, (s) => performance.now() - (s.reads.at(-1) ?? s.from)), { intervals: [500] })
    .toBeGreaterThan(6000);
  await seen(page, (s) => (s.reads.length = 0));
}

const seen = <T>(page: Page, read: (s: Seen) => T) =>
  page.evaluate(`(${read.toString()})(window.__seen)`) as Promise<T>;

test('an older read that ends late does not take a newer title off Home (R27-06)', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('kinemaMockTitles', '40');
    localStorage.setItem('kinemaMockGrowing', '1');
  });
  await open(page, 'windows');
  await settled(page);
  await watchReads(page);
  await quiet(page);

  await page.evaluate(() => ((window as unknown as { __seen: Seen }).__seen.holdNext = true));
  await grow(page, 0);
  await expect.poll(() => seen(page, (s) => s.release !== null)).toBe(true);
  // A second read, a second later, sees three films more and ends first.
  await grow(page, 3);
  await expect(page.locator(EXTRA).first()).toBeVisible();
  const shown = await page.locator(EXTRA).count();

  await seen(page, (s) => s.release!());
  await drawn(page);
  await settled(page);
  expect(await page.locator(EXTRA).count()).toBe(shown);
});

test("a child's Home on a big library is read at the big library's pace (R27-06)", async ({ page }) => {
  await prepare(page, 'mouse', {
    kinemaMockProfiles: JSON.stringify([{ name: 'Ben', child: true, roots: [7] }]),
    kinemaMockLastProfile: '2',
    kinemaMockKidsFolder: '1',
    kinemaMockTitles: '3000',
    kinemaMockGrowing: '1',
  });
  // The page's clock is the test's from here: a starved page (WebKit beside
  // other work) took seconds between the two notices, and a pace that was
  // wrong then looked right.
  await page.clock.install();
  await page.goto('/');
  await page.locator('.profile-pick', { hasText: 'Ben' }).click();
  await homeReady(page);
  await expect(page.locator(EXTRA)).toHaveCount(0);
  await settled(page);
  await watchReads(page);
  // All 3,000 named, and read once: the pace is set from that read.
  await grow(page, 3000);
  await quiet(page);

  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  await grow(page, 0);
  await expect.poll(() => seen(page, (s) => s.reads.length)).toBe(1);
  // Asked in the same moment: the next read is a whole pace away.
  await grow(page, 0);
  await page.clock.runFor(5000);
  await expect.poll(() => seen(page, (s) => s.reads.length)).toBe(2);
  // Three seconds for 3,000 titles; the child's few alone would give one.
  expect(await seen(page, (s) => s.reads[1] - s.reads[0])).toBeCloseTo(3000, -2);
});
