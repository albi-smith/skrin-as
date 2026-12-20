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

  it('says nothing to one that has stopped listening', async () => {
    const { libraryGrew, onLibraryGrew } = await import('./growth');
    const heard = vi.fn();
    const stop = onLibraryGrew(heard);
    stop();
    libraryGrew();
    expect(heard).not.toHaveBeenCalled();
  });
});
