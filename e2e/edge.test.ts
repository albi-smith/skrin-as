import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { PLAYWRIGHTS_OWN } from './edge';

test("Edge still gets everything Playwright turns on, beside the tests' own switch", () => {
  const playwright = readFileSync('node_modules/playwright-core/lib/coreBundle.js', 'utf8');
  const said = new Set([...playwright.matchAll(/"--enable-features=([^"]*)"/g)].map((m) => m[1]));
  expect([...said]).toEqual([PLAYWRIGHTS_OWN]);
});
