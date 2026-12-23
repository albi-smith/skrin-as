/**
 * How the tests start Edge.
 *
 * Since version 141 Chromium asks Windows for a random port for every
 * connection (SO_RANDOMIZE_PORT), and Windows now and then refuses that, with
 * thousands of ports free: about one connection in 15,000 here. The page then
 * lost one of its 378 modules and stayed blank (GOTCHAS, "a lost module leaves
 * a blank page"). So: ports the ordinary way, as WebKit and Node take them.
 *
 * Chromium has its own cure for it (crbug.com/572515601, "RetryRandomPortConnectWin"),
 * not in Edge 159. Once Edge has it, `args` can go.
 */

/**
 * What Playwright itself turns on. A second `--enable-features` replaces the
 * first, so its own has to be said again; edge.test.ts fails when it changes.
 */
export const PLAYWRIGHTS_OWN = 'CDPScreenshotNewSurface';

/** Random ports only from a Windows version that does not exist. */
const ORDINARY_PORTS = 'TcpPortRandomizationWin:TcpPortRandomizationWinVersionMinimum/9999';

export const EDGE = {
  channel: 'msedge',
  args: [`--enable-features=${PLAYWRIGHTS_OWN},${ORDINARY_PORTS}`],
};
