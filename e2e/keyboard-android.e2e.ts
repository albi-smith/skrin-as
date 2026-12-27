/**
 * Keyboard flows (split from keyboard.e2e.ts, 2026-10-29): Privacy, developer tools, and Android: Back, web pages, shares, folders.
 * Keys only, in each engine `playwright.config.ts` lists. Nothing here touches
 * the mouse: one stray hover repairs focus and hides the failure
 * (CONTRIBUTING, "Two failure modes"). Shared helpers: kb.ts.
 */
import { expect, test } from './test';
import { press, focused, open, androidSettings, drawn } from './kb';

test('Settings → Privacy lists what leaves the computer, and goes to the switch that stops it', async ({
  page,
}) => {
  await open(page, 'windows');
  await press(page, 'ArrowUp', 2);
  await press(page, 'ArrowRight', 5);
  await expect.poll(() => focused(page)).toBe('Settings');
  await press(page, 'Enter');
  for (let i = 0; i < 12 && (await focused(page)) !== 'Privacy'; i++) {
    await press(page, 'ArrowDown');
  }
  await expect.poll(() => focused(page)).toBe('Privacy');
  await press(page, 'Enter');
  const section = page.locator('.what-leaves');
  await expect(section.locator('h2')).toHaveText('What leaves your computer');
  await expect(section).toContainText('api.themoviedb.org');
  await expect(section).toContainText('www.youtube.com (trailers)');
  // The mock has the intro lookups on (unset means on).
  await expect(section.locator('li', { hasText: 'TheIntroDB' })).toContainText('On');
  if (await page.evaluate(() => Boolean(document.querySelector('.settings-nav .focused')))) {
    await press(page, 'ArrowRight');
  }
  for (let i = 0; i < 12 && (await focused(page)) !== 'Go to Intros & credits'; i++) {
    await press(page, 'ArrowDown');
  }
  await expect.poll(() => focused(page)).toBe('Go to Intros & credits');
  await press(page, 'Enter');
  await expect(page.locator('.settings-section h2').first()).toHaveText('Intros & credits');
  // In the section, not back on the list beside it.
  await expect
    .poll(() => page.evaluate(() => Boolean(document.querySelector('.settings-content .focused'))))
    .toBe(true);
});

test('Developer tools: Send a report says which file to attach, and opens the form only on its own press', async ({
  page,
}) => {
  // Developer tools are made for a mouse on a desktop (notes/CLAUDE.md).
  await open(page, 'windows');
  await page.locator('.top-bar button, nav button', { hasText: 'Settings' }).first().click();
  await page.locator('.settings-nav button', { hasText: 'Advanced' }).click();
  const tools = page.locator('.settings-section', { hasText: 'Developer tools' });
  await expect(tools).toContainText('Skrin sends nothing');
  await expect(tools).toContainText('replaced by stand-ins');
  await tools.locator('button', { hasText: 'Send a report' }).click();
  await expect(tools.locator('.settings-ok')).toContainText(
    'Saved skrin-report-2026-10-23-1405.zip in C:\\Users\\you\\Downloads (this session and the 2 before it)'
  );
  const opened = () =>
    page.evaluate(
      () => (window as unknown as { __kinemaMock: { openedLinks: string[] } }).__kinemaMock.openedLinks
    );
  // The browser would cover the note: nothing opens until it is asked for.
  expect(await opened()).not.toContain('https://github.com/basswaves/skrin/issues/new?template=bug_report.yml');
  await tools.locator('button', { hasText: 'Open the report form' }).click();
  await expect
    .poll(opened)
    .toContain('https://github.com/basswaves/skrin/issues/new?template=bug_report.yml');
});

for (const system of ['windows', 'android'] as const) {
  test(`${system}: the system's Back button is listened for only where there is one`, async ({ page }) => {
    const warnings: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'warning' || m.type() === 'error') warnings.push(m.text());
    });
    await page.addInitScript((s) => {
      if (s === 'android') localStorage.setItem('kinemaMockSystem', 'android');
      else localStorage.removeItem('kinemaMockSystem');
    }, system);
    await page.goto('/');
    await expect.poll(() => focused(page)).toContain('Play');
    await drawn(page);
    const asked = await page.evaluate(
      () => (window as unknown as { __kinemaMock: { backListeners: string[] } }).__kinemaMock.backListeners
    );
    // A desktop has no such button: nothing asked, and nothing in the log.
    expect(asked).toEqual(system === 'android' ? ['back-button'] : []);
    expect(warnings.filter((w) => w.includes('back button'))).toEqual([]);
  });
}

