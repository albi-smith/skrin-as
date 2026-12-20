import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('libraryGrew', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.resetModules();
  });
  afterEach(() => vi.useRealTimers());

  it('tells at once the first time, then at most once a second', async () => {
    const { libraryGrew, onLibraryGrew, GROWTH_EVERY_MS } = await import('./growth');
    const heard = vi.fn();
    onLibraryGrew(heard);

    libraryGrew();
    expect(heard).toHaveBeenCalledTimes(1);

    // A burst inside the second is one notice, when the second is up.
    vi.advanceTimersByTime(100);
    libraryGrew();
    libraryGrew();
    libraryGrew();
    expect(heard).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(GROWTH_EVERY_MS);
    expect(heard).toHaveBeenCalledTimes(2);

    // Quiet for a while, then the next one is at once again.
    vi.advanceTimersByTime(5 * GROWTH_EVERY_MS);
    libraryGrew();
    expect(heard).toHaveBeenCalledTimes(3);
  });

  it('waits longer between notices the bigger the library, and still shows the last change', async () => {
    const { libraryGrew, onLibraryGrew, sizeOfLibrary } = await import('./growth');
    const heard = vi.fn();
    onLibraryGrew(heard);
    sizeOfLibrary(2000);

    libraryGrew();
    expect(heard).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(10);
    libraryGrew();
    vi.advanceTimersByTime(1500);
    expect(heard).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(600);
    expect(heard).toHaveBeenCalledTimes(2);

    // Never more than five seconds, however big.
    sizeOfLibrary(100_000);
    libraryGrew();
    vi.advanceTimersByTime(5100);
    expect(heard).toHaveBeenCalledTimes(3);
  });

  it('is not stopped by the wall clock being set back (R27-05)', async () => {
    const { libraryGrew, onLibraryGrew, GROWTH_EVERY_MS } = await import('./growth');
    const heard = vi.fn();
    onLibraryGrew(heard);
    libraryGrew();
    vi.setSystemTime(Date.now() - 3_600_000);
    libraryGrew();
    vi.advanceTimersByTime(GROWTH_EVERY_MS + 10);
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it('drops an older read that ends after a newer one (R27-06)', async () => {
    const { latestRead } = await import('./growth');
    const reads = latestRead();
    const first = reads.begin();
    const second = reads.begin();
    expect(second()).toBe(true);
    expect(first()).toBe(false);
    // A read that began alone is current until another begins.
    const third = reads.begin();
    expect(third()).toBe(true);
    expect(second()).toBe(false);
  });

  it('says nothing to one that has stopped listening', async () => {
    const { libraryGrew, onLibraryGrew } = await import('./growth');
    const heard = vi.fn();
    const stop = onLibraryGrew(heard);
    stop();
    libraryGrew();
    expect(heard).not.toHaveBeenCalled();
  });
});
