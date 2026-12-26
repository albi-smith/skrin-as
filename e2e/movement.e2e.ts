/**
 * Movement (GitHub #39, round 20 M; movement.ts, movement.css): a title's page
 * fades in and out, a panel beside the film fades and slides, and none of it
 * ever holds back a key.
 *
 *  - Never delays a key press: Enter on a card and Back straight after, the
 *    page is there and the ring on it at the press, and gone, the ring back on
 *    the card, at the next press. No wait between presses, none before the
 *    reads (`focusKey`, one `evaluate` each, no polling).
 *  - Closing leaves a copy behind that fades out (`.leaving`): proves the
 *    animation is drawn while the real page is already gone.
 *  - Off in three ways: the Settings switch (reached by keys), the Light look,
 *    the system's "reduce motion".
 * The mock starts with movement off (state.ts), so every other flow is
 * measured at rest; these flows turn it on with `kinemaMockMovement`.
 */
import { expect, test, type Page } from './test';
import { focusKey, focused, pause, press } from './kb';
import { homeReady, prepare, settingsSection, step, stepTo, WAYS, type Way } from './profiles';

const ON = { kinemaMockMovement: 'on' };
const motion = (page: Page) => page.evaluate(() => document.documentElement.dataset.motion ?? null);

/**
 * Notes every closing copy (`.leaving`) as it is put in the page. A copy lives
 * 120-180 ms, and a loaded machine can take longer than that from the press to
 * the next read, so looking for one still there fails now and then (CI,
 * 2026-12-21).
 */
async function noteCopies(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const seen: Element[] = [];
    (window as unknown as { __copies: Element[] }).__copies = seen;
    new MutationObserver((changes) => {
      for (const c of changes)
        for (const n of Array.from(c.addedNodes)) if (n instanceof Element && n.classList.contains('leaving')) seen.push(n);
    }).observe(document, { childList: true, subtree: true });
  });
}

/** The copies of `selector` made so far: whether each was inert. */
const copies = (page: Page, selector: string) =>
  page.evaluate(
    (sel) =>
      (window as unknown as { __copies: Element[] }).__copies.filter((n) => n.matches(sel)).map((n) => n.hasAttribute('inert')),
    selector
  );

/** Home, movement on and said so by the root. */
async function home(page: Page, way: Way, flags: Record<string, string> = ON): Promise<void> {
  await noteCopies(page);
  await prepare(page, way, flags);
  await page.goto('/');
  await homeReady(page);
}

/** A shelf's first card has the ring (the way in is the mouse's; the presses are not). */
async function onFirstCard(page: Page): Promise<string> {
  await page.getByRole('button', { name: 'Movies' }).first().click();
  await expect.poll(() => page.locator('.search .card').count()).toBeGreaterThan(0);
  await expect.poll(() => focusKey(page)).toMatch(/./);
  await page.mouse.move(0, 0);
  return focused(page);
}

for (const way of WAYS.filter((w) => w === 'remote' || w === 'keyboard')) {
  test(`opening a title and Back at once never wait for the fade (${way})`, async ({ page }) => {
    await home(page, way);
    expect(await motion(page)).toBe('on');
    const card = await onFirstCard(page);
    expect(card).not.toBe('');
    const before = await focusKey(page);

    // Open: the page is mounted and the ring is on it as the press returns.
    await step(page, way, 'ok');
    const open = await page.evaluate(() => ({
      page: !!document.querySelector('.detail:not(.leaving)'),
      fade: getComputedStyle(document.querySelector('.detail:not(.leaving)') ?? document.body).animationName,
    }));
    expect(open.page).toBe(true);
    // The declared animation, not one still running: a loaded machine can be past 120 ms.
    expect(open.fade).toBe('move-fade-in');
    expect(await focused(page)).toMatch(/Play/);

    // Back at once: the page is gone and the ring back on the card the same instant.
    await step(page, way, 'back');
    expect(await page.evaluate(() => document.querySelectorAll('.detail:not(.leaving)').length)).toBe(0);
    expect(await copies(page, '.detail')).toEqual([true]);
    expect(await focusKey(page)).toBe(before);

    // The copy is only a picture: it goes by itself.
    await expect(page.locator('.detail.leaving')).toHaveCount(0);
    expect(await focusKey(page)).toBe(before);
  });

  test(`LB/RB is not lost to the copy of a panel that has just closed (${way}, R27-07)`, async ({ page }) => {
    await home(page, way);
    await step(page, way, 'ok');
    await expect(page.locator('.player')).toBeAttached();
    await press(page, 'i');
    await expect(page.locator('.stats-panel:not(.leaving)')).toBeAttached();
    const tab = () => page.locator('.stats-panel:not(.leaving) [data-tab]').first().getAttribute('data-tab');
    const first = await tab();
    // Audio & subtitles just closed: only its fading copy is left.
    await page.evaluate(() => {
      const ghost = document.createElement('div');
      ghost.className = 'track-panel leaving';
      document.body.appendChild(ghost);
      window.dispatchEvent(new CustomEvent('skrin-tab', { detail: 1 }));
    });
    await expect.poll(tab).not.toBe(first);
  });

  test(`a panel beside the film opens and closes at the press (${way})`, async ({ page }) => {
    await home(page, way);
    await step(page, way, 'ok');
    await expect(page.locator('.player')).toBeAttached();
    await press(page, 'i');
    const opened = await page.evaluate(() => {
      const p = document.querySelector('.stats-panel:not(.leaving)');
      return { there: !!p, slide: p ? getComputedStyle(p).animationName : '' };
    });
    expect(opened.there).toBe(true);
    expect(opened.slide).toBe('move-slide-in');

    await page.keyboard.press('Escape');
    expect(await page.evaluate(() => document.querySelectorAll('.stats-panel:not(.leaving)').length)).toBe(0);
    expect(await copies(page, '.stats-panel')).toEqual([true]);
    await expect(page.locator('.stats-panel')).toHaveCount(0);
  });
}