test('Android: a web page nothing can open is shown as its address and a QR code', async ({
  page,
}) => {
  await androidSettings(page, 'Posters & ratings');
  for (let i = 0; i < 12 && (await focused(page)) !== 'Get a free TMDB key ↗'; i++) {
    await press(page, 'ArrowDown');
  }
  await press(page, 'Enter');
  const card = page.locator('.link-card');
  await expect(card).toBeVisible();
  await expect(card).toContainText('https://www.themoviedb.org');
  await expect(card.locator('img.simkl-qr')).toBeVisible();
  await expect.poll(() => focused(page)).toBe('Close');
  // Back puts it away, and the ring back on the button.
  await press(page, 'Escape');
  await expect(card).toHaveCount(0);
  await expect.poll(() => focused(page)).toBe('Get a free TMDB key ↗');
  await expect(page.locator('.settings-section h2').first()).toBeVisible();
});

test('Android TV: Send a report shows the code a phone fetches it by, and no folder is offered to open', async ({ page }) => {
  await androidSettings(page, 'Advanced');
  const advanced = page.locator('.settings-content, .settings-layout').last();
  await expect(advanced).toContainText('Send a report');
  await expect(advanced).toContainText('replaced by stand-ins');
  await expect(advanced).not.toContainText('Open log folder');
  await expect(advanced).not.toContainText('Open the folder of copies');
  await expect(advanced).not.toContainText('mpv.log');
  // Beside "Show developer tools", in the same row. Down from the Restore
  // buttons on the right lands on the nearer of the two.
  const row = ['Show developer tools', 'Send a report'];
  for (let i = 0; i < 20 && !row.includes((await focused(page)) ?? ''); i++) {
    await press(page, 'ArrowDown');
  }
  if ((await focused(page)) === 'Send a report') await press(page, 'ArrowLeft');
  await expect.poll(() => focused(page)).toBe('Show developer tools');
  await press(page, 'ArrowRight');
  await expect.poll(() => focused(page)).toBe('Send a report');
  await press(page, 'Enter');
  const card = page.locator('.report-card');
  await expect(card.locator('h2')).toHaveText('Get the report on your phone');
  await expect(card).toContainText('http://192.168.1.30:50200/482913');
  await expect(card.locator('img.simkl-qr')).toBeVisible();
  await expect.poll(() => focused(page)).toBe('Close');

  const event = (e: string) =>
    page.evaluate((e) => void ((window as unknown as { __reportEvent?: string }).__reportEvent = e), e);
  await event('locked');
  await expect(card.locator('h2')).toHaveText('The code has ended');
  await expect(card.locator('img.simkl-qr')).toHaveCount(0);
  await press(page, 'ArrowRight');
  await expect.poll(() => focused(page)).toBe('New code');
  await press(page, 'Enter');
  await expect(card.locator('img.simkl-qr')).toBeVisible();
  // The button pressed is gone; the ring must not be.
  await expect.poll(() => focused(page)).toMatch(/^(Close|Other ways)$/);
  await event('visit');
  await expect(card).toContainText('The page is open on the other device');
  await event('fetch');
  await expect(card).toContainText('You can close this');
  // Handed out for as long as this is open, so the code is there for as long.
  await expect(card).toContainText('http://192.168.1.30:50200/482913');

  // The share sheet is still there for a TV that has an app for it.
  if ((await focused(page)) === 'Close') await press(page, 'ArrowRight');
  await expect.poll(() => focused(page)).toBe('Other ways');
  await press(page, 'Enter');
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __shared?: number }).__shared))
    .toBe(1);
  await press(page, 'Escape');
  await expect(card).toHaveCount(0);
  await expect.poll(() => focused(page)).toBe('Send a report');
  await expect(page.locator('.settings-error, .settings-warn')).toHaveCount(0);
});

