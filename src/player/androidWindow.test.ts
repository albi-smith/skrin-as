import { describe, expect, it } from 'vitest';
import manifest from '../../src-tauri/gen/android/app/src/main/AndroidManifest.xml?raw';

/**
 * A change Android may make while a film plays, and the manifest must say Skrin takes
 * itself: for one that is missing, Android makes a new window, the page starts over and the
 * film goes on as sound behind it (docs/GOTCHAS.md, "A change the manifest does not name").
 * The real thing, on Android: `scripts/android-bench.sh check reconfig`.
 */
describe('the Android window', () => {
  it('stays through every change of screen, remote and text', () => {
    const named = /android:configChanges="([^"]*)"/.exec(manifest)?.[1].split('|') ?? [];
    expect(named).toEqual(
      expect.arrayContaining([
        'orientation', 'screenSize', 'smallestScreenSize', 'screenLayout', 'density', 'colorMode', 'uiMode',
        'keyboard', 'keyboardHidden', 'navigation', 'touchscreen',
        'locale', 'layoutDirection', 'fontScale', 'fontWeightAdjustment',
      ])
    );
  });
});