test("behind mpv's own window, which may give the page no frames, a panel is there at once", async ({ page }) => {
  await home(page, 'keyboard', { ...ON, kinemaMockSystem: 'linux' });
  expect(await motion(page)).toBe('on');
  await step(page, 'keyboard', 'ok');
  await expect(page.locator('.player')).toBeAttached();
  await expect.poll(() => motion(page)).toBe('off');
  await press(page, 'i');
  const panel = await page.evaluate(() => {
    const s = getComputedStyle(document.querySelector('.stats-panel') ?? document.body);
    return { animation: s.animationName, opacity: s.opacity };
  });
  expect(panel).toEqual({ animation: 'none', opacity: '1' });
  await page.keyboard.press('Escape');
  await expect(page.locator('.stats-panel')).toHaveCount(0);
  expect(await copies(page, '.stats-panel')).toEqual([]);

  // Out of the film, things move again.
  for (let i = 0; i < 3 && (await page.locator('.player').count()) > 0; i++) await press(page, 'Escape');
  await expect(page.locator('.player')).toHaveCount(0);
  await expect.poll(() => motion(page)).toBe('on');
});

test('the Light look and the system\'s reduce motion turn movement off', async ({ page }) => {
  await home(page, 'remote', { ...ON, kinemaMockLook: 'light' });
  await expect.poll(() => motion(page)).toBe('off');

  const calm = await page.context().newPage();
  await calm.emulateMedia({ reducedMotion: 'reduce' });
  await prepare(calm, 'remote', ON);
  await calm.goto('/');
  await homeReady(calm);
  expect(await motion(calm)).toBe('off');
  await calm.close();
});

test('the switch in Settings turns movement off, by keys', async ({ page }) => {
  await home(page, 'remote');
  expect(await motion(page)).toBe('on');
  await step(page, 'remote', 'up');
  await stepTo(page, 'remote', 'right', 'nav:settings');
  await step(page, 'remote', 'ok');
  await settingsSection(page, 'remote', 'playback', 'Playback');
  await step(page, 'remote', 'right');
  const row = () => page.evaluate(() => document.querySelector('.focused')?.closest('.choice-row')?.querySelector('.choice-label')?.textContent ?? '');
  for (let i = 0; i < 40 && (await row()) !== 'Movement'; i++) await step(page, 'remote', 'down');
  expect(await row()).toBe('Movement');
  await step(page, 'remote', 'right');
  expect(await focused(page)).toBe('Off');
  await step(page, 'remote', 'ok');
  await expect.poll(() => motion(page)).toBe('off');
});

/**
 * The three panels of the play bar, closed by Back at once: the real panel is
 * gone as the press returns, the ring is back on the bar's button, and a copy
 * is left fading (`.leaving`). The saga day, as episodes.e2e.ts.
 */