test('Android TV: a report on a TV with no network says so', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('kinemaMockNoNetwork', '1'));
  await androidSettings(page, 'Advanced');
  await page.locator('button', { hasText: 'Send a report' }).click();
  const card = page.locator('.report-card');
  await expect(card).toContainText('not on a home network');
  await expect(card.locator('img.simkl-qr')).toHaveCount(0);
  await expect(card.locator('button', { hasText: 'Other ways' })).toBeVisible();
});

test('Android TV: the crash screen shows the code too, by remote', async ({ page }) => {
  await androidSettings(page, 'Advanced');
  // Settings cannot be drawn from here on.
  await page.evaluate(() => {
    const map = Array.prototype.map;
    (window as unknown as { __mend: () => void }).__mend = () => void (Array.prototype.map = map);
    Array.prototype.map = function (this: unknown[], ...a: Parameters<typeof map>) {
      if (/Settings/.test(new Error().stack ?? '')) throw new Error('a screen that cannot be drawn');
      return map.apply(this, a);
    } as typeof map;
  });
  await press(page, 'ArrowDown');
  await page
    .locator('.settings-section button', { hasText: 'Show developer tools' })
    .click({ timeout: 2000 })
    .catch(() => undefined);
  const crash = page.locator('.crash-screen');
  await expect(crash.locator('h1')).toHaveText('Something went wrong');
  await page.evaluate(() => (window as unknown as { __mend: () => void }).__mend());

  await press(page, 'ArrowRight');
  await expect(crash.locator('button', { hasText: 'Send a report' })).toBeFocused();
  await press(page, 'Enter');
  await expect(crash).toContainText('http://192.168.1.30:50200/482913');
  await expect(crash.locator('img.simkl-qr')).toBeVisible();
  await expect(crash.locator('button', { hasText: 'Back' })).toBeFocused();
  await press(page, 'ArrowRight');
  await expect(crash.locator('button', { hasText: 'Other ways' })).toBeFocused();
  await press(page, 'Escape');
  await expect(crash.locator('h1')).toHaveText('Something went wrong');
});

test('Android: a kept network sign-in is listed, and forgotten by remote', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('kinemaMockShareLogin', '1'));
  await androidSettings(page, 'Library');
  const section = page.locator('.settings-section', { hasText: 'Saved network logins' });
  await expect(section).toContainText('nas');
  await expect(section).toContainText('films');
  // Down from the folders' buttons, as a remote gets there.
  await press(page, 'ArrowDown');
  await expect.poll(() => focused(page)).toBe('Forget');
  await press(page, 'Enter');
  await expect.poll(() => focused(page)).toBe('Forget it');
  await press(page, 'Enter');
  // Nothing kept, nothing to list.
  await expect(section).toHaveCount(0);
  await expect(page.locator('.settings-section h2').first()).toHaveText('Folders');
});

test('a computer opens shares itself, so it lists no network sign-ins', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('kinemaMockShareLogin', '1'));
  await open(page, 'windows');
  await press(page, 'ArrowUp', 2);
  for (let i = 0; i < 6 && (await focused(page)) !== 'Settings'; i++) await press(page, 'ArrowRight');
  await press(page, 'Enter');
  await expect(page.locator('.settings-section h2').first()).toHaveText('Folders');
  await expect(page.locator('.settings-section', { hasText: 'Saved network logins' })).toHaveCount(0);
});

