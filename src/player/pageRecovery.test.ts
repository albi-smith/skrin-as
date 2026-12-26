import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const invoke = vi.hoisted(() => vi.fn());
vi.mock('@tauri-apps/api/core', () => ({ invoke }));
vi.mock('../capabilities', () => ({ loadCapabilities: () => Promise.resolve(), onThisSystem: (s: string) => s }));
vi.mock('./audioOutput', () => ({ releaseAudioDevice: () => Promise.resolve() }));
vi.mock('./displaySwitch', () => ({ restoreScreen: () => Promise.resolve() }));
vi.mock('./engine', () => ({
  filmPlayingNow: () => Promise.resolve({ path: 'D:\\film.mkv', position: 600, paused: true }),
  fitWindowForPlayer: () => Promise.resolve(),
  stopPlayback: () => Promise.resolve(),
}));

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('the film is gone back to when only the answer was lost, and Rust hears which page asks', async () => {
  const { recoverFromPageEnd } = await import('./pageRecovery');
  invoke.mockImplementationOnce(() => new Promise(() => undefined)).mockResolvedValue('ended');
  const back = recoverFromPageEnd((path) => Promise.resolve({ path } as never));
  await vi.advanceTimersByTimeAsync(2_000);
  await expect(back).resolves.toMatchObject({ path: 'D:\\film.mkv', resumeAt: 600, startPaused: true });
  const pages = invoke.mock.calls.map(([, args]) => (args as { page: string }).page);
  expect(pages).toHaveLength(2);
  expect(pages[0]).toBeTruthy();
  expect(pages[1]).toBe(pages[0]);
});
