import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const invoke = vi.hoisted(() => vi.fn());
vi.mock('@tauri-apps/api/core', () => ({ invoke }));

const never = () => new Promise(() => undefined);
const android = { system: 'Android', engine: 'media3' };

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  invoke.mockReset();
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** `loadCapabilities`, and whether it has let its caller go on. */
async function asked() {
  const { loadCapabilities, capabilitiesNow } = await import('./capabilities');
  const state = { done: false };
  void loadCapabilities().then(() => (state.done = true));
  return { state, loadCapabilities, capabilitiesNow };
}

it('an answer that never comes is asked for again, and everyone waiting goes on', async () => {
  invoke.mockImplementationOnce(never).mockResolvedValue(android);
  const { state, capabilitiesNow } = await asked();
  await vi.advanceTimersByTimeAsync(1000);
  expect(state.done).toBe(false);
  await vi.advanceTimersByTimeAsync(2000);
  expect(state.done).toBe(true);
  expect(capabilitiesNow()).toEqual(android);
});

it('goes on asking, further and further apart', async () => {
  invoke.mockImplementation(never);
  await asked();
  await vi.advanceTimersByTimeAsync(10 * 60_000);
  const tenMinutes = invoke.mock.calls.length;
  expect(tenMinutes).toBeGreaterThan(8);
  expect(tenMinutes).toBeLessThan(20);
});

it('answered, or refused: asked once, however many wait', async () => {
  invoke.mockResolvedValue(android);
  const { loadCapabilities } = await asked();
  await loadCapabilities();
  await vi.advanceTimersByTimeAsync(5 * 60_000);
  expect(invoke).toHaveBeenCalledTimes(1);

  vi.resetModules();
  invoke.mockReset().mockRejectedValue('no');
  const refused = await asked();
  await vi.advanceTimersByTimeAsync(5 * 60_000);
  expect(refused.state.done).toBe(true);
  expect(refused.capabilitiesNow()).toBeNull();
  expect(invoke).toHaveBeenCalledTimes(1);
});

it('two answers, the first one late: told once', async () => {
  let late: (v: unknown) => void = () => undefined;
  invoke.mockImplementationOnce(() => new Promise((ok) => (late = ok))).mockResolvedValue(android);
  const { capabilitiesNow } = await asked();
  await vi.advanceTimersByTimeAsync(3000);
  const first = capabilitiesNow();
  late({ ...android });
  await vi.advanceTimersByTimeAsync(0);
  expect(capabilitiesNow()).toBe(first);
});