test('Android: a folder on a network drive, signed in to and chosen by remote', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 540 });
  await page.addInitScript(() => {
    localStorage.setItem('kinemaMockSystem', 'android');
    localStorage.setItem('kinemaMockEmpty', '1');
  });
  await page.goto('/');
  const browser = page.locator('.folder-pane');
  await expect(browser.locator('.folder-where')).toContainText('or a network drive');

  // Network drives, after the drives.
  await expect.poll(() => focused(page)).toBe('USB driveUSB drive or card');
  for (let i = 0; i < 4 && !(await focused(page))?.startsWith('Network drives'); i++) {
    await press(page, 'ArrowDown');
  }
  await press(page, 'Enter');
  await expect(browser.locator('.folder-where')).toHaveText('Network drives');
  // The NAS that announced itself, and a way to type one that did not.
  await expect.poll(() => focused(page)).toBe('Living room NASnas');
  await expect(browser).toContainText('Type an address');

  // No sign-in yet: the NAS asks for one. A wrong password is said so.
  await press(page, 'Enter');
  await expect(browser.locator('.folder-where')).toHaveText('Network drives › Living room NAS');
  const name = browser.locator('input').first();
  const password = browser.locator('input[type=password]');
  await expect(name).toBeFocused();
  await page.keyboard.type('films');
  await press(page, 'ArrowDown');
  await expect(password).toBeFocused();
  await page.keyboard.type('wrong');
  await press(page, 'ArrowDown');
  await expect.poll(() => focused(page)).toBe('Connect');
  await press(page, 'Enter');
  await expect(browser.locator('.leave-error')).toHaveText('nas did not accept that user name and password.');
  await press(page, 'ArrowUp');
  await expect(password).toBeFocused();
  await password.fill('secret');
  await press(page, 'ArrowDown');
  await press(page, 'Enter');

  // Its shares, then a share's folders, as a drive's.
  await expect.poll(() => focused(page)).toBe('films');
  await expect(browser).toContainText('tv');
  await press(page, 'Enter');
  await expect(browser.locator('.folder-where')).toHaveText('films on Living room NAS');
  await expect.poll(() => focused(page)).toBe('A film (2001)');

  // Back from the share's top: the shares; again: the servers, now signed in.
  await press(page, 'Escape');
  await expect.poll(() => focused(page)).toBe('films');
  await press(page, 'Escape');
  await expect.poll(() => focused(page)).toBe('Living room NASSigned in');
  // Signed in, it opens straight to the shares.
  await press(page, 'Enter');
  await expect.poll(() => focused(page)).toBe('films');
  await press(page, 'Enter');
  await expect.poll(() => focused(page)).toBe('A film (2001)');

  await press(page, 'ArrowUp');
  await expect.poll(() => focused(page)).toContain('Use “films');
  await press(page, 'Enter');
  await expect(browser).toHaveCount(0);
  await expect(page.locator('.fs-slot').first()).toContainText('smb://nas/films');

  // The next kind's browser: Back from the servers lands on Network drives.
  await expect.poll(() => focused(page)).toContain('TV shows');
  await press(page, 'Enter');
  await expect.poll(() => focused(page)).toBe('USB driveUSB drive or card');
  for (let i = 0; i < 4 && !(await focused(page))?.startsWith('Network drives'); i++) {
    await press(page, 'ArrowDown');
  }
  await press(page, 'Enter');
  await expect.poll(() => focused(page)).toBe('Living room NASSigned in');
  await press(page, 'Escape');
  await expect.poll(() => focused(page)).toBe('Network drivesA NAS, or a folder shared by a computer');
});

test('Android: a NAS that does not announce itself, typed, and its share named', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 540 });
  await page.addInitScript(() => {
    localStorage.setItem('kinemaMockSystem', 'android');
    localStorage.setItem('kinemaMockEmpty', '1');
    localStorage.setItem('kinemaMockShareLogin', '1');
  });
  await page.goto('/');
  const browser = page.locator('.folder-pane');
  await expect.poll(() => focused(page)).toBe('USB driveUSB drive or card');
  for (let i = 0; i < 4 && !(await focused(page))?.startsWith('Network drives'); i++) {
    await press(page, 'ArrowDown');
  }
  await press(page, 'Enter');
  for (let i = 0; i < 4 && (await focused(page)) !== 'Type an addressA computer or a NAS not listed'; i++) {
    await press(page, 'ArrowDown');
  }
  await press(page, 'Enter');
  const field = browser.locator('input');
  await expect(field).toBeFocused();
  // A mistyped address is caught before any user name is asked for. The
  // keyboard's Enter goes to Next; Next checks.
  await page.keyboard.type('nsa');
  await press(page, 'Enter');
  await expect.poll(() => focused(page)).toBe('Next');
  await expect(browser.locator('.folder-where')).toHaveText('Network drives');
  await press(page, 'Enter');
  await expect(browser.locator('.leave-error')).toContainText('Nothing answers as a network drive at nsa');
  await expect(browser.locator('.folder-where')).toHaveText('Network drives');
  // The form people copy an address in is forgiven.
  // Filled in place, the ring follows the field (the DOM focus moved there).
  await field.fill('\\\\nas\\films');
  await expect(field).toBeFocused();
  await press(page, 'Enter');
  await press(page, 'Enter');
  await expect(browser.locator('.folder-where')).toHaveText('Network drives › nas');
  await expect(browser.locator('input').first()).toBeFocused();
});