for (const [button, panel] of [
  ['Audio & subtitles', '.track-panel:not(.episode-panel):not(.chapter-panel)'],
  ['Episodes', '.episode-panel'],
  ['Chapters', '.chapter-panel'],
] as const) {
  test(`${button}: Back closes it at the press and it fades out`, async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-10-03T12:00:00'));
    await noteCopies(page);
    await prepare(page, 'remote', ON);
    await page.goto('/');
    await homeReady(page);
    if (button === 'Chapters')
      await page.evaluate(() => {
        (window as unknown as { __fakeMpv: { chapters: unknown[] } }).__fakeMpv.chapters = [
          { time: 0, title: 'Opening' },
          { time: 120, title: null },
        ];
      });
    await press(page, 'Enter');
    await expect(page.locator('.player')).toBeAttached();
    await page.clock.setSystemTime(new Date('2026-10-03T12:00:00'));
    await expect(page.getByRole('button', { name: button, exact: true })).toBeAttached();
    await press(page, 'ArrowDown');
    for (let i = 0; i < 8 && (await focused(page)) !== button; i++) {
      await page.keyboard.press('ArrowRight');
      await pause(page, 150, 'input pacing, as episodes.e2e.ts');
    }
    expect(await focused(page)).toBe(button);
    await press(page, 'Enter');
    const real = `${panel}:not(.leaving)`;
    await expect(page.locator(real)).toBeVisible();
    const style = await page.locator(real).evaluate((el) => getComputedStyle(el).animationName);
    expect(style).toBe('move-slide-in');

    await page.keyboard.press('Escape');
    const closed = await page.evaluate(
      (r) => ({
        real: document.querySelectorAll(r).length,
        ring: document.querySelector('.focused')?.textContent?.trim() ?? '',
      }),
      real
    );
    expect(closed.real).toBe(0);
    expect(await copies(page, panel)).toEqual([true]);
    expect(closed.ring).toBe(button);
    await expect(page.locator(`${panel}.leaving`)).toHaveCount(0);
  });
}

test('a title page left while scrolled down fades out as it was seen (R27-07)', async ({ page }) => {
  await home(page, 'keyboard');
  // Read and applied: it must not arrive in the middle of the check.
  await expect.poll(() => motion(page)).toBe('on');
  await onFirstCard(page);
  await step(page, 'keyboard', 'ok');
  await expect(page.locator('.detail:not(.leaving)')).toBeAttached();
  // Scroll whatever scrolls on the page, and note where the copy stands.
  const left = await page.evaluate(() => {
    const all = (el: Element) => [el, ...Array.from(el.querySelectorAll('*'))] as HTMLElement[];
    const detail = document.querySelector('.detail') as HTMLElement;
    const space = document.createElement('div');
    space.style.cssText = 'height:2000px;flex:none';
    detail.appendChild(space);
    for (const node of all(detail)) node.scrollTop = 300;
    new MutationObserver((changes) => {
      for (const c of changes)
        for (const n of Array.from(c.addedNodes))
          if (n instanceof Element && n.matches('.detail.leaving'))
            (window as unknown as { __copyTop: number }).__copyTop = Math.max(...all(n).map((e) => e.scrollTop));
    }).observe(document, { childList: true, subtree: true });
    return Math.max(...all(detail).map((e) => e.scrollTop));
  });
  expect(left, 'the page is scrolled').toBeGreaterThan(0);
  await step(page, 'keyboard', 'back');
  expect(await page.evaluate(() => (window as unknown as { __copyTop?: number }).__copyTop)).toBe(left);
});

test('no copy is drawn before the movement setting has loaded (R27-07)', async ({ page }) => {
  // The answer to "movement?" is held back, so the app is really still waiting for it.
  await page.addInitScript(() => {
    type Invoke = (cmd: string, args?: { key?: string }, ...rest: unknown[]) => Promise<unknown>;
    const w = window as unknown as { __TAURI_INTERNALS__: object; __answer: () => void };
    const answered = new Promise<void>((resolve) => (w.__answer = resolve));
    let real: Invoke;
    const held: Invoke = async (cmd, args, ...rest) => {
      if (cmd === 'get_setting' && args?.key === 'movement') await answered;
      return real(cmd, args, ...rest);
    };
    w.__TAURI_INTERNALS__ = Object.defineProperty({}, 'invoke', {
      configurable: true,
      enumerable: true,
      get: () => held,
      set: (f: Invoke) => (real = f),
    });
  });
  await home(page, 'keyboard');
  // The look is decided meanwhile, as it is again some 1.5 s after Home
  // appears: it must not switch movement on for a setting nobody has read.
  await page.evaluate(async () => {
    const path = '/src/ui/lightLook.ts';
    const { setLook } = (await import(/* @vite-ignore */ path)) as { setLook: (s: string) => void };
    setLook('full');
  });
  expect(await motion(page)).toBeNull();
  await onFirstCard(page);
  await step(page, 'keyboard', 'ok');
  await expect(page.locator('.detail:not(.leaving)')).toBeAttached();
  await step(page, 'keyboard', 'back');
  await expect(page.locator('.detail:not(.leaving)')).toHaveCount(0);
  expect(await copies(page, '.detail')).toEqual([]);
  // Once answered, the same way in and out leaves its copy.
  await page.evaluate(() => (window as unknown as { __answer: () => void }).__answer());
  await expect.poll(() => motion(page)).toBe('on');
  await step(page, 'keyboard', 'ok');
  await expect(page.locator('.detail:not(.leaving)')).toBeAttached();
  await step(page, 'keyboard', 'back');
  await expect(page.locator('.detail:not(.leaving)')).toHaveCount(0);
  expect(await copies(page, '.detail')).toEqual([true]);
});