test('Android: a computer that shares no folder says so, and a typed path is explained', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('kinemaMockSystem', 'android');
    localStorage.setItem('kinemaMockEmpty', '1');
  });
  await page.goto('/');
  const browser = page.locator('.folder-pane');
  await expect.poll(() => focused(page)).toBe('USB driveUSB drive or card');
  for (let i = 0; i < 4 && !(await focused(page))?.startsWith('Network drives'); i++) {
    await press(page, 'ArrowDown');
  }
  await press(page, 'Enter');
  for (let i = 0; i < 4 && (await focused(page)) !== 'Type an addressA computer or a NAS not listed'; i++) {
    await press(page, 'ArrowDown');
  }
  await press(page, 'Enter');
  await browser.locator('input').fill('laptop');
  await press(page, 'Enter');
  await press(page, 'Enter');
  await expect(browser.locator('.folder-where')).toHaveText('Network drives › laptop');
  await browser.locator('input').first().fill('someone');
  await browser.locator('.folder-password input').fill('secret');
  await browser.getByRole('button', { name: 'Connect' }).click();
  // Nothing shared: said in words, with the ring on Try again.
  await expect(browser).toContainText('laptop shares no folders yet');
  await expect.poll(() => focused(page)).toBe('Try again');
  await press(page, 'Enter');
  await expect(browser).toContainText('laptop shares no folders yet');
  // A path on the laptop is not a share's name, and Open does not take it.
  const field = browser.locator('input');
  await field.fill('C:\\Users\\someone\\Downloads\\Movie');
  await expect(browser.locator('.leave-error')).toContainText(
    'That is a path on the computer, not a shared folder’s name. Type the name the folder is shared as, such as Movie'
  );
  await browser.getByRole('button', { name: 'Open' }).click();
  await expect(browser.locator('.folder-where')).toHaveText('Network drives › laptop');
  // A name the laptop does not share: its own words, never the status.
  await field.fill('Movie');
  await browser.getByRole('button', { name: 'Open' }).click();
  await expect(browser.locator('.leave-error')).toHaveText(
    'laptop has no shared folder called “Movie”. Pick one of the folders it shares, or share the folder on laptop first.'
  );
  await expect(browser).not.toContainText('0xc00000cc');
  await expect(browser).not.toContainText('No folders inside');
});

test('Android: a TV without a system keyboard can type by remote and Back keeps the form', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 540 });
  await page.addInitScript(() => {
    localStorage.setItem('kinemaMockSystem', 'android');
    localStorage.setItem('kinemaMockEmpty', '1');
  });
  await page.goto('/');
  await expect.poll(() => focused(page)).toBe('USB driveUSB drive or card');
  for (let i = 0; i < 4 && !(await focused(page))?.startsWith('Network drives'); i++) {
    await press(page, 'ArrowDown');
  }
  await press(page, 'Enter');
  await expect.poll(() => focused(page)).toBe('Living room NASnas');
  const browser = page.locator('.folder-pane');
  const keyboard = page.locator('.net-keyboard');
  await expect(browser).toContainText('Some PCs don’t announce themselves');
  await press(page, 'ArrowDown');
  await press(page, 'Enter'); // Type an address
  await expect(browser.locator('input')).toBeFocused();
  await press(page, 'ArrowRight');
  await press(page, 'Enter');
  await expect(keyboard.locator('.focused')).toHaveText('1');
  await expect(keyboard).toBeInViewport({ ratio: 1 });
  await press(page, 'Enter');
  await press(page, 'ArrowDown');
  await press(page, 'Enter');
  await expect(keyboard.locator('.net-preview')).toHaveText('1.');
  await press(page, 'Escape');
  await expect(keyboard).toHaveCount(0);
  await expect(browser.locator('input')).toHaveValue('1.');
  await expect.poll(() => focused(page)).toBe('Keyboard');
  await press(page, 'Escape');
  await expect.poll(() => focused(page)).toBe('Living room NASnas');
  await press(page, 'Enter');
  await expect(browser.locator('input').first()).toBeFocused();
  await press(page, 'ArrowDown');
  const password = browser.locator('.folder-password input');
  await expect(password).toBeFocused();
  await press(page, 'ArrowRight', 2);
  await press(page, 'Enter');
  await expect(keyboard.locator('.focused')).toHaveText('1');
  await press(page, 'ArrowDown', 4);
  await press(page, 'Enter'); // ABC
  await press(page, 'ArrowUp', 3);
  await press(page, 'ArrowRight');
  await press(page, 'Enter'); // A
  await press(page, 'ArrowDown', 3);
  await press(page, 'ArrowRight');
  await press(page, 'Enter'); // #+=
  await press(page, 'ArrowUp', 3);
  await press(page, 'ArrowLeft');
  await press(page, 'Enter'); // !
  await expect(keyboard.locator('.net-preview')).toHaveText('••');
  await press(page, 'ArrowDown', 3);
  await press(page, 'ArrowRight', 4);
  await press(page, 'Enter'); // Done
  await expect(keyboard).toHaveCount(0);
  await expect(password).toHaveValue('A!');
  await expect(password).toHaveAttribute('type', 'password');
  await press(page, 'ArrowDown');
  await expect.poll(() => focused(page)).toBe('Connect');
});

test('Android: OK opens the keyboard, its Enter moves on, and Connect waits to be pressed', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 540 });
  await page.addInitScript(() => {
    localStorage.setItem('kinemaMockSystem', 'android');
    localStorage.setItem('kinemaMockEmpty', '1');
  });
  await page.goto('/');
  await expect.poll(() => focused(page)).toBe('USB driveUSB drive or card');
  for (let i = 0; i < 4 && !(await focused(page))?.startsWith('Network drives'); i++) {
    await press(page, 'ArrowDown');
  }
  await press(page, 'Enter');
  await expect.poll(() => focused(page)).toBe('Living room NASnas');
  await press(page, 'Enter');
  const browser = page.locator('.folder-pane');
  const name = browser.locator('input').first();
  const password = browser.locator('.folder-password input');
  // Arriving holds the keyboard back; the remote's OK opens it, and only that.
  await expect(name).toHaveAttribute('inputmode', 'none');
  await press(page, 'Shift+Enter');
  await expect(name).toHaveAttribute('inputmode', 'text');
  await expect(name).toBeFocused();
  await page.keyboard.type('Films');
  // Typed as typed: nothing capitalised or corrected by the system.
  await expect(name).toHaveAttribute('autocapitalize', 'none');
  // The keyboard's Enter moves on, and the keyboard goes with it...
  await press(page, 'Enter');
  await expect(password).toBeFocused();
  await expect(password).toHaveAttribute('inputmode', 'text');
  // ...where OK still only opens it, never connects.
  await press(page, 'Shift+Enter');
  await expect(password).toBeFocused();
  await page.keyboard.type('secret');
  // The cursor arrows move through the text, not off the field...
  await press(page, 'ArrowLeft', 2);
  await expect(password).toBeFocused();
  await expect.poll(() => password.evaluate((i: HTMLInputElement) => i.selectionStart)).toBe(4);
  // ...and at its end Right reaches Show, which shows what was typed.
  await press(page, 'End');
  await press(page, 'ArrowRight');
  await expect.poll(() => focused(page)).toBe('Show');
  await expect(password).toHaveAttribute('type', 'password');
  await press(page, 'Enter');
  await expect(password).toHaveAttribute('type', 'text');
  await expect(password).toHaveValue('secret');
  await expect.poll(() => focused(page)).toBe('Hide');
  await press(page, 'ArrowLeft');
  await expect(password).toBeFocused();
  // From the password the keyboard's Enter goes to Connect, and stops there.
  await press(page, 'Enter');
  await expect.poll(() => focused(page)).toBe('Connect');
  await expect(browser).not.toContainText('films');
  await press(page, 'Enter');
  await expect.poll(() => focused(page)).toBe('films');
});

// A file far heavier than the video chip Android reports is made for gets a
// line under Play (heavyFile.ts): the fixture film averages 88 Mbit/s where
// the fake box reports 35 for HEVC. Read, never pressed; Play still works.
for (const system of ['android', 'windows'] as const) {
  test(`${system}: a film far above the video chip's limit is ${
    system === 'android' ? 'told so under Play' : 'not mentioned'
  }`, async ({ page }) => {
    await page.addInitScript((s) => {
      if (s === 'android') localStorage.setItem('kinemaMockSystem', 'android');
      else localStorage.removeItem('kinemaMockSystem');
    }, system);
    await page.goto('/');
    await expect.poll(() => focused(page)).toContain('Play');
    for (let i = 0; i < 6 && !(await focused(page))?.startsWith('Example Film'); i++) {
      await press(page, 'ArrowDown');
    }
    await press(page, 'Enter');
    await expect.poll(() => focused(page)).toBe('Play');
    // The badges have been read by now; the line is made from the same facts.
    await expect(page.locator('.media-badges')).toBeVisible();

    const note = page.locator('.heavy-file-note');
    if (system === 'windows') {
      await drawn(page);
      await expect(note).toHaveCount(0);
      return;
    }
    await expect(note).toHaveText(
      "Android says this device's video chip is made for up to 35 Mbit/s; this film averages about 88 Mbit/s. It may stutter or show no picture."
    );
    // Under the buttons, and the remote walks past it as it does the badges.
    expect(
      await page.evaluate(() => {
        const note = document.querySelector('.heavy-file-note')!.getBoundingClientRect();
        const play = document.querySelector('.btn-primary')!.getBoundingClientRect();
        return note.top >= play.bottom;
      })
    ).toBe(true);
    expect(await note.evaluate((el) => el.closest('[tabindex]') === null)).toBe(true);
    for (let i = 0; i < 4; i++) {
      await press(page, 'ArrowDown');
      expect(await focused(page)).not.toContain('Android says');
    }
  });
}

/** First start, up to picking a folder that holds two already added. */
async function pickFolderHoldingFolders(page: import('@playwright/test').Page) {
  await page.addInitScript(() => {
    localStorage.setItem('kinemaMockEmpty', '1');
    localStorage.setItem('kinemaMockMerge', '1');
  });
  await page.goto('/');
  await expect.poll(() => focused(page)).toContain('On a TV');
  await press(page, 'Enter');
  await expect.poll(() => focused(page)).toBe('Videos');
  // Out of the browser to the kinds: TV shows.
  await press(page, 'ArrowLeft');
  for (let i = 0; i < 3 && !(await focused(page))?.startsWith('TV shows'); i++) {
    await press(page, 'ArrowDown');
  }
  await press(page, 'Enter');
  await expect(page.locator('.folder-pane h2')).toHaveText('Choose your TV shows folder');
  await expect.poll(() => focused(page)).toBe('Videos');
  await press(page, 'Enter');
  await expect.poll(() => focused(page)).toBe('Phone');
  await press(page, 'ArrowUp');
  await press(page, 'Enter');
  // The offer names what would be merged, and the ring is on the button that does it.
  await expect(page.locator('.merge-offer')).toContainText('2 library folders');
  await expect.poll(() => focused(page)).toBe('Merge them');
}

test('a folder that holds folders already added: merged by remote', async ({ page }) => {
  await pickFolderHoldingFolders(page);
  await press(page, 'Enter');
  await expect(page.locator('.merge-offer')).toHaveCount(0);
  await expect(page.locator('.fs-slot .fs-slot-check')).toHaveCount(1);
});

test('a folder that holds folders already added: Not now leaves everything as it was', async ({ page }) => {
  await pickFolderHoldingFolders(page);
  await press(page, 'ArrowRight');
  await expect.poll(() => focused(page)).toBe('Not now');
  await press(page, 'Enter');
  await expect(page.locator('.merge-offer')).toHaveCount(0);
  await expect(page.locator('.fs-slot .fs-slot-check')).toHaveCount(0);
});

test('Android: Home shows a new version beside the titles to review, as a computer does', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('kinemaMockSystem', 'android');
    localStorage.setItem('kinemaMockUpdate', '99.0.0');
    localStorage.setItem('kinemaMockReview', '3');
  });
  await page.goto('/');
  const settings = page.locator('.top-nav button', { hasText: 'Settings' });
  await expect(settings.locator('.nav-badge')).toBeVisible();
  await expect(settings.locator('.nav-dot')).toBeVisible();
});
